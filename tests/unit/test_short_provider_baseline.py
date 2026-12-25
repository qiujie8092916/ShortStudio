"""Synthetic fixtures for the historical V6 request. No model or project access."""

import asyncio
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi import HTTPException

from lib.custom_provider import tela
from lib.generation.generation_queue import reference_video_enqueue_payload
from server.agent_runtime.drivers.codex import account_ref_from_codex_account
from server.services import short_providers, shorts, studio_images


def test_only_h3_ref2va_offers_768p_defaults():
    model = "minimax_h3_ref2va_pruned_int8_convrot.safetensors"
    spec = shorts.capabilities({"adapter": "tela", "model": model})
    assert spec["default_sizes"] == {"9:16": "768x1344", "16:9": "1344x768"}
    assert "default_sizes" not in shorts.capabilities({"adapter": "tela", "model": "other"})
    assert "default_sizes" not in shorts.capabilities({"adapter": "text-video-json", "model": model})


@pytest.mark.parametrize("url", ["https://example.test", "https://example.test/v1/"])
def test_remote_tela_requires_registered_source_and_routes_queue(url):
    config = {"provider": "custom-2", "adapter": "tela", "url": url, "api_key": "old", "model": "h3"}
    assert shorts.endpoint(config) == "https://example.test/v1"
    assert tela.headers(config) == {"Authorization": "Bearer old"}
    assert tela.headers({}) == {}
    assert shorts.fingerprint(config) == shorts.fingerprint({**config, "api_key": "new", "label": "renamed"})
    assert shorts.fingerprint(config) != shorts.fingerprint({**config, "model": "different"})
    payload = reference_video_enqueue_payload({"short_render": "x", "short_provider": "custom-2"}, script_file=None)
    assert payload["short_provider"] == "custom-2"


def rpc(*frames):
    return SimpleNamespace(
        stdout=SimpleNamespace(readline=AsyncMock(side_effect=[*(json.dumps(f).encode() for f in frames), b""])),
        stdin=SimpleNamespace(write=Mock(), drain=AsyncMock()),
    )


async def test_account_change_blocks_content_before_turn():
    proc = rpc({"id": 1}, {"id": 4, "result": {"account": {"type": "chatgpt", "email": "other@example.test"}}})
    with pytest.raises(HTTPException, match="409"):
        await studio_images._run(
            proc, ".", "private prompt", connection=SimpleNamespace(account_ref="different"), image=False
        )
    assert [json.loads(item.args[0])["method"] for item in proc.stdin.write.call_args_list] == [
        "initialize",
        "initialized",
        "account/read",
    ]


async def test_codex_text_requires_completed_turn_for_this_connection():
    account = {"type": "chatgpt", "email": "example@example.test"}
    connection = SimpleNamespace(account_ref=account_ref_from_codex_account(account)[0])
    proc = rpc(
        {"id": 1},
        {"id": 4, "result": {"account": account}},
        {"id": 2, "result": {"thread": {"id": "t"}}},
        {
            "method": "thread/tokenUsage/updated",
            "params": {"threadId": "t", "tokenUsage": {"total": {"inputTokens": 90, "outputTokens": 2}}},
        },
        {"method": "item/completed", "params": {"threadId": "t", "item": {"type": "agentMessage", "text": "ok"}}},
        {"method": "turn/completed", "params": {"threadId": "t", "turn": {"status": "completed"}}},
    )
    usage = {}
    assert await studio_images._run(proc, ".", "hello", connection=connection, image=False, usage=usage) == "ok"
    assert usage == {"inputTokens": 90, "outputTokens": 2}


