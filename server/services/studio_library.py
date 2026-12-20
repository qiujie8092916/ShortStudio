"""One directory for native project assets, global favorites and standalone studio records."""

import hashlib
import json
import uuid
from contextlib import ExitStack
from pathlib import Path
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field

from lib.artifacts.formal_write import formal_write_transaction
from lib.project.asset_types import ASSET_SPECS, build_asset_entry, find_project_asset_name, validate_asset_name
from lib.project.project_change_hints import emit_project_change_hint
from server.services import short_assets, shorts

Kind = Literal["character", "product", "scene", "prop", "image", "audio", "video"]
TYPES = ("character", "product", "scene", "prop")
AUDIO = {".wav", ".mp3", ".m4a"}
VIDEO = {".mp4", ".mov", ".webm"}
IMAGES = {".jpg", ".jpeg", ".png", ".webp"}


class Portrait(BaseModel):
    model_config = ConfigDict(extra="forbid")
    path: str = Field(min_length=1, max_length=1500)
    kind: Literal["face", "body", "other"] = "face"
    angle: str = Field(min_length=1, max_length=50)


class Details(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=8000)
    photos: list[Portrait] = Field(default_factory=list, max_length=80)
    profile: short_assets.PortraitProfile = Field(default_factory=short_assets.PortraitProfile)
    file: str = Field(default="", max_length=1500)


