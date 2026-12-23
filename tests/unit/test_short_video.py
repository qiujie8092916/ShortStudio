"""Short video adapter contract. Fixtures contain no real media."""

from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx2 as httpx
import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from lib.db.repositories.usage_repo import _duration_seconds
from lib.generation.generation_queue import reference_video_enqueue_payload
from lib.generation.generation_worker import CapacityTable
from server.routers.generation import shorts as routes
from server.services import shorts


@pytest.mark.parametrize("status", ["queued", "in_progress"])
@pytest.mark.parametrize("scenario", ["deadline", "poll_timeout", "gateway_timeout", "refused", "retry", "gone"])
async def test_render_timeout_stops_only_its_remote_job(monkeypatch, tmp_path, status, scenario):
    requests = []
    url = "http://localhost:8765/v1/videos"

    def handle(request):
        requests.append((request.method, str(request.url)))
        if request.method == "POST":
            return httpx.Response(200, json={"id": "vid_29", "status": status})
        if request.method == "GET":
            if scenario == "gateway_timeout":
                return httpx.Response(504)
            raise httpx.ReadTimeout("poll")
        if scenario == "gone":
            return httpx.Response(404)
        if scenario == "retry" and len(requests) == 2:
            raise httpx.ConnectTimeout("cancel")
        if scenario == "refused":
            return httpx.Response(409)
        return httpx.Response(200, json={"deleted": True, "id": "vid_29"})

    client = httpx.AsyncClient(transport=httpx.MockTransport(handle))
    monkeypatch.setattr(shorts.httpx, "AsyncClient", lambda **kw: client)
    poll = scenario in ("poll_timeout", "gateway_timeout")
    clock = iter([0, 1 if poll else 7201])
    monkeypatch.setattr(shorts, "time", SimpleNamespace(monotonic=lambda: next(clock)))
    monkeypatch.setattr(shorts.asyncio, "sleep", AsyncMock())
    with pytest.raises(TimeoutError, match="本地服务超时") as exc:
        await shorts.render(
            {"url": "http://localhost:8765"}, {}, tmp_path / "out.mp4", lambda **kw: None, lambda: False
        )
    expected = [("POST", url)]
    if poll:
        expected.append(("GET", url + "/vid_29"))
    attempts = {"retry": 2, "refused": 3}.get(scenario, 1)
    assert requests == expected + [("DELETE", url + "/vid_29")] * attempts
    assert "vid_29" in str(exc.value)
    assert ("查不到任务" in str(exc.value)) == (scenario == "gone")
    assert ("可能仍在计算" in str(exc.value)) == (scenario == "refused")


def test_marker_consent_is_per_request():
    plan = draft(audio="none", markers="  0.4 turn  ", source="private")
    assert shorts.generation_prompt(plan) == "Street scene"
    assert shorts.generation_prompt(plan, True) == "Street scene\n\n0.4 turn"
    assert plan.prompt == shorts.generation_prompt(plan)
    with pytest.raises(HTTPException, match="422"):
        shorts.generation_prompt(plan.model_copy(update={"prompt": "x" * 8000}), True)


def draft(**kwargs):
    return shorts.Plan(episode=1, unit="E1U1", prompt="Street scene", size="512x896", frames=97, seed=10, **kwargs)


def test_empty_work_is_visible_before_first_edit(tmp_path, monkeypatch):
    class Projects:
        def load_project(self, name):
            return {
                "generation_mode": "reference_video",
                "content_mode": "ad",
                "aspect_ratio": "16:9",
                "image_provider_t2i": "custom-2/image",
                "characters": {},
                "episodes": [{"episode": 1, "script_file": "scripts/episode_1.json"}],
            }

        def load_script_readonly(self, name, filename):
            raise FileNotFoundError(filename)

    monkeypatch.setattr(routes, "get_project_manager", Projects)
    monkeypatch.setattr(shorts, "root", lambda name: tmp_path)
    desk = routes.desk("new-work")
    assert desk["project_image_model"]
    assert desk["single"]
    assert desk["aspect"] == "16:9"
    assert desk["episodes"] == desk["shots"] == []


@pytest.mark.parametrize(("value", "want"), [(None, None), (8.58, 9), (0.2, 1), (0, 0), (float("nan"), None)])
def test_duration_compatibility(value, want):
    assert _duration_seconds(value) == want


def test_queue_keeps_only_reference_to_version():
    ticket = "c" * 32
    payload = reference_video_enqueue_payload(
        {"short_render": ticket, "prompt": "old", "references": ["old"]}, script_file="episode.json"
    )
    assert payload == {"short_render": ticket, "script_file": "episode.json"}
    assert CapacityTable({}, {}).get(shorts.PROVIDER, "video") == 1
    assert CapacityTable({}, {}).get(shorts.PROVIDER, "image") == 0


@pytest.mark.parametrize("url", ["https://example.org", "http://127.0.0.1@example.com", "http://192.0.2.1:8765"])
def test_local_only(url):
    with pytest.raises(ValueError, match="本机"):
        shorts.endpoint({"url": url})


def test_project_boundaries(tmp_path):
    with pytest.raises(ValueError, match="版本"):
        shorts.ticket_path(tmp_path, "../state")
    with pytest.raises((ValueError, HTTPException)):
        shorts.media(tmp_path, "source/../../secret.wav")
    with pytest.raises(ValidationError):
        draft(audio="forced", injected_url="http://example.org")


