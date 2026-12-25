import asyncio
import time

import pytest

from server.services import short_memory as guard

LOCAL = {"url": "http://host.docker.internal:8765/v1", "adapter": "tela"}


def test_pressure_hint_is_diagnostic_only(tmp_path):
    import os

    path = tmp_path / "free"
    pressure = tmp_path / "free.pressure"
    path.write_text(str(6 * guard.GIB))
    pressure.write_text(f"{29 * guard.GIB} {2 * guard.GIB} 3")
    assert not guard.pressure_hint(path, 14)
    assert "保留共享缓存" in guard.pressure_hint(path, 30)
    assert "无需重复提交" in guard.pressure_hint(path, 120)
    assert guard.available(path) == 6 * guard.GIB
    os.utime(pressure, (time.time() - 90,) * 2)
    assert "WSL" not in guard.pressure_hint(path, 35)
    pressure.write_text("bad")
    assert "WSL" not in guard.pressure_hint(path, 35)


def test_native_buffer():
    assert guard.required_bytes("1088x1920", 417) >= 12 * 2**30 + 430 * 1088 * 1920 * 3


def test_long_profile(monkeypatch):
    config = dict(LOCAL, model=guard.LOCAL_H3)
    monkeypatch.setenv("SHORT_TELA_MEMORY_FILE", "free")
    monkeypatch.setenv("SHORT_TELA_LONG_WINDOW", "1")
    for size in ("768x1344", "1344x768"):
        assert guard.window_options(config, size, 417) == {"window-frames": 249}
        assert guard.required_bytes(size, 417, config) > 17 * guard.GIB
        assert not guard.window_options(config, size, 249)
        assert not guard.window_options(dict(config, model="other"), size, 417)
        assert not guard.window_options(dict(config, url="https://remote.invalid"), size, 417)
    assert not guard.window_options(config, "1088x1920", 417)
    monkeypatch.setenv("SHORT_TELA_LONG_WINDOW", "0")
    assert not guard.window_options(config, "768x1344", 417)
    assert guard.required_bytes("768x1344", 417, config) > 23 * guard.GIB


def test_empty_listener_reserves_memory_before_selecting_window(monkeypatch, tmp_path):
    config = dict(LOCAL, model=guard.LOCAL_H3)
    monkeypatch.setenv("SHORT_TELA_MEMORY_FILE", str(tmp_path / "free"))
    monkeypatch.setenv("SHORT_TELA_LONG_WINDOW", "1")
    free = 29 * guard.GIB
    args = ("768x1344", 417, config, free)
    (tmp_path / "free.cold").write_text("1")
    (tmp_path / "free.warm").write_text(f"{free} {7 * guard.GIB}")
    assert guard.window_options(config, *args[:2], free) == {"window-frames": 249}
    assert guard.required_bytes(*args) == guard.decode_bytes(*args[:2]) + 23 * guard.GIB
    assert guard.load_reserve(dict(config, model="other")) == 0
    assert guard.load_reserve(dict(config, url="https://remote.invalid")) == 0
    assert not guard.window_options(config, *args[:2], 35 * guard.GIB)
    (tmp_path / "free.cold").write_text("0")
    assert not guard.window_options(config, *args[:2], free)


def test_warm_discount_is_bounded_and_optional(monkeypatch, tmp_path):
    import os

    config = dict(LOCAL, model=guard.LOCAL_H3)
    monkeypatch.setenv("SHORT_TELA_MEMORY_FILE", str(tmp_path / "free"))
    monkeypatch.setenv("SHORT_TELA_LONG_WINDOW", "1")
    free = 11 * guard.GIB
    hint = tmp_path / "free.warm"
    args = ("768x1344", 417, config, free)
    cold = guard.required_bytes(*args)
    for line in ("", "bad", f"{free + 1} 1", f"{free} -1", f"{free} {8 * guard.GIB}"):
        hint.write_text(line)
        assert guard.required_bytes(*args) == cold
    hint.write_text(f"{free} {7 * guard.GIB}")
    assert guard.required_bytes(*args) == cold - 7 * guard.GIB
    assert guard.required_bytes(*args) > guard.decode_bytes("768x1344", 417)
    assert not guard.window_options(config, "768x1344", 417, 24 * guard.GIB)
    os.utime(hint, (time.time() - 60,) * 2)
    assert guard.required_bytes(*args) == cold


