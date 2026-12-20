"""Named, project-owned reference sets. Only explicitly selected media are copied."""

import re
import shutil
import uuid
from pathlib import Path
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator

from lib.infra.path_safety import safe_join
from server.services import shorts

Slot = Literal["body", "face", "outfit", "voice", "setting"]


class ReferenceSet(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=60)
    notes: str = Field(default="", max_length=1500)
    slots: dict[Slot, str] = Field(max_length=5)
    extra_views: list[shorts.PictureView] = Field(default_factory=list, max_length=6)

    @model_validator(mode="after")
    def check_count(self):
        count = len(set(self.slots) - {"voice"}) + len(self.extra_views)
        if count > 6 or not (self.slots or self.extra_views):
            raise ValueError("请选择参考素材，图片最多 6 张")
        return self


class PortraitProfile(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, str_max_length=1500)
    face: str = ""
    body: str = ""
    voice: str | None = None
    identity: str = ""
    personality: str = ""
    style: str = ""
    changes: str = ""


class CharacterViews(BaseModel):
    model_config = ConfigDict(extra="forbid")
    actor: str = Field(min_length=1, max_length=200)
    profile: PortraitProfile | None = None
    revision: int = Field(default=0, ge=0)
    previous: list[shorts.PictureView] = Field(max_length=60)
    views: list[shorts.PictureView] = Field(max_length=60)


def update_views(project: Path, data: dict, change: CharacterViews) -> None:
    actor = data.get("characters", {}).get(change.actor)
    if actor is None:
        raise HTTPException(404, "人物已变更，请刷新作品")
    if actor.get("studio_views", []) != [item.model_dump() for item in change.previous]:
        raise HTTPException(409, "人物参考图已在其他页面变更，请刷新后再试")
    seen = set()
    for item in change.views:
        path = shorts.media(project, item.path)
        if path.suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp"} or item.kind == "other":
            raise HTTPException(400, "请选择面部或身形图片")
        if path in seen:
            raise HTTPException(400, "人物参考图不能重复")
        seen.add(path)
    if change.profile is not None:
        if actor.get("studio_revision", 0) != change.revision:
            raise HTTPException(409, "人物参考图已在其他页面变更，请刷新后再试")
        fixed = {actor.get("character_sheet"), actor.get("reference_image")}
        fixed.update(v.get("character_sheet") for v in (actor.get("derivatives") or {}).values())
        selected = set()
        for kind in ("face", "body"):
            key = getattr(change.profile, kind)
            if not key:
                continue
            choices = fixed | {item.path for item in change.views if item.kind == kind}
            if key not in choices or key in selected:
                raise HTTPException(400, "请重新选择有效的项目媒体")
            if shorts.media(project, key).suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp"}:
                raise HTTPException(400, "请选择面部或身形图片")
            selected.add(key)
        if change.profile.voice and shorts.media(project, change.profile.voice).suffix.lower() not in {
            ".wav",
            ".m4a",
            ".mp3",
        }:
            raise HTTPException(400, "请重新选择有效的项目媒体")
        actor["studio_profile"] = change.profile.model_dump(exclude_none=True)
        actor["studio_revision"] = change.revision + 1
    actor["studio_views"] = [item.model_dump() for item in change.views]


def snapshot(source: Path, target: Path, item: ReferenceSet) -> ReferenceSet:
    files = {}
    paths: dict[str, str] = {**item.slots}
    paths.update({f"extra-{i}": view.path for i, view in enumerate(item.extra_views)})
    for kind, rel in paths.items():
        path = shorts.media(source, rel)
        allowed = {".wav", ".mp3", ".m4a"} if kind == "voice" else {".png", ".jpg", ".jpeg", ".webp"}
        if path.suffix.lower() not in allowed or path.stat().st_size > 128 * 1024 * 1024:
            raise HTTPException(400, "参考素材类型或大小不符")
        files[kind] = path
    slots = {kind: copy_media(path, target) for kind, path in files.items()}
    extra = [view.model_copy(update={"path": slots.pop(f"extra-{i}")}) for i, view in enumerate(item.extra_views)]
    return ReferenceSet(name=item.name, notes=item.notes, slots=slots, extra_views=extra)


def save(project, item):
    copy = snapshot(project, project, item)
    key = uuid.uuid4().hex
    shorts.store(shorts.folder(project) / f"{key}.preset", copy.model_dump())
    return {"id": key, **copy.model_dump()}


def list_sets(project):
    entries = sorted(shorts.folder(project).glob("*.preset"), key=lambda p: p.stat().st_mtime, reverse=True)
    return [
        {"id": path.stem, **ReferenceSet.model_validate(shorts.read(path)).model_dump()}
        for path in entries
        if not path.is_symlink() and re.fullmatch("[a-f0-9]{32}", path.stem)
    ]


def reuse(source, target, key):
    if not re.fullmatch("[a-f0-9]{32}", key):
        raise HTTPException(400, "无效的参考组合")
    path = safe_join(shorts.folder(source), f"{key}.preset")
    if not path.is_file() or path.is_symlink():
        raise HTTPException(404, "参考组合不存在")
    return snapshot(source, target, ReferenceSet.model_validate(shorts.read(path)))


def copy_media(path: Path, target: Path) -> str:
    library = safe_join(shorts.folder(target), "library")
    library.mkdir(exist_ok=True)
    content_hash = shorts.digest(path)
    dest = safe_join(library, content_hash + path.suffix.lower())
    if not dest.exists() or shorts.digest(dest) != content_hash:
        temp = library / f"{uuid.uuid4().hex}.tmp"
        try:
            shutil.copyfile(path, temp)
            if shorts.digest(temp) != content_hash:
                raise HTTPException(409, "复制时素材已变更，请重试")
            temp.replace(dest)
        finally:
            # hard-delete: temp -- atomic write staging file
            temp.unlink(missing_ok=True)
    return dest.relative_to(target).as_posix()
