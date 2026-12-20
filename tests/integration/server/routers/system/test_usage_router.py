import base64
import json
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import null

from lib.backends.providers import CallStatus
from lib.db.models.api_call import ApiCall
from lib.db.models.task import Task

BASE_TIME = datetime(2026, 3, 1, 12, 0, tzinfo=UTC)


def make_call(**overrides) -> ApiCall:
    """一行 api_calls；未覆写的列取一组不影响筛选的中性值。"""
    fields: dict = {
        "project_name": "demo",
        "call_type": "image",
        "model": "gemini-3.1-flash-image-preview",
        "provider": "gemini",
        "status": CallStatus.SUCCESS,
        "started_at": BASE_TIME,
        "cost_amount": 0.0,
        "currency": "USD",
    }
    fields.update(overrides)
    return ApiCall(**fields)


@pytest.fixture
async def records_client(db_factory, usage_app):
    """五条终态记录 + 一条被任务代表的 pending + 一条无任务的 pending。"""
    async with db_factory() as session:
        session.add(
            Task(
                task_id="t-1",
                project_name="demo",
                task_type="video_generation",
                media_type="video",
                resource_id="S1",
                status="running",
                queued_at=BASE_TIME,
                updated_at=BASE_TIME,
            )
        )
        session.add_all(
            [
                make_call(started_at=BASE_TIME, segment_id="S1", provider="ark", model="doubao", call_type="text"),
                make_call(
                    started_at=BASE_TIME + timedelta(minutes=1),
                    segment_id="S2",
                    status=CallStatus.FAILED,
                    error_message="429 too many requests",
                    error_code="rate_limited",
                    error_params={"retry_after_seconds": 30},
                ),
                make_call(started_at=BASE_TIME + timedelta(minutes=4), segment_id="S3", project_name="demo2"),
                make_call(started_at=BASE_TIME + timedelta(minutes=4), segment_id="S4", status=CallStatus.CANCELLED),
                make_call(
                    started_at=BASE_TIME + timedelta(minutes=4),
                    segment_id="S5",
                    task_id="t-1",
                    call_type="video",
                    prompt="full prompt",
                    inputs={"voice": "v1"},
                    last_provider_response={"raw": "body"},
                ),
                make_call(
                    started_at=BASE_TIME + timedelta(minutes=5),
                    segment_id="hidden",
                    status=CallStatus.PENDING,
                    task_id="t-1",
                ),
                make_call(
                    started_at=BASE_TIME + timedelta(minutes=6), segment_id="taskless", status=CallStatus.PENDING
                ),
            ]
        )
        await session.commit()

    return TestClient(usage_app(db_factory))


class TestUnpricedCost:
    @pytest.fixture
    async def unpriced_client(self, db_factory, usage_app):
        async with db_factory() as session:
            session.add_all(
                [
                    make_call(
                        segment_id="null",
                        cost_amount=null(),
                        unpriced_reason="missing_rate",
                        input_tokens=1000,
                        cache_read_tokens=600,
                        cache_write_5m_tokens=100,
                        cache_write_1h_tokens=50,
                    ),
                    make_call(segment_id="zero", cost_amount=0.0, started_at=BASE_TIME + timedelta(minutes=1)),
                    make_call(segment_id="paid", cost_amount=1.5, started_at=BASE_TIME + timedelta(minutes=2)),
                    make_call(
                        segment_id="paid-cny",
                        cost_amount=2.0,
                        currency="CNY",
                        started_at=BASE_TIME + timedelta(minutes=3),
                    ),
                ]
            )
            await session.commit()
        return TestClient(usage_app(db_factory))

    def test_records_distinguish_null_from_zero(self, unpriced_client):
        items = unpriced_client.get("/api/v1/usage/records").json()["items"]

        assert {item["segment_id"]: item["cost_amount"] for item in items} == {
            "null": None,
            "zero": 0.0,
            "paid": 1.5,
            "paid-cny": 2.0,
        }


class TestUsageRecordsList:
    def test_record_shape_omits_user_id_and_detail_only_fields(self, records_client):
        item = records_client.get("/api/v1/usage/records?segment_id=S5").json()["items"][0]

        assert item["task_id"] == "t-1"
        assert item["task_type"] == "video_generation"
        assert item["media_type"] == "video"
        assert item["started_at"] == "2026-03-01T12:04:00+00:00"
        assert "user_id" not in item
        assert not {"prompt", "inputs", "last_provider_response"} & set(item)

    def test_cursor_pages_without_gap_or_repeat(self, records_client):
        first = records_client.get("/api/v1/usage/records?limit=3").json()
        assert first["next_cursor"]
        second = records_client.get(f"/api/v1/usage/records?limit=3&cursor={first['next_cursor']}").json()

        segments = [item["segment_id"] for item in first["items"] + second["items"]]
        assert segments == ["taskless", "S5", "S4", "S3", "S2", "S1"]
        assert second["total"] == 6
        assert second["next_cursor"] is None

    @pytest.mark.parametrize("cursor", ["not-base64!!", "e30"])
    def test_undecodable_cursor_rejected(self, records_client, cursor):
        assert records_client.get(f"/api/v1/usage/records?cursor={cursor}").status_code == 422

    def test_cursor_instant_overflowing_utc_rejected(self, records_client):
        """游标里的时刻带极端偏移、换算 UTC 越界时同样 422，不让它溢出成 500。"""
        cursor = base64.urlsafe_b64encode(
            json.dumps({"started_at": "0001-01-01T00:00:00+14:00", "id": 1}).encode()
        ).decode()

        assert records_client.get(f"/api/v1/usage/records?cursor={cursor}").status_code == 422

    def test_out_of_range_cursor_id_rejected(self, records_client):
        cursor = base64.urlsafe_b64encode(
            json.dumps({"started_at": BASE_TIME.isoformat(), "id": 10**100}).encode()
        ).decode()

        assert records_client.get(f"/api/v1/usage/records?cursor={cursor}").status_code == 422


