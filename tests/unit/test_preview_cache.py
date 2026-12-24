import subprocess

import pytest

from lib.infra.ffmpeg import ffmpeg_executable
from server.services import preview_cache as cache


@pytest.mark.parametrize("quality", ["poster", "540", "720"])
def test_preview_is_separate_and_reusable(tmp_path, monkeypatch, quality):
    monkeypatch.setattr(cache, "cache_directory", lambda: tmp_path / "cache")
    file = tmp_path / "source.mp4"
    subprocess.run(
        [
            str(ffmpeg_executable()),
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=1088x1920:rate=24",
            "-frames:v",
            "12",
            "-c:v",
            "libx264",
            str(file),
        ],
        check=True,
    )
    original = file.read_bytes()
    stamp = file.stat().st_mtime_ns
    assert cache.target(file, "original") == file
    assert cache.prepare(file, quality) == "pending"
    out = cache.target(file, quality)
    cache._JOBS[out].result(timeout=30)
    assert cache.prepare(file, quality) == "ready"
    assert out.parent == tmp_path / "cache"
    assert out.stat().st_size > 0
    assert file.read_bytes() == original
    assert file.stat().st_mtime_ns == stamp
    if quality != "poster":
        data = out.read_bytes()
        assert data.index(b"moov") < data.index(b"mdat")
    file.write_bytes(original + b"changed")
    assert cache.target(file, quality) != out


def test_private_range_and_revalidation(tmp_path, monkeypatch):
    from types import SimpleNamespace

    from fastapi import FastAPI, Response
    from fastapi.testclient import TestClient

    from server.routers.generation import shorts

    monkeypatch.setattr(shorts, "get_token_secret", lambda: "offline-test-only-" * 3)
    monkeypatch.setattr(shorts.svc, "root", lambda _: tmp_path)
    monkeypatch.setattr(shorts.svc, "media", lambda root, name: root / name)
    monkeypatch.setattr(cache, "cache_directory", lambda: tmp_path / "cache")
    cache.cache_directory().mkdir()
    source = tmp_path / "input.mp4"
    source.write_bytes(b"original")
    cache.target(source, "540").write_bytes(b"preview")
    response = Response()
    request = SimpleNamespace(url=SimpleNamespace(scheme="https"))
    user = SimpleNamespace(id=123)
    url = shorts.playback("demo", source.name, request, response, user, "540")["url"]
    assert shorts.playback("demo", source.name, request, Response(), user, "540")["url"] == url
    assert shorts.playback("demo", source.name, request, Response(), user)["url"] != url
    app = FastAPI()
    app.include_router(shorts.playback_router, prefix="/api/v1")
    with TestClient(app, base_url="https://testserver") as client:
        assert client.get(url).status_code == 401
        cookie = response.headers["set-cookie"].split(";", 1)[0].split("=", 1)[1]
        client.cookies.set("studio_play", cookie)
        part = client.get(url, headers={"Range": "bytes=1-3"})
        assert part.status_code == 206
        assert part.content == b"rev"
        assert part.headers["cache-control"] == "private, no-cache"
        assert client.get(url, headers={"If-None-Match": part.headers["etag"]}).status_code == 304
        source.write_bytes(b"updated")
        assert client.get(url).status_code == 409