async def test_subscription_rejects_invalid_structure_and_unsupported_inputs(monkeypatch, tmp_path):
    run = AsyncMock(return_value="invalid")
    monkeypatch.setattr(studio_images, "run_codex", run)
    text_backend = short_providers.CodexTextBackend(Mock(), "codex:1")
    schema = {"type": "object", "properties": {"title": {"type": "string"}}}
    with pytest.raises(HTTPException, match="502"):
        await text_backend.generate(short_providers.TextGenerationRequest(prompt="p", response_schema=schema))
    assert run.call_args.kwargs["schema"] == schema
    run.return_value = '{"title":"ok"}'
    result = await text_backend.generate(short_providers.TextGenerationRequest(prompt="p", response_schema=schema))
    assert result.text == run.return_value
    with pytest.raises(ValueError, match="输出上限"):
        await text_backend.generate(short_providers.TextGenerationRequest(prompt="p", max_output_tokens=1))
    image = short_providers.CodexImageBackend(Mock(), "codex:1")
    with pytest.raises(ValueError, match="比例"):
        await image.generate(
            short_providers.ImageGenerationRequest(
                prompt="p", output_path=tmp_path / "out.png", reference_images=[Mock()]
            )
        )
    assert run.await_count == 2


async def test_subscription_usage_and_no_fallback(monkeypatch):
    conn = SimpleNamespace(id=1)
    monkeypatch.setattr(short_providers, "subscriptions", AsyncMock(return_value={"codex:1": conn}))
    run_codex = AsyncMock(return_value="ok")
    monkeypatch.setattr(studio_images, "run_codex", run_codex)
    ledger = Mock()
    call = Mock()
    ledger.record.return_value = AsyncMock()
    ledger.record.return_value.__aenter__.return_value = call
    monkeypatch.setattr(short_providers, "Ledger", lambda: ledger)
    with pytest.raises(HTTPException, match="409"):
        await short_providers.text_reply("p", "u", "codex:2", [])
    assert await short_providers.text_reply("p", "u", "codex:1", []) == "ok"
    assert ledger.record.call_args.kwargs["billing_mode"] == "subscription"
    call.success.assert_called_once()
    run_codex.assert_awaited_once()


async def test_tela_reference_request_matches_saved_v6_contract(tmp_path, monkeypatch):
    source = tmp_path / "source"
    source.mkdir()
    for name in ("face.png", "body.png", "motion.mp4"):
        (source / name).write_bytes(name.encode())
    decode = AsyncMock(return_value=b"tone")
    monkeypatch.setattr(shorts, "ffmpeg", decode)
    # 260 was the observed output length, not the requested frame count.
    plan = shorts.Plan(
        episode=1,
        unit="E1U1",
        prompt="Dance",
        size="1088x1920",
        seed=42,
        fps=24,
        frames=249,
        audio="forced",
        motion="source/motion.mp4",
        images=["source/face.png", "source/body.png"],
    )
    config = {"adapter": "tela"}
    shorts.validate_plan(config, plan)
    request = shorts.video_request(config, await shorts.prepare(plan, tmp_path, "a" * 32))
    assert request == {
        "prompt": "Dance",
        "size": "1088x1920",
        "frames": 249,
        "seed": 42,
        "cfg": 1,
        "audio": "forced",
        "refs": [{"data": shorts.data_uri(source / name)} for name in ("face.png", "body.png")],
        "videos": [{"data": shorts.data_uri(source / "motion.mp4")}],
        "audios": ["data:audio/wav;base64,dG9uZQ=="],
    }
    decode.assert_awaited_once()


@pytest.mark.asyncio
async def test_import_preserves_wire_and_respects_deletion(monkeypatch, custom_providers_app_session_factory):
    factory = custom_providers_app_session_factory
    monkeypatch.setattr(shorts, "async_session_factory", factory)
    cfg = {"label": "H3", "url": "http://localhost:8765"}
    monkeypatch.setenv("SHORT_VIDEO_ENGINES", json.dumps({"local": cfg}))
    response = Mock()
    response.json.return_value = {"data": [{"id": "H3.safetensors"}]}
    get = AsyncMock(return_value=response)
    monkeypatch.setattr(shorts.httpx.AsyncClient, "get", get)
    # Legacy environment entries must not bypass provider enablement before migration.
    assert not await shorts.available_engines()
    await shorts.import_engines()
    await shorts.import_engines()
    get.assert_awaited_once()
    available = await shorts.available_engines()
    assert list(available) == ["local"]
    imported = available["local"]
    assert imported["provider"].startswith("custom-")
    assert imported["model"] == "H3.safetensors"
    assert shorts.video_request(imported, {"frames": 249}) == {"frames": 249}
    from server.routers.generation import shorts as routes

    monkeypatch.setattr(routes, "async_session_factory", factory)
    quote = await routes.quote("local", 249, 24, "1088x1920", True, 2)
    assert quote["amount"] is None
    assert quote["request_duration_seconds"] == 249 / 24
    async with factory() as session:
        repo = shorts.CustomProviderRepository(session)
        [(p, [m])] = await repo.list_providers_with_models()
        assert p.video_max_workers == 1
        assert m.endpoint == "tela"
        assert p.discovery_format == "tela"
        await repo.delete_provider(p.id)
        await session.commit()
    await shorts.import_engines()
    assert not await shorts.available_engines()


