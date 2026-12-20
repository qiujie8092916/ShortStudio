"""Snapshot one clip. Generation and billing records remain in their originating project."""

import hashlib
import shutil

from lib.infra.path_safety import safe_join
from server.services import shared_characters
from server.services import shorts as svc


def snapshot(pm, source, unit, versions, user_id):
    root = svc.root(source)
    workspace = svc.folder(root)
    key = unit["unit_id"]
    draft = workspace / (key + ".draft")
    draft = svc.read(draft) if draft.is_file() else None
    takes = [dict(row) for row in versions if row["plan"].get("unit") == key and row.get("file")]
    plans = [svc.Plan.model_validate(row["plan"]) for row in takes + ([draft] if draft else [])]
    actors = pm.load_project(source).get("characters", {})
    people = {}
    files = set()
    for plan in plans:
        files.update([plan.motion, plan.voice, *plan.images, *plan.slots.values(), *(v.path for v in plan.extra_views)])
        if plan.actor and plan.actor in actors:
            actor = actors[plan.actor]
            people[plan.actor] = actor
            if actor.get("studio_private"):
                files.update([actor.get("reference_image"), actor.get("character_sheet"), actor.get("reference_audio")])
                files.update(v.get("path") for v in actor.get("studio_views", []))
                files.update(v.get("character_sheet") for v in (actor.get("derivatives") or {}).values())
    owner = hashlib.sha256(str(user_id).encode()).hexdigest()
    notes = {}
    for row in takes:
        ticket = svc.ticket_path(root, row["id"]).stem
        files.add(row["file"])
        for export in row.get("exports", []):
            files.add(export["file"])
        directory = safe_join(workspace, "review", owner, ticket)
        notes[ticket] = [svc.read(p) for p in directory.glob("*.note") if not p.is_symlink()]
        for field in ("task", "task_id", "usage_id", "call_id", "job", "provider_task_id"):
            row.pop(field, None)
    current = (unit.get("generated_assets") or {}).get("video_clip")
    return (
        draft,
        takes,
        people,
        {key: svc.media(root, key) for key in files if key},
        owner,
        notes,
        svc.media(root, current) if current else None,
    )


def install(pm, source, destination, unit_id, snap, old_version, new_version):
    draft, takes, people, files, owner, notes, _ = snap
    target = svc.root(destination)
    for rel, path in files.items():
        dest = safe_join(target, rel)
        dest.parent.mkdir(parents=True, exist_ok=True)
        with path.open("rb") as src, dest.open("xb") as out:
            shutil.copyfileobj(src, out)
    for name, actor in people.items():
        if actor.get("studio_private"):
            copy = {**actor, "studio_private": True}
            copy.pop("studio_group", None)
            pm.upsert_assets(destination, "characters", {name: copy})
        else:
            shared_characters.link(pm, destination, shared_characters.Link(name=name, source=source))
    folder = svc.folder(target)
    if draft:
        draft["plan"].update(unit=unit_id, episode=1)
        svc.store(folder / (unit_id + ".draft"), draft)
    for row in takes:
        row["plan"].update(unit=unit_id, episode=1)
        row["selections"] = [new_version] if new_version and old_version in row.get("selections", []) else []
        for export in row.get("exports", []):
            if export.get("intent", "both") == "both":
                if new_version and export.get("version") == old_version:
                    export["version"] = new_version
                else:
                    export["intent"] = "export"
        svc.store(svc.ticket_path(target, row["id"]), row)
        for i, note in enumerate(notes[row["id"]]):
            directory = safe_join(folder, "review", owner, row["id"])
            directory.mkdir(parents=True, exist_ok=True)
            svc.store(directory / f"{i}.note", note)
