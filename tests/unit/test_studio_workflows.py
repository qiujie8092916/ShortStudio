from array import array
from types import SimpleNamespace

import pytest
from pydantic import TypeAdapter, ValidationError

from lib.edit_timeline.model import CaptionTrack
from lib.final_cut.subtitles import with_clip_captions
from server.services import shorts
from server.services.studio_tools import Selection, rhythm


def test_timed_captions_use_clip_time_and_trim():
    track = TypeAdapter(CaptionTrack).validate_python(
        [
            {"start_ms": 0, "end_ms": 450, "text": "one"},
            {"start_ms": 500, "end_ms": 1500, "text": "two"},
        ]
    )
    part = SimpleNamespace(clip=SimpleNamespace(clip_id="c"), start_frame=24, end_frame=48)
    plan = SimpleNamespace(clips=[part], profile=SimpleNamespace(fps=24))
    cues = with_clip_captions((), plan, {}, {"c": track})
    assert [(v.start_us, v.end_us, v.text) for v in cues] == [(1000000, 1450000, "one"), (1500000, 2000000, "two")]


@pytest.mark.parametrize("end", [0, 501, -1])
def test_invalid_timings(end):
    with pytest.raises(ValidationError):
        TypeAdapter(CaptionTrack).validate_python(
            [{"start_ms": 0, "end_ms": end, "text": "one"}, {"start_ms": 500, "end_ms": 900, "text": "two"}]
        )


def test_rhythm():
    samples = array("h", [0] * 3000)
    assert rhythm(samples)["bpm"] is None
    for n in range(0, 3000, 500):
        samples[n] = 31000
    assert rhythm(samples)["bpm"] == 120


def test_filters_are_closed():
    assert "fps=24" in Selection(path="demo", mode="clip", fps=24).filters()[-1]
    with pytest.raises(ValidationError):
        Selection(path="demo", mode="clip", ratio="1:1,other")


def test_invalid_engine_does_not_break_gallery(monkeypatch):
    monkeypatch.setenv(
        "SHORT_VIDEO_ENGINES", '{"bad":{"url":"https://example.org"},"local":{"url":"http://127.0.0.1:8000"}}'
    )
    assert list(shorts.engines()) == ["local"]


def test_preview_cookie_scope_and_expiry(monkeypatch, tmp_path):
    import jwt
    from fastapi import HTTPException, Response

    from server.routers.generation import shorts as router

    key = "offline-test-key-only-" * 3
    monkeypatch.setattr(router, "get_token_secret", lambda: key)
    monkeypatch.setattr(shorts, "root", lambda _name: tmp_path)
    monkeypatch.setattr(shorts, "media", lambda root, name: root / name)
    file = tmp_path / "sample.mp4"
    file.touch()
    response = Response()
    request = SimpleNamespace(url=SimpleNamespace(scheme="https"), cookies={})
    url = router.playback("demo", file.name, request, response, SimpleNamespace(id=1))["url"]
    cookie = response.headers["set-cookie"]
    assert "Path=" + url in cookie
    assert "Secure" in cookie
    assert "HttpOnly" in cookie
    token = cookie.split(";", 1)[0].split("=", 1)[1]
    nonce = url.split("/")[-1]
    request.cookies["studio_play"] = token
    assert router.play(nonce, request).path == file
    with pytest.raises(HTTPException) as mismatch:
        router.play("other", request)
    assert mismatch.value.status_code == 403
    data = jwt.decode(token, key, algorithms=["HS256"])
    request.cookies["studio_play"] = jwt.encode(dict(data, exp=1), key, algorithm="HS256")
    with pytest.raises(HTTPException) as expired:
        router.play(nonce, request)
    assert expired.value.status_code == 401


def test_unlabelled_text_connection(monkeypatch, tmp_path):
    from lib.project.project_manager import ProjectManager
    from server.http.auth import CurrentUserInfo
    from server.routers.generation import shorts as router

    manager = ProjectManager(tmp_path)
    monkeypatch.setattr(router, "get_project_manager", lambda: manager)
    monkeypatch.setenv("SHORT_TEXT_URL", "http://127.0.0.1")
    monkeypatch.setenv("SHORT_TEXT_LABEL", "")
    monkeypatch.setenv("SHORT_TEXT_KEY", "demo")
    monkeypatch.setattr(router.short_text, "history", lambda *args: [])
    user = CurrentUserInfo(id="2", sub="test")
    assert router.conversations("demo", user)["provider"] == "文字助手"