@pytest.mark.asyncio
async def test_wait_then_submit_once(monkeypatch, tmp_path):
    sample = tmp_path / "free"
    monkeypatch.setenv("SHORT_TELA_MEMORY_FILE", str(sample))
    phases = []
    sample.write_text(str(int(4.59 * 2**30)))
    sequence = iter([4.22, 10.36, 11.04, 15, 15, 15])

    async def tick(_):
        await asyncio.to_thread(sample.write_text, str(int(next(sequence) * 2**30)))

    monkeypatch.setattr(asyncio, "sleep", tick)
    await guard.wait(LOCAL, "1088x1920", 417, lambda **kw: phases.append(kw["phase"]), lambda: False)
    assert "4.59" in phases[0]
    assert "4.22" in phases[1]
    assert "等待" in phases[2]
    assert "10.36" in phases[2]
    assert "等待" in phases[3]
    assert "11.04" in phases[3]


@pytest.mark.asyncio
async def test_stale_and_cancel(monkeypatch, tmp_path):
    import os

    sample = tmp_path / "free"
    monkeypatch.setenv("SHORT_TELA_MEMORY_FILE", str(sample))
    sample.write_text(str(16 * 2**30))
    os.utime(sample, (time.time() - 100,) * 2)
    assert guard.available(sample) is None
    sample.write_text("bad")
    assert guard.available(sample) is None
    with pytest.raises(ValueError, match="停止"):
        await guard.wait(LOCAL, "1088x1920", 417, lambda **kw: None, lambda: True)
    await guard.wait({"url": "https://remote.invalid"}, "1088x1920", 417, None, None)


@pytest.mark.asyncio
@pytest.mark.parametrize("failure", [False, True])
async def test_no_resubmit(monkeypatch, tmp_path, failure):
    from unittest.mock import AsyncMock, Mock

    import httpx2 as httpx

    from lib.custom_provider import tela

    methods = []

    def handle(request):
        methods.append(request.method)
        if request.method == "POST":
            return httpx.Response(
                200,
                json={
                    "status": "failed" if failure else "completed",
                    "id": "vid_test",
                    "error": "h3 decoded video frames: needs 2.51 GiB host RAM",
                },
            )
        assert request.url.path.endswith("/vid_test/content")
        return httpx.Response(503 if len(methods) == 2 else 200, content=b"test")

    client = httpx.AsyncClient(transport=httpx.MockTransport(handle))
    monkeypatch.setattr(tela.httpx, "AsyncClient", lambda **kw: client)
    monkeypatch.setattr(tela, "probe_media", AsyncMock(return_value=Mock()))
    monkeypatch.setattr(asyncio, "sleep", AsyncMock())
    state = {}
    job = tela.render(LOCAL, {}, tmp_path / "out.mp4", state.update, lambda: False)
    if failure:
        with pytest.raises(ValueError, match="解码内存不足"):
            await job
        assert methods == ["POST"]
    else:
        await job
        assert methods == ["POST", "GET", "GET"]
    assert state["remote"] == "vid_test"


@pytest.mark.asyncio
async def test_timeout_without_sample(monkeypatch, tmp_path):
    monkeypatch.setenv("SHORT_TELA_MEMORY_FILE", str(tmp_path / "missing"))
    with pytest.raises(ValueError, match="未提交"):
        await guard.wait(LOCAL, "1088x1920", 417, None, lambda: False, deadline=-1)


@pytest.mark.asyncio
async def test_requires_distinct_samples(monkeypatch):
    from unittest.mock import AsyncMock

    monkeypatch.setenv("SHORT_TELA_MEMORY_FILE", "free")
    readings = iter([(1, 16 * guard.GIB), (1, 16 * guard.GIB), (2, 16 * guard.GIB)])
    monkeypatch.setattr(guard, "sample", lambda path: next(readings))
    sleep = AsyncMock()
    monkeypatch.setattr(asyncio, "sleep", sleep)
    await guard.wait(LOCAL, "1088x1920", 417, lambda **kw: None, lambda: False)
    assert sleep.await_count == 2


def test_memory_record_preserves_low_poll_after_failure(tmp_path):
    path = tmp_path / "free"
    stats = {}
    for gib, phase in [(15, "提交视频任务"), (5.43, "in_progress"), (11.04, "失败")]:
        path.write_text(str(int(gib * guard.GIB)))
        changes = {"phase": phase}
        if phase == "in_progress":
            changes.update(remote="vid_sample", progress=85)
        guard.observe(path, stats, changes, "1088x1920", 417)
        if phase == "in_progress":
            assert "解码内存偏低" in changes["phase"]
    assert stats["minimum"] == stats["last_poll"] == int(5.43 * guard.GIB)
    assert changes["phase"] == "失败"
    assert stats["admission"] == 15 * guard.GIB