@pytest.mark.asyncio
async def test_defaults_import_preserves_disabled_and_stays_scoped(
    monkeypatch, tmp_path, custom_providers_app_session_factory
):
    from server.routers.generation import shorts as routes

    monkeypatch.setattr(routes, "async_session_factory", custom_providers_app_session_factory)
    monkeypatch.setattr(routes.studio_prompts, "collection", lambda manager, uid: tmp_path / uid / "studio-prompts")
    monkeypatch.setattr(short_providers, "subscriptions", AsyncMock(return_value={"codex:7": Mock()}))
    monkeypatch.setenv("SHORT_CODEX_IMAGES", "1")
    user = SimpleNamespace(id="default")
    path = tmp_path / user.id / "studio-models.json"
    await asyncio.to_thread(path.parent.mkdir)
    await asyncio.to_thread(path.write_text, '{"image":false,"video":"old"}')
    initial = await routes.defaults(user)
    assert not initial.image
    assert initial.image_source == "codex:7"
    assert initial.video == "old"
    await asyncio.to_thread(path.write_text, "{}")
    assert await routes.defaults(user) == initial
    assert (await routes.defaults(SimpleNamespace(id="other"))).image_source == "configured"


async def test_real_subscription_ledger(monkeypatch, custom_providers_app_session_factory):
    from sqlalchemy import text

    from lib.billing.ledger import Ledger

    factory = custom_providers_app_session_factory
    monkeypatch.setattr(short_providers, "Ledger", lambda: Ledger(session_factory=factory, publish_change=Mock()))
    monkeypatch.setattr(short_providers, "subscriptions", AsyncMock(return_value={"codex:1": Mock()}))
    monkeypatch.setattr(studio_images, "run_codex", AsyncMock(return_value="answer"))
    monkeypatch.setattr(studio_images, "generate", AsyncMock(return_value=(".png", b"test")))
    await short_providers.text_reply("demo", "default", "codex:1", [])
    await short_providers.image_bytes("demo", {}, "default", "codex:1", "draw", "1:1")
    async with factory() as session:
        rows = (
            await session.execute(text("SELECT billing_mode,status FROM api_calls WHERE project_name='demo'"))
        ).all()
        assert rows == [("subscription", "success")] * 2

        from lib.db.repositories.usage_repo import UsageFilters, UsageRepository

        repo = UsageRepository(session)
        for legacy in (False, True):
            if legacy:
                await session.execute(
                    text("UPDATE api_calls SET purpose='assistant_session' WHERE purpose='studio_chat'")
                )
            page = await repo.list_records(filters=UsageFilters(project_name="demo", agent=False))
            assert page["total"] == 2
            assert [item["purpose"] for item in page["items"]].count("studio_chat") == 1
            assert (await repo.list_records(filters=UsageFilters(project_name="demo", agent=True)))["total"] == 0


