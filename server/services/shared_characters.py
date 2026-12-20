"""Compatibility adapter for clients using the original studio portrait endpoints."""

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field

from server.services import short_assets
from server.services import studio_library as library


class Link(BaseModel):
    model_config = ConfigDict(extra="forbid")
    source: str = Field(min_length=1, max_length=255)
    name: str = Field(min_length=1, max_length=200)


def actors(manager, name, data):
    entries = data.get("characters", {})
    if not any(v.get("studio_group") for v in entries.values()):
        return entries
    stored = library._read(manager)
    groups = library._legacy_groups(manager)
    result = {}
    for key, value in entries.items():
        group = value.get("studio_group")
        item = stored.get(group)
        linked = name in (item["members"] if item else groups.get(group, []))
        result[key] = {**value, "studio_group": group if linked else None}
    return result


def catalog(manager):
    result = library.catalog(manager)
    items = []
    for row in result["items"]:
        if row["kind"] != "character" or row["archived"]:
            continue
        d = row["details"]
        for project, label in row["members"].items():
            items.append(
                {
                    "project": project,
                    "name": label,
                    "title": manager.load_project(project).get("title") or project,
                    "group": row["id"],
                    "description": d["description"][:180],
                    "voice": bool(d["profile"].get("voice")),
                    "preview": manager.load_project(project)["characters"][label].get("studio_profile", {}).get("face"),
                }
            )
    return {"items": items, "unavailable": result["unavailable"]}


def _row(manager, project, label):
    for row in library.catalog(manager, project)["items"]:
        if row["kind"] == "character" and row["members"].get(project) == label and not row["archived"]:
            return row
    raise HTTPException(404, "人物已变更，请刷新作品")


def link(manager, target, selection: Link):
    row = _row(manager, selection.source, selection.name)
    if row["scope"] and target != selection.source:
        raise HTTPException(404, "找不到资产")
    if target not in row["members"]:
        row = library.commit(
            manager, library.Command(action="use", project=target, id=row["id"], version=row["version"])
        )
    return {"name": row["members"][target]}


def save(manager, source, change: short_assets.CharacterViews):
    row = _row(manager, source, change.actor)
    data = manager.load_project(source)
    short_assets.update_views(manager.get_project_path(source), data, change)
    details = library.Details.model_validate(
        library._legacy(change.actor, "character", data["characters"][change.actor])
    )
    cmd = library.Command(
        action="save", project=source, id=row["id"], version=row["version"], details=details, path="project"
    )
    library.commit(manager, cmd, uploads=library.paths(details.model_dump()))