class Command(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["save", "use", "merge", "archive", "restore", "publish"]
    project: str = ""
    id: str = ""
    version: str = ""
    kind: Kind = "character"
    private: bool = False
    details: Details | None = None
    other: str = ""
    other_version: str = ""
    path: str = ""


def vault(pm):
    return pm.data_root / "studio-library"


def _read(pm):
    path = vault(pm) / "index.json"
    return shorts.read(path) if path.exists() else {}


def _hash(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def _legacy_groups(pm):
    path = pm.data_root / "studio-character-links.json"
    return shorts.read(path) if path.exists() else {}


def _legacy(name, kind, item):
    sheet = ASSET_SPECS[kind].sheet_field
    photos = {}

    def add(path, angle, role):
        if path:
            photos.setdefault(path, {"path": path, "angle": angle, "kind": role})

    add(item.get(sheet), "主图", "face")
    for title, variant in (item.get("derivatives") or {}).items():
        add(variant.get(sheet), title, "body")
    add(item.get("reference_image"), "原图", "face")
    for view in item.get("studio_views") or []:
        add(view["path"], view["angle"], view["kind"])
    profile = dict(item.get("studio_profile") or {})
    profile["voice"] = profile.get("voice", item.get("reference_audio")) or ""
    for role, angle in (("face", "默认面部"), ("body", "默认身形")):
        add(profile.get(role), angle, role)
    return {
        "name": name,
        "description": item.get("description") or "",
        "photos": list(photos.values()),
        "profile": profile,
        "file": "",
    }


def _row(key, kind, details, origin="", revision=0, scope=""):
    return {
        "id": key,
        "kind": kind,
        "details": details,
        "scope": scope,
        "origin": origin,
        "members": {},
        "revision": revision,
        "archived": False,
    }


def _index(pm, favorites, stored):
    rows = {k: dict(v) for k, v in stored.items()}
    groups = _legacy_groups(pm)
    titles = {}
    unavailable = []
    for project in sorted(pm.list_projects()):
        try:
            data = pm.load_project(project)
            titles[project] = data.get("title") or project
            for kind in TYPES:
                spec = ASSET_SPECS[kind]
                for name, item in (data.get(spec.bucket_key) or {}).items():
                    key = item.get("studio_group")
                    if key in stored and project in stored[key]["members"]:
                        continue
                    # Copies do not inherit membership or publish a private profile.
                    private_copy = bool(item.get("studio_private") or stored.get(key, {}).get("scope"))
                    if not key or project not in groups.get(key, []):
                        key = "work-" + _hash([project, kind, name])
                    if key in stored:
                        continue
                    if key not in rows:
                        rows[key] = _row(
                            key,
                            kind,
                            _legacy(name, kind, item),
                            project,
                            item.get("studio_revision", 0),
                            project if private_copy else "",
                        )
                    rows[key]["members"][project] = name
        except OSError, ValueError, TypeError, AttributeError, KeyError:
            unavailable.append(project)
    for a in favorites:
        key = "favorite-" + a["id"]
        kind = a["type"]
        if key in stored or kind not in TYPES:
            continue
        sheet = ASSET_SPECS[kind].sheet_field
        entry = {
            sheet: a.get("image_path"),
            "description": a.get("description"),
            "reference_audio": a.get("audio_path"),
            "derivatives": {d["name"]: {sheet: d["image_path"]} for d in a.get("derivatives", [])},
        }
        rows[key] = _row(key, kind, _legacy(a["name"], kind, entry), "@favorite")
    return rows, titles, unavailable


def _visible(row, project):
    return not row["scope"] or row["scope"] == project


def project_media_names(pm, project: str) -> dict[str, str]:
    """Only expose names of files actually installed in this project."""
    return {
        row["members"][project]: row["details"]["name"]
        for row in _read(pm).values()
        if row["kind"] not in TYPES and not row.get("merged") and row["members"].get(project) and _visible(row, project)
    }


def _public(row, titles):
    return {**row, "version": _hash(row), "works": [titles.get(p, p) for p in row["members"]]}


def catalog(pm, project="", favorites=()):
    rows, titles, unavailable = _index(pm, favorites, _read(pm))
    return {
        "items": [_public(row, titles) for row in rows.values() if _visible(row, project)],
        "unavailable": unavailable,
    }


def paths(d):
    return {p["path"] for p in d["photos"]} | {d["profile"].get("voice"), d.get("file")}


def resolve(pm, origin, path):
    if origin == "@favorite":
        parts = Path(path).parts
        root = pm.layout.global_assets_dir
        if len(parts) >= 3 and parts[0] == root.name and ".." not in parts and "\\" not in path:
            file = root.joinpath(*parts[1:])
            if (
                file.resolve().is_relative_to(root.resolve())
                and not file.is_symlink()
                and file.is_file()
                and file.suffix.lower() in shorts.MEDIA
            ):
                return file
        raise HTTPException(400, "请重新选择有效的项目媒体")
    return shorts.media(pm.get_project_path(origin) if origin else vault(pm), path)


def _snapshot(pm, row, details, upload_paths, upload_origin=""):
    d = details.model_dump()
    profile = d["profile"]
    names = {p["path"] for p in d["photos"]}
    if len(names) != len(d["photos"]) or any(profile[k] and profile[k] not in names for k in ("face", "body")):
        raise HTTPException(400, "请重新选择有效的项目媒体")
    old = paths(row["details"])
    cache = {}

    def take(path, allowed):
        if not path:
            return ""
        if path not in old and path not in upload_paths:
            raise HTTPException(400, "请重新选择有效的项目媒体")
        if path not in cache:
            src = resolve(pm, row["origin"] if path in old else upload_origin, path)
            if src.suffix.lower() not in allowed:
                raise HTTPException(400, "参考素材类型或大小不符")
            cache[path] = short_assets.copy_media(src, vault(pm))
        return cache[path]

    seen = set()
    photos = []
    for photo in d["photos"]:
        photo["path"] = take(photo["path"], IMAGES)
        if photo["path"] not in seen:
            photos.append(photo)
            seen.add(photo["path"])
    d["photos"] = photos
    for key in ("face", "body"):
        profile[key] = take(profile[key], IMAGES)
    if profile["body"] and profile["face"] == profile["body"]:
        raise HTTPException(400, "人物参考图不能重复")
    profile["voice"] = take(profile.get("voice"), AUDIO)
    d["file"] = take(d["file"], {"image": IMAGES, "video": VIDEO, "audio": AUDIO}.get(row["kind"], set()))
    if row["kind"] not in TYPES and not d["file"]:
        raise HTTPException(400, "请重新选择有效的项目媒体")
    row.update(details=d, origin="")


def _unique_name(data, name):
    try:
        candidate = validate_asset_name(name)
        n = 1
        while find_project_asset_name(data, candidate):
            n += 1
            suffix = f" ({n})"
            candidate = validate_asset_name(name[: 200 - len(suffix)] + suffix)
        return candidate
    except ValueError as exc:
        raise HTTPException(400, "请检查资产名称") from exc


def _install(pm, project, data, row, previous):
    """Keep the native project portable. No script, draft or version is rewritten."""
    kind = row["kind"]
    d = row["details"]
    root = pm.get_project_path(project)

    def local(path):
        return short_assets.copy_media(shorts.media(vault(pm), path), root) if path else ""

    if kind not in TYPES:
        file = local(d["file"])
        row["members"][project] = file
        return file
    spec = ASSET_SPECS[kind]
    bucket = data.setdefault(spec.bucket_key, {})
    name = previous or _unique_name(data, d["name"])
    item = bucket.setdefault(name, build_asset_entry(kind, d["description"]))
    item.update(
        description=d["description"],
        studio_private=bool(row["scope"]),
        studio_group=row["id"],
        studio_revision=row["revision"],
    )
    photos = d["photos"]
    if kind == "character":
        profile = dict(d["profile"])
        for field in ("face", "body", "voice"):
            profile[field] = local(profile.get(field))
        fixed = {item.get("character_sheet"), item.get("reference_image")}
        fixed.update(x.get("character_sheet") for x in (item.get("derivatives") or {}).values())
        if not profile["face"]:
            profile["face"] = local(next((v["path"] for v in photos if v["kind"] == "face"), ""))
        views = [{**v, "path": local(v["path"])} for v in photos]
        item.update(studio_profile=profile, studio_views=[v for v in views if v["path"] not in fixed])
    else:
        item[spec.sheet_field] = local(photos[0]["path"]) if photos else ""
    row["members"][project] = name
    return name


def _find(rows, key, project, version):
    row = rows.get(key)
    if not row or not _visible(row, project):
        raise HTTPException(404, "找不到资产")
    if version != _hash(row):
        raise HTTPException(409, "资产已变更，请刷新后重试")
    return row


def _preserve(pm, row):
    history = vault(pm) / "history"
    history.mkdir(exist_ok=True)
    path = history / (_hash(row) + ".json")
    if not path.exists():
        shorts.store(path, row)
    return path.stem


def commit(pm, cmd: Command, favorites=(), uploads=()):
    index = vault(pm) / "index.json"
    with pm.file_lock(index), ExitStack() as stack:
        stored = _read(pm)
        rows, titles, _ = _index(pm, favorites, stored)
        if cmd.project and cmd.project not in titles:
            raise HTTPException(404, "找不到作品")
        if cmd.id:
            row = _find(rows, cmd.id, cmd.project, cmd.version)
        elif cmd.action == "save" and cmd.details and (not cmd.private or cmd.project):
            row = _row(uuid.uuid4().hex, cmd.kind, {}, scope=cmd.project if cmd.private else "")
            row["details"] = {"photos": [], "profile": {}}
        else:
            raise HTTPException(400, "找不到资产")
        if cmd.action == "merge" and cmd.other == cmd.id:
            raise HTTPException(400, "找不到资产")
        other = _find(rows, cmd.other, cmd.project, cmd.other_version) if cmd.action == "merge" else None
        if other and (
            other["kind"] != row["kind"] or other["scope"] != row["scope"] or other["archived"] or row["archived"]
        ):
            raise HTTPException(409, "资产范围不一致")
        if cmd.action in ("restore", "archive"):
            if row.get("merged"):
                raise HTTPException(409, "资产已合并")
            row["archived"] = cmd.action == "archive"
        elif row["archived"]:
            raise HTTPException(409, "资产已归档")
        if cmd.action == "use" and not cmd.project:
            raise HTTPException(400, "找不到作品")
        if cmd.action == "publish" and (not cmd.project or row["scope"] != cmd.project):
            raise HTTPException(400, "资产范围不一致")
        members = dict(row["members"])
        if other:
            for name, local in other["members"].items():
                if name in members and members[name] != local:
                    raise HTTPException(409, "同一作品正在使用两份资产，请保留独立档案")
                members[name] = local
        if cmd.project and (cmd.action == "use" or not cmd.id):
            members.setdefault(cmd.project, "")
        writing = cmd.action in ("save", "merge", "publish") or row["origin"] != ""
        targets = set(members) if writing else ({cmd.project} if cmd.action == "use" else set())
        projects = {n: stack.enter_context(pm.locked_project_snapshot(n)) for n in sorted(targets & titles.keys())}
        # Recheck native membership after acquiring all project locks. An imported copy is independent.
        for n, data in projects.items():
            if row["kind"] not in TYPES or not members[n]:
                continue
            bucket = data.get(ASSET_SPECS[row["kind"]].bucket_key, {})
            original = other if other and n in other["members"] else row
            local = members[n]
            matches = [label for label, value in bucket.items() if value.get("studio_group") == original["id"]]
            if len(matches) == 1:
                members[n] = matches[0]
            elif (
                n == original["origin"]
                and local in bucket
                and _legacy(local, row["kind"], bucket[local]) == original["details"]
            ):
                pass
            elif local not in bucket:
                members[n] = ""
                if n != cmd.project or cmd.action != "use":
                    projects[n] = None
            else:
                raise HTTPException(409, "资产已变更，请刷新后重试")
        source = dict(row)
        if row["origin"]:
            _snapshot(pm, row, Details.model_validate(row["details"]), ())
        if cmd.id and cmd.action in ("save", "merge"):
            row["previous"] = _preserve(pm, row)
        if other:
            if other["origin"]:
                _snapshot(pm, other, Details.model_validate(other["details"]), ())
            other.update(merged=row["id"], archived=True)
            stored[other["id"]] = other
        if cmd.action == "save":
            if not cmd.details:
                raise HTTPException(400, "请检查资产名称")
            # UI edits of an untouched legacy record use its original paths.
            row.update(origin=source["origin"], details=source["details"])
            _snapshot(pm, row, cmd.details, set(uploads), cmd.project if cmd.path else "")
        if cmd.action == "publish":
            row["scope"] = ""
        if cmd.id and cmd.action in ("save", "merge"):
            row["revision"] += 1
        changed = []
        for name, data in projects.items():
            if data is None:
                row["members"].pop(name, None)
                continue
            _install(pm, name, data, row, members[name])
            if row["kind"] in TYPES:
                changed.append(name)
        stored[row["id"]] = row
        files = [pm.get_project_path(n) / "project.json" for n in changed]
        with formal_write_transaction(*files, index):
            for n in changed:
                bucket = ASSET_SPECS[row["kind"]].bucket_key
                pm.update_project_locked(
                    n, lambda current, data=projects[n], bucket=bucket: current.update({bucket: data[bucket]})
                )
            shorts.store(index, stored)
    for n in changed:
        emit_project_change_hint(n, source="webui", changed_paths=["project.json"])
    return _public(row, titles)
