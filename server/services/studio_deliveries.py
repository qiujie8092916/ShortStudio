"""Read-only project delivery catalogue. Never use client-supplied filesystem paths."""

import re
from datetime import datetime
from pathlib import Path

from fastapi import HTTPException

from lib.artifacts.rendered_artifact import read_render_record
from lib.infra.path_safety import safe_join
from server.services import shorts as svc


def catalogue(root: Path, versions: list[dict], timelines: dict):
    rows = []
    slots = set()
    groups = {}

    def add(path, **info):
        try:
            file = svc.media(root, path)
            rows.append({**info, "file": path, "bytes": file.stat().st_size})
        except OSError, ValueError, HTTPException:
            return

    for version in reversed(versions):
        plan = version["plan"]
        unit = plan.get("unit")
        groups[unit] = groups.get(unit, 0) + 1
        for index, item in enumerate(version.get("exports") or [], 1):
            path = item.get("file", "")
            if not re.fullmatch(r"source/shorts/cut-[0-9a-f]{32}\.mp4", path):
                continue
            if (root / path).is_file():
                add(
                    path,
                    kind="clip",
                    at=item["at"],
                    unit=unit,
                    number=groups[unit],
                    version=index,
                    original=item.get("original", False),
                    size=item.get("size"),
                    seconds=item.get("seconds"),
                    fps=item.get("fps"),
                )
    directory = safe_join(root, "source/shorts/deliveries")

    def render(path, slot, at, number, details):
        parts = slot.split("/")
        tl = parts[-2]
        item = timelines.get(tl)
        record = read_render_record(root, slot)
        current = bool(
            item
            and record
            and record.version == number
            and record.rendered_at == at
            and details.get("revision") == item.revision
        )
        add(
            path,
            kind="cut",
            at=datetime.fromisoformat(at).timestamp(),
            name=details.get("name") or (item.name if item else tl),
            version=number,
            revision=details.get("revision"),
            timeline=tl if item else None,
            episode=details.get("episode"),
            current=current,
            seconds=details.get("seconds"),
            size=details.get("size"),
            fps=details.get("fps"),
            music=details.get("music"),
            clips=details.get("clips", []),
            subtitles=details.get("subtitles", "burned_subtitles" in slot),
        )
        slots.add((slot, at, number))

    for index in directory.glob("*.delivery"):
        if index.is_symlink() or not index.with_suffix(".mp4").is_file():
            continue
        try:
            data = svc.read(index)
            if (
                not isinstance(data, dict)
                or not isinstance(data.get("slot"), str)
                or type(data.get("version")) is not int
            ):
                continue
            datetime.fromisoformat(data["at"])
        except ValueError, KeyError, TypeError, OSError:
            continue
        if not re.fullmatch(r"renders/episode_\d+/tl-[0-9a-f]{8}/final_cut\.[a-z_.]+\.mp4", data["slot"]):
            continue
        render(index.with_suffix(".mp4").relative_to(root).as_posix(), data["slot"], data["at"], data["version"], data)
    for item in timelines.values():
        for path in safe_join(root, f"renders/episode_{item.episode}/{item.id}").glob("final_cut.*.mp4"):
            slot = path.relative_to(root).as_posix()
            record = read_render_record(root, slot)
            if record and (slot, record.rendered_at, record.version) not in slots:
                render(slot, slot, record.rendered_at, record.version, {})
    return sorted(rows, key=lambda row: row["at"], reverse=True)
