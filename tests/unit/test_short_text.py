from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from scripts.shorts_text_provider import validate
from server.services import short_text, shorts


def turn(text="a", revision=0):
    return short_text.Turn(thread="f" * 32, revision=revision, text=text)


@pytest.mark.parametrize("text", ["data:image/png;base64,abc", "A" * 1024, "example\x00"])
def test_media_is_not_text(text):
    with pytest.raises(ValidationError):
        turn(text)
    with pytest.raises(ValueError, match=r"^$"):
        validate([{"role": "user", "text": text}])


def test_cannot_attach_files_or_override_endpoint():
    with pytest.raises(ValidationError):
        short_text.Turn.model_validate({**turn().model_dump(), "images": ["image.png"], "url": "http://example.org"})
    with pytest.raises(ValueError, match=r"^$"):
        validate([{"role": "user", "text": "a", "path": "secret"}])


@pytest.mark.asyncio
async def test_context_scope_and_conflict(tmp_path, monkeypatch):
    monkeypatch.setattr(shorts, "root", lambda name: tmp_path / name)
    calls = []

    async def reply(messages):
        calls.append(validate(messages))
        return "ok"

    monkeypatch.setattr(short_text, "reply", reply)
    for i in range(7):
        await short_text.converse("project", 1, turn(str(i), 2 * i))
    assert len(calls[-1]) == 11
    assert calls[-1][0] == {"role": "user", "text": "1"}
    assert len(short_text.history("project", 1)[0]["messages"]) == 14
    assert not short_text.history("project", 2)
    assert not short_text.history("other", 1)
    with pytest.raises(HTTPException) as exc:
        await short_text.converse("project", 1, turn())
    assert exc.value.status_code == 409


@pytest.mark.asyncio
async def test_legacy_export_duration(monkeypatch, tmp_path):
    monkeypatch.setattr(shorts, "root", lambda name: tmp_path)
    folder = shorts.folder(tmp_path)
    (folder / "cut.mp4").touch()

    async def probe(path):
        assert path == folder / "cut.mp4"
        return SimpleNamespace(first_stream=lambda kind: SimpleNamespace(duration_seconds=206 / 24))

    monkeypatch.setattr(shorts, "probe_media", probe)
    ticket = "a" * 32
    file = f"source/shorts/{ticket}.mp4"
    plan = {
        "unit": "E1U1",
        "episode": 1,
        "scene": "sample",
        "size": "736x1280",
        "frames": 209,
        "seed": 1,
        "prompt": "sample",
        "audio": "none",
    }
    state = {
        "plan": plan,
        "id": ticket,
        "duration": 209 / 24,
        "exports": [{"file": "source/shorts/cut.mp4", "crop": True}],
    }
    shorts.store(shorts.ticket_path(tmp_path, ticket), state)
    record = {"provider": shorts.PROVIDER, "project_name": "test", "segment_id": "E1U1", "output_path": file}
    assert shorts.usage_snapshot(record) == state
    assert shorts.usage_snapshot(dict(record, segment_id="E1U2")) is None
    assert shorts.usage_snapshot(dict(record, output_path="../" + file)) is None
    assert await shorts.export_facts("test", state) == {"exported_size": "720x1280", "exported_seconds": 206 / 24}
    assert shorts.export_size("736x1280", False) == "736x1280"
    state["exports"][0].update(seconds=2.5)
    assert (await shorts.export_facts("test", state))["exported_seconds"] == 2.5
