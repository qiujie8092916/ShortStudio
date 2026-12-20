"""Resolve a clip-local generation or export without changing the project's current video."""

import hashlib
import json
from pathlib import Path
from typing import Annotated

from pydantic import StringConstraints

TakeId = Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{32}(:[0-9a-f]{32})?$")]


def media_key(unit_id: str, take: str | None) -> str:
    return f"{unit_id}::{take}" if take else unit_id


def take_version(take: str) -> int:
    # A stable, JS-safe trim basis outside the sequential material version range.
    return (1 << 48) + int(hashlib.sha256(take.encode()).hexdigest()[:12], 16)


def take_file(root: Path, episode: int, unit: str, take: str) -> tuple[int, Path] | None:
    ticket, _, export = take.partition(":")
    if any(len(token) != 32 or any(c not in "0123456789abcdef" for c in token) for token in take.split(":")):
        return None
    folder = root / "source" / "shorts"
    record = folder / f"{ticket}.json"
    video = folder / (f"cut-{export}.mp4" if export else f"{ticket}.mp4")
    try:
        if any(p.is_symlink() for p in (folder.parent, folder, record, video)) or not video.is_file():
            return None
        state = json.loads(record.read_text(encoding="utf-8"))
        plan = state["plan"]
        if plan["episode"] != episode or plan["unit"] != unit or state["file"] != f"source/shorts/{ticket}.mp4":
            return None
        if export and not any(x["file"] == video.relative_to(root).as_posix() for x in state.get("exports", [])):
            return None
    except OSError, ValueError, KeyError, TypeError:
        return None
    return take_version(take), video
