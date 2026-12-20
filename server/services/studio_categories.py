"""Personal categories. Item identifiers are opaque and never resolved as paths."""

import unicodedata
from pathlib import Path
from typing import Annotated, Literal

import portalocker
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from server.services import shorts
from server.services.studio_library import Kind

Area = Literal["work"] | Kind
ItemId = Annotated[str, StringConstraints(min_length=1, max_length=512)]
CategoryId = Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{32}$")]


class Category(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: CategoryId
    name: str = Field(min_length=1, max_length=40)
    parent: CategoryId | None = Field(default=None, exclude_if=lambda value: value is None)
    items: list[ItemId] = Field(default_factory=list)


class Categories(BaseModel):
    model_config = ConfigDict(extra="forbid")
    revision: int = Field(ge=0, default=0)
    groups: list[Category] = Field(default_factory=list)


def location(manager, user_id: str, area: Area) -> Path:
    return manager.layout.user_memory_dir(user_id).parent / "studio-categories" / f"{area}.json"


def read(path: Path) -> Categories:
    return Categories.model_validate(shorts.read(path)) if path.is_file() else Categories()


def save(path: Path, data: Categories) -> Categories:
    names = set()
    parents: dict[str, str | None] = {}
    for group in data.groups:
        group.name = group.name.strip()
        canonical = unicodedata.normalize("NFKC", group.name).casefold()
        if not canonical or group.id in parents or any(ord(c) < 32 for c in group.name):
            raise HTTPException(422, "请使用其他分类名称")
        if (group.parent, canonical) in names:
            raise HTTPException(409, "分类名称已存在")
        names.add((group.parent, canonical))
        parents[group.id] = group.parent
        group.items = list(dict.fromkeys(group.items))

    # Each chain must terminate at a root in this account and area.
    checked: set[str] = set()
    for group_id in parents:
        chain: set[str] = set()
        node: str | None = group_id
        while node is not None and node not in checked:
            if node not in parents or node in chain:
                raise HTTPException(422, "无效的上级分类")
            chain.add(node)
            node = parents[node]
        checked.update(chain)

    path.parent.mkdir(parents=True, exist_ok=True)
    with portalocker.Lock(path.with_suffix(".lock"), mode="a"):
        if data.revision != read(path).revision:
            raise HTTPException(409, "分类已在其他窗口修改，请重新操作。")
        saved = data.model_copy(update={"revision": data.revision + 1})
        shorts.store(path, saved.model_dump())
        return saved