async def test_no_reference_needed(tmp_path):
    result = await shorts.prepare(draft(audio="none"), tmp_path, "a" * 32)
    assert result["frames"] == 97
    assert not (result.keys() & {"videos", "audios", "refs"})


async def test_requires_audio_source(tmp_path):
    with pytest.raises(ValueError, match="原声"):
        await shorts.prepare(draft(audio="forced"), tmp_path, "b" * 32)


async def test_forced_audio_from_same_clip(tmp_path, monkeypatch):
    async def decode(*args):
        assert "motion.mp4" in str(args)
        return b"tone"

    monkeypatch.setattr(shorts, "ffmpeg", decode)
    directory = tmp_path / "source"
    directory.mkdir()
    for filename in ["motion.mp4", "first.png", "second.png"]:
        (directory / filename).write_bytes(filename.encode())
    result = await shorts.prepare(
        draft(audio="forced", motion="source/motion.mp4", images=["source/first.png", "source/second.png"]),
        tmp_path,
        "a" * 32,
    )
    assert result["videos"][0]["data"].startswith("data:video/mp4;")
    assert result["audios"][0].endswith("dG9uZQ==")
    assert result["refs"][0]["data"] == shorts.data_uri(directory / "first.png")
    assert result["refs"][1]["data"] == shorts.data_uri(directory / "second.png")


def test_version_roundtrip(tmp_path):
    file = shorts.ticket_path(tmp_path, "f" * 32)
    record = {"plan": draft(audio="generate").model_dump()}
    shorts.store(file, record)
    assert shorts.read(file) == record


async def test_alternative_engine_rejects_unsupported_references(tmp_path):
    config = {"adapter": "text-video-json", "model": "example"}
    payload = await shorts.prepare(draft(audio="none"), tmp_path, "d" * 32)
    request = shorts.video_request(config, payload)
    assert request == {"model": "example", "prompt": "Street scene", "size": "512x896", "seconds": 4.042, "seed": 10}
    with pytest.raises(ValueError, match="参考素材"):
        shorts.video_request(config, {**payload, "videos": [{}]})


def test_studio_store_only_lists_project_media(tmp_path):
    files = shorts.project_media(tmp_path)
    local = files.workspace() / "test.png"
    local.write_bytes(b"sample")
    (tmp_path / "private.jpg").write_bytes(b"sample")
    assert files.keys() == ["source/shorts/test.png"]
    assert files.local_file(files.keys()[0]) == local
    for invalid in ("private.jpg", "source/../private.jpg", "/private.jpg"):
        with pytest.raises(HTTPException):
            files.local_file(invalid)


@pytest.mark.parametrize("intent", ["use", "export"])
async def test_separate_selection_from_export(tmp_path, monkeypatch, intent):
    from types import SimpleNamespace
    from unittest.mock import AsyncMock

    project = tmp_path
    plan = draft(audio="none")
    key = "e" * 32
    state = {"plan": plan.model_dump(), "text": plan.prompt, "file": "source/shorts/demo.mp4"}
    path = shorts.ticket_path(project, key)
    shorts.store(path, state)
    (project / state["file"]).write_bytes(b"fixture")
    monkeypatch.setattr(shorts, "root", lambda _: project)
    manager = SimpleNamespace(
        load_project=lambda name: {
            "generation_mode": "reference_video",
            "episodes": [{"episode": plan.episode, "script_file": "episode_1.json"}],
        },
        load_script=lambda *args: {"video_units": [{"unit_id": plan.unit, "text": plan.prompt}]},
    )
    monkeypatch.setattr(routes.units, "get_project_manager", lambda: manager)
    upload = AsyncMock(return_value={"version": 1})
    encode = AsyncMock()
    monkeypatch.setattr(routes.units, "upload_unit_video", upload)
    monkeypatch.setattr(shorts, "ffmpeg", encode)
    video = SimpleNamespace(duration_seconds=2.0, packet_count=48, dimensions="512x896")
    monkeypatch.setattr(routes, "probe_media", AsyncMock(return_value=SimpleNamespace(first_stream=lambda _: video)))
    await routes.publish("test", key, lambda s: s, intent=intent)
    assert upload.await_count == int(intent == "use")
    assert encode.await_count == int(intent == "export")
    assert bool(shorts.read(path).get("exports")) == (intent == "export")


async def test_terminal_tickets_do_not_lose_failure_state(tmp_path, monkeypatch):
    monkeypatch.setattr(shorts, "root", lambda name: tmp_path)
    for i, phase in enumerate(("失败", "已停止"), 1):
        shorts.store(
            shorts.folder(tmp_path) / (str(i) * 32 + ".json"),
            {"plan": {}, "phase": phase, "created": i, "finished": i + 1},
        )
    assert [v["status"] for v in await routes.versions("sample")] == ["cancelled", "failed"]


def test_labels_are_optional_local_metadata(tmp_path):
    directory = shorts.folder(tmp_path)
    (directory / "broken.label").write_bytes(b"broken")
    (directory / "sample.mp4").touch()
    shorts.store(directory / "sample.mp4.label", "Test clip")
    assert shorts.media_labels(tmp_path) == {"source/shorts/sample.mp4": "Test clip"}