def test_reference_pricing_keeps_motion_and_fractional_durations(tmp_path):
    from arcreel_market_core.video_backend_contract import VideoGenerationRequest
    from lib.custom_provider.metering import CustomPriceSource
    from lib.db.repositories.custom_provider_repo import CustomModelPricing
    from server.services.admission.cost_estimation import VideoPriceSource, quote_video_call

    fields = {"duration": 249 / 24, "size": "1080p", "audio": False, "images": 2, "motion": True}
    estimate = shorts.reference_usage(**fields)
    final = shorts.reference_usage(**fields, output_seconds=260 / 24)
    assert final.dimensions == estimate.dimensions
    assert estimate.dimensions["input_video"]
    assert estimate.dimensions["reference_to_video"]
    assert estimate.quantities["output_seconds"] == 249 / 24
    assert final.quantities["output_seconds"] == 260 / 24
    request = VideoGenerationRequest(prompt="", output_path=tmp_path / "output.mp4", duration_seconds=249 / 24)
    pricing = CustomPriceSource(CustomModelPricing(endpoint="tela", multiplier=1.5))
    source = VideoPriceSource(pricing, 0.8)
    # An existing catalog entry is used only in this isolated pricing fixture.
    quote = quote_video_call("custom-5", "kling-v2-6", request, source, custom_usage=estimate)
    assert quote.amount == pytest.approx(249 / 24 * 0.5 * 1.5 * 0.8)
    assert quote_video_call("custom-5", "unpriced-test", request, source, custom_usage=estimate).amount is None
    actual = pricing.price(
        model="kling-v2-6", media_type="video", requests=(final,), provider_multiplier=0.8, estimate=False
    )
    assert actual.amount == pytest.approx(260 / 24 * 0.5 * 1.5 * 0.8)


@pytest.mark.parametrize("key", ["", "test-only"])
async def test_tela_remote_transport_keeps_prefix_and_auth(key, monkeypatch, tmp_path):
    client = tela.httpx.AsyncClient
    calls = []

    def respond(request):
        calls.append((request.method, request.url.path))
        assert request.headers.get("authorization") == ("Bearer " + key if key else None)
        if request.url.path.endswith("/content"):
            return tela.httpx.Response(200, content=b"fixture")
        return tela.httpx.Response(
            200, json={"id": "job", "status": "queued" if request.method == "POST" else "completed"}
        )

    monkeypatch.setattr(
        tela.httpx, "AsyncClient", lambda **kw: client(transport=tela.httpx.MockTransport(respond), **kw)
    )
    monkeypatch.setattr(tela.asyncio, "sleep", AsyncMock())
    monkeypatch.setattr(tela, "probe_media", AsyncMock(return_value=Mock()))
    await tela.render(
        {"url": "https://example.test/private/v1/", "api_key": key},
        {"frames": 249},
        tmp_path / "fixture.mp4",
        Mock(),
        lambda: False,
    )
    assert calls == [
        ("POST", "/private/v1/videos"),
        ("GET", "/private/v1/videos/job"),
        ("GET", "/private/v1/videos/job/content"),
    ]


async def test_configured_image_keeps_existing_billing_plane(monkeypatch):
    model = SimpleNamespace(provider_id="custom-4", model_id="example")
    runtime = Mock(resolve=AsyncMock(return_value=SimpleNamespace(snapshot=model, spec=Mock())))
    monkeypatch.setattr(short_providers, "ImageRuntime", lambda *_: runtime)

    async def generate(request):
        await asyncio.to_thread(request.output_path.write_bytes, b"example")
        return SimpleNamespace(image_path=request.output_path)

    backend = SimpleNamespace(model="example", generate=generate)
    monkeypatch.setattr(short_providers, "assemble_image", AsyncMock(return_value=backend))
    ledger = Mock()
    ledger.record.return_value = AsyncMock()
    ledger.record.return_value.__aenter__.return_value = Mock()
    monkeypatch.setattr(short_providers, "Ledger", lambda: ledger)
    result = await short_providers.image_bytes("demo", {}, "user", "configured", "prompt", "1:1")
    assert result == ("custom-4", "example", ".png", b"example")
    assert ledger.record.call_args.kwargs["billing_mode"] is None


