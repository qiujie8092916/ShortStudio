"""Copy the chosen clip and the requesting reviewer's notes only."""

import hashlib
from unittest.mock import Mock

from server.services import shorts, studio_copy


def test_save_as_isolates_clip_and_does_not_reissue_tasks(tmp_path, monkeypatch):
    source = tmp_path / "source-project"
    destination = tmp_path / "destination-project"
    monkeypatch.setattr(shorts, "root", lambda name: tmp_path / name)
    pm = Mock()
    pm.load_project.return_value = {"characters": {}}
    folder = shorts.folder(source)
    destination.mkdir()
    plan = {
        "episode": 2,
        "unit": "E2U3",
        "prompt": "A river",
        "size": "720x1280",
        "frames": 73,
        "seed": 3,
        "audio": "none",
        "motion": "source/water.mp4",
    }
    ticket = "b" * 32
    take = {
        "id": ticket,
        "created": 11,
        "plan": plan,
        "file": f"source/shorts/{ticket}.mp4",
        "task": "original",
        "selections": [5],
        "exports": [{"file": "source/shorts/cut-" + "c" * 32 + ".mp4", "version": 2, "intent": "both"}],
    }
    shorts.store(folder / "E2U3.draft", {"plan": plan, "text": "A river"})
    shorts.store(folder / f"{ticket}.json", take)
    for path in (plan["motion"], take["file"], take["exports"][0]["file"], "source/not-used.mp4"):
        (source / path).write_bytes(path.encode())
    for name in ("owner", "other"):
        directory = folder / "review" / hashlib.sha256(name.encode()).hexdigest() / ticket
        directory.mkdir(parents=True)
        shorts.store(directory / "mark.note", {"seconds": 0.25, "text": name})
    other = {"plan": {"unit": "E2U4"}, "file": "source/not-used.mp4"}
    data = studio_copy.snapshot(pm, source.name, {"unit_id": "E2U3"}, [take, other], "owner")
    studio_copy.install(pm, source.name, destination.name, "E1U1", data, 5, 1)
    target = shorts.folder(destination)
    copied = shorts.read(target / f"{ticket}.json")
    assert copied["plan"]["unit"] == "E1U1"
    assert copied["plan"]["episode"] == 1
    assert shorts.read(target / "E1U1.draft")["plan"] == copied["plan"]
    assert copied["selections"] == [1]
    assert copied["exports"][0]["intent"] == "export"
    assert "task" not in copied
    assert not (target / f"{ticket}.task").exists()
    assert shorts.read(folder / f"{ticket}.json")["task"] == "original"
    assert shorts.read(folder / "E2U3.draft")["plan"]["unit"] == "E2U3"
    assert [shorts.read(file)["text"] for file in target.rglob("*.note")] == ["owner"]
    assert not (destination / "source/not-used.mp4").exists()
    assert (destination / copied["exports"][0]["file"]).is_file()
    assert (destination / plan["motion"]).is_file()