def test_include_real_pending_calls(records_client):
    params = {"status": "pending", "include_task_pending": "true"}
    data = records_client.get("/api/v1/usage/records", params=params).json()
    assert {row["task_id"] for row in data["items"]} == {"t-1", None}
    assert "task_summary" not in data


async def test_task_totals_span_retries_and_pages(db_factory, usage_app):
    async with db_factory() as session:
        session.add_all(
            [
                make_call(task_id="a", status=CallStatus.FAILED, cost_amount=0.25),
                make_call(task_id="a", status=CallStatus.CANCELLED, cost_amount=0.5),
                make_call(task_id="a", currency="CNY", cost_amount=3),
                make_call(task_id="a", cost_amount=null(), unpriced_reason="missing_rate"),
                make_call(task_id="a", billing_mode="subscription", api_equivalent_cost=4),
                make_call(task_id="a", status=CallStatus.PENDING, cost_amount=10),
                make_call(task_id="b", cost_amount=20),
            ]
        )
        await session.commit()
    client = TestClient(usage_app(db_factory))
    params = {"task_id": "a", "limit": 2}
    ids = set()
    for _ in range(3):
        page = client.get("/api/v1/usage/records", params=params).json()
        assert page["total"] == 6
        assert {row["task_id"] for row in page["items"]} == {"a"}
        ids.update(row["id"] for row in page["items"])
        stats = page["task_summary"]
        assert stats["calls"] == 5
        assert stats["pending"] == 1
        assert stats["failed"] == stats["cancelled"] == stats["unpriced_calls"] == stats["subscription_calls"] == 1
        assert stats["cost"] == {"CNY": 3, "USD": 0.75}
        params["cursor"] = page["next_cursor"]
    assert len(ids) == 6
    assert params["cursor"] is None
    assert client.get("/api/v1/usage/records?task_id=none").json()["total"] == 0


@pytest.mark.parametrize("sort", ["record", "-duration", "model", "status", "time", "-cost"])
def test_sorted_calls_span_pages(records_client, sort):
    params = {"sort": sort, "limit": 2}
    page = None
    items = []
    for _ in range(5):
        page = records_client.get("/api/v1/usage/records", params=params).json()
        items.extend(page["items"])
        if not page["next_cursor"]:
            break
        params["cursor"] = page["next_cursor"]
    assert page is not None
    assert len(items) == len({i["id"] for i in items}) == page["total"]
    key = {"record": "id", "time": "started_at"}.get(sort, sort)
    if not key.startswith("-"):
        values = [item[key] for item in items]
        assert values == sorted(values)


async def test_queue_task_counts_and_page_order(db_factory):
    from lib.db.repositories.task_repo import TaskRepository
    from lib.db.repositories.usage_repo import UsageRepository

    async with db_factory() as session:
        for key in ("one", "two", "empty"):
            session.add(
                Task(
                    task_id=key,
                    project_name="demo",
                    task_type="video",
                    media_type="video",
                    resource_id=key,
                    status="succeeded",
                    queued_at=BASE_TIME,
                    updated_at=BASE_TIME,
                )
            )
        session.add_all(
            [
                make_call(task_id="one", cost_amount=2),
                make_call(task_id="two", status=CallStatus.PENDING, cost_amount=100),
                make_call(task_id="two", cost_amount=null()),
                make_call(task_id="two", billing_mode="subscription", cost_amount=42),
                make_call(task_id="two", status=CallStatus.FAILED, cost_amount=0.004),
                make_call(task_id="two", currency="CNY", cost_amount=3),
            ]
        )
        await session.commit()
        results = await UsageRepository(session).task_usage(["one", "two", "empty"])
        assert results["two"].pop("model")
        assert results["two"] == {
            "calls": 5,
            "pending": 1,
            "unpriced_calls": 1,
            "subscription_calls": 1,
            "cost": {"CNY": 3, "USD": 0.004},
        }
        assert results["empty"]["calls"] == 0
        assert results["one"]["cost"] == {"USD": 2}
        queue = TaskRepository(session)
        for rate, expected in [(7, "one"), (1, "two")]:
            by_cost = await queue.list_tasks(page_size=1, sort="-cost", usd_cny=rate)
            assert by_cost["items"][0]["task_id"] == expected
        head = await queue.list_tasks(page_size=1, sort="-calls")
        tail = await queue.list_tasks(page=2, page_size=1, sort="-calls")
        assert head["items"][0]["task_id"] == "two"
        assert tail["items"][0]["task_id"] == "one"