async def test_subscription_discovery_paginates_without_starting_turn():
    account = {"type": "chatgpt", "email": "example@example.test"}
    connection = SimpleNamespace(account_ref=account_ref_from_codex_account(account)[0])
    proc = rpc(
        {"id": 1},
        {"id": 4, "result": {"account": account}},
        {
            "id": 5,
            "result": {"data": [{"model": "test-model"}, {"model": "hidden", "hidden": True}], "nextCursor": "abc"},
        },
        {"id": 5, "result": {"data": [{"model": "next", "displayName": "Next"}]}},
    )
    result = await studio_images._run(proc, ".", "", connection=connection, discover=True, image=False)
    assert result == {"test-model": "test-model", "next": "Next"}
    frames = [json.loads(c.args[0]) for c in proc.stdin.write.call_args_list]
    assert [f["method"] for f in frames][-2:] == ["model/list", "model/list"]
    assert frames[-1]["params"]["cursor"] == "abc"
    assert not any(f["method"] == "turn/start" for f in frames)


async def test_unified_subscription_inventory(monkeypatch, custom_providers_app_session_factory, tmp_path):
    from lib.agent.session_config import list_agent_model_options
    from lib.db.repositories.agent_connection_repo import AgentConnectionRepository
    from server.routers.generation import shorts as routes
    from server.routers.providers import provider_models as models

    factory = custom_providers_app_session_factory
    user = SimpleNamespace(id="default")
    monkeypatch.setattr(routes, "async_session_factory", factory)
    monkeypatch.setattr(routes.studio_prompts, "collection", lambda manager, uid: tmp_path / uid / "studio-prompts")
    monkeypatch.setattr(short_providers, "async_session_factory", factory)
    monkeypatch.setattr(studio_images, "run_codex", AsyncMock(return_value={"demo-model": "Demo"}))
    monkeypatch.setattr(studio_images, "available", AsyncMock(return_value=True))
    async with factory() as session:
        conn = await AgentConnectionRepository(session).create(
            engine_kind="codex", display_name="Test", account_ref="abc"
        )
        cid = conn.id
        await session.commit()
        request = SimpleNamespace(method="POST")

        async def update(change=None):
            return await models.subscription_models(cid, user, request, change, session)

        page = await update()
        assert {m.model_id for m in page.models} == {"auto", "demo-model", "image_generation"}
        ref = f"codex:{cid}/demo-model"
        patch = {"default_text_backend": ref}
        await routes.save_personal_models(session, user, patch)
        assert patch == {}
        await session.commit()
        settings = {}
        options = {"text_backends": [], "image_backends": [], "provider_names": {}, "model_names": {}}
        await routes.studio_options(session, user, settings, options)
        assert settings["default_text_backend"] == ref
        assert ref in options["text_backends"]
        assert ref not in options["image_backends"]
        assert f"codex:{cid}/image_generation" in options["image_backends"]
        with pytest.raises(HTTPException):
            await short_providers.resolve_subscription("other", ref, "text")
        with pytest.raises(HTTPException):
            await short_providers.resolve_subscription(user.id, ref, "image")
        agent = await list_agent_model_options(session)
        assert "demo-model" in agent.direct_connections[0].subscription_models
        assert "image_generation" not in agent.direct_connections[0].subscription_models
        await update(models.SubscriptionToggle(model_id="demo-model", enabled=False))
        refreshed = await update()
        assert not next(m for m in refreshed.models if m.model_id == "demo-model").enabled
        with pytest.raises(HTTPException):
            await short_providers.resolve_subscription(user.id, ref, "text")
        assert (await routes.defaults(user)).text_source == ref
        await update(models.SubscriptionToggle(model_id="demo-model", enabled=True))
        run_codex = AsyncMock(return_value="ok")
        monkeypatch.setattr(studio_images, "run_codex", run_codex)
        ledger = Mock()
        ledger.record.return_value = AsyncMock()
        ledger.record.return_value.__aenter__.return_value = Mock()
        monkeypatch.setattr(short_providers, "Ledger", lambda: ledger)
        await short_providers.text_reply("demo", user.id, ref, [])
        assert run_codex.call_args.kwargs["model"] == "demo-model"
        assert ledger.record.call_args.kwargs["model"] == "demo-model"
        assert ledger.record.call_args.kwargs["billing_mode"] == "subscription"


def test_tela_discovery_recognizes_unknown_file():
    from lib.custom_provider.discovery import _build_result_list

    (row,) = _build_result_list(["h3-custom.safetensors"], "tela")
    assert row["endpoint"] == "tela"
    assert row["media_type"] == "video"
    assert row["recognized"]
