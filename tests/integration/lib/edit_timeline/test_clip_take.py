"""A take belongs to one occurrence, never to every edit of a unit."""

import json

import pytest
from pydantic import ValidationError

from lib.edit_timeline import EditTimelineError, EditTimelineService, RevisionAuthor
from lib.edit_timeline.operations import TimelineOperationAdapter
from lib.edit_timeline.takes import take_file
from lib.final_cut.service import FinalCutService
from lib.infra.media_probe import probe_media
from lib.project.project_manager import ProjectManager
from tests.factories import make_test_video

AUTHOR = RevisionAuthor(kind="arcreel_agent")


@pytest.mark.usefixtures("three_clips")
async def test_take_scope_trim_and_export_ownership(pm: ProjectManager, service: EditTimelineService) -> None:
    root = pm.get_project_path("demo")
    folder = root / "source" / "shorts"
    folder.mkdir(parents=True, exist_ok=True)
    ticket, output = "a" * 32, "b" * 32
    raw, cut = folder / f"{ticket}.mp4", folder / f"cut-{output}.mp4"
    make_test_video(raw, duration_sec=2.0)
    make_test_video(cut, duration_sec=0.5)
    record = {
        "plan": {"unit": "E1U1", "episode": 1},
        "file": raw.relative_to(root).as_posix(),
        "exports": [{"file": cut.relative_to(root).as_posix()}],
    }
    (folder / f"{ticket}.json").write_text(json.dumps(record), encoding="utf-8")
    assert take_file(root, 2, "E1U1", ticket) is None
    assert take_file(root, 1, "E1U2", ticket) is None
    assert take_file(root, 1, "E1U1", f"{ticket}:{output}")[1] == cut
    assert take_file(root, 1, "E1U1", f"{ticket}:{ticket}") is None
    with pytest.raises(ValidationError):
        TimelineOperationAdapter.validate_python({"op": "set_take", "clip": "c1", "take": "../other"})

    a, b = [await service.create_from_script("demo", episode=1, name=name, author=AUTHOR) for name in ("A", "B")]
    first = a.clips[0].id

    async def edit(base: int, *ops):
        return await service.edit(
            "demo",
            a.timeline.id,
            base_revision=base,
            author=AUTHOR,
            summary="test",
            operations=[TimelineOperationAdapter.validate_python(op) for op in ops],
        )

    await edit(
        1,
        {"op": "insert", "unit_id": "E1U1", "after": first},
        {"op": "set_trim", "clip": first, "trim": {"source_in": 0.1, "source_out": 0.9}},
    )
    await edit(2, {"op": "set_take", "clip": first, "take": ticket})
    clips = (await service.read("demo", a.timeline.id)).clips
    assert clips[0].take == ticket
    assert clips[0].source_duration == 2.0
    assert clips[0].duration == 0.8
    assert clips[0].trim.basis_version == clips[0].video_version
    assert clips[1].take is None
    assert clips[1].source_duration == 1.0
    assert (await service.read("demo", b.timeline.id)).clips[0].source_duration == 1.0
    with pytest.raises(EditTimelineError):
        await edit(3, {"op": "set_take", "clip": first, "take": f"{ticket}:{output}"})
    with pytest.raises(EditTimelineError):
        await edit(3, {"op": "set_take", "clip": clips[-1].id, "take": ticket})
    await edit(3, {"op": "set_take", "clip": first, "take": None})
    restored = (await service.read("demo", a.timeline.id)).clips[0]
    assert restored.take is None
    assert restored.duration == 0.8
    assert restored.source_duration == 1.0

    await edit(
        4,
        {"op": "set_trim", "clip": first, "trim": None},
        {"op": "set_take", "clip": first, "take": f"{ticket}:{output}"},
    )
    result = await FinalCutService(pm).render(
        "demo", a.timeline.id, narration="without_narration", subtitles="no_subtitles"
    )
    stream = (await probe_media(root / result.artifact_path)).first_stream("video")
    assert stream
    assert stream.duration_seconds == pytest.approx(3.5, abs=0.05)

    from server.services.studio_deliveries import catalogue

    async def rows():
        return catalogue(root, [], {x.id: x for x in await service.list_timelines("demo")})

    original = (await rows())[0]
    assert original["current"]
    initial = (root / original["file"]).read_bytes()
    await edit(5, {"op": "duplicate", "clip": first})
    await FinalCutService(pm).render("demo", a.timeline.id, narration="without_narration", subtitles="no_subtitles")
    recent, prior = await rows()
    assert prior["file"] == original["file"]
    assert (root / prior["file"]).read_bytes() == initial
    assert not prior["current"]
    assert recent["current"]
    assert recent["bytes"] > 0
    isolated = await service.create_for_clip("demo", episode=1, unit="E1U1", take=ticket, name="Only", author=AUTHOR)
    assert len(isolated.clips) == 1
    assert isolated.duration == 2
    clone = await service.create_for_clip(
        "demo",
        episode=1,
        unit="E1U1",
        take=ticket,
        name="Clone",
        author=AUTHOR,
        source_id=a.timeline.id,
        source_revision=6,
        occurrence=first,
    )
    assert clone.clips[0].take == ticket
    assert clone.clips[1].take == f"{ticket}:{output}"
    assert (await service.read("demo", a.timeline.id)).clips[0].take == f"{ticket}:{output}"
    await edit(
        6,
        {
            "op": "set_caption",
            "clip": first,
            "caption": None,
            "cues": [{"start_ms": 20, "end_ms": 450, "text": "test"}],
        },
        {"op": "split", "clip": first, "offset": 0.2},
    )
    split = await service.read("demo", a.timeline.id)
    assert split.clips[0].cues[0].end_ms == 200
    assert split.clips[1].cues[0].end_ms == 250
    assert split.duration == 4.0
    with pytest.raises(EditTimelineError):
        await service.restore("demo", a.timeline.id, revision=6, author=AUTHOR, expected_revision=6)
    await service.restore("demo", a.timeline.id, revision=6, author=AUTHOR, expected_revision=7)
    assert len((await service.read("demo", a.timeline.id)).clips) == 5
