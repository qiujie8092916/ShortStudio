"""Personal text snippets. Imports do not change system prompts or agent memory."""

import hashlib
import threading
import unicodedata
from pathlib import Path

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator

from server.services.shorts import read, store


class Snippet(BaseModel):
    model_config = ConfigDict(extra="forbid")
    app: str = Field(min_length=1, max_length=80)
    name: str = Field(min_length=1, max_length=160)
    content: str = Field(min_length=1, max_length=128000)

    @field_validator("app", "name", "content")
    @classmethod
    def nonempty(cls, text: str) -> str:
        if not text.strip() or "\0" in text:
            raise ValueError("不可导入空提示词")
        return text

    def key(self) -> str:
        identity = "\0".join(unicodedata.normalize("NFKC", v.strip()).casefold() for v in (self.app, self.name))
        return hashlib.sha256(identity.encode()).hexdigest()


_lock = threading.Lock()


def collection(manager, user_id: str) -> Path:
    return manager.layout.user_memory_dir(user_id).parent / "studio-prompts"


def list_snippets(directory: Path) -> list[dict]:
    return [
        {"id": p.stem, **Snippet.model_validate(read(p)).model_dump()}
        for p in sorted(directory.glob("*.json"), key=lambda f: f.name)
        if not p.is_symlink() and p.is_file()
    ]


def add_snippet(directory: Path, item: Snippet) -> dict:
    path = directory / (item.key() + ".json")
    with _lock:
        directory.mkdir(parents=True, exist_ok=True)
        if path.exists() or path.is_symlink():
            raise HTTPException(409, "同一应用下已有同名提示词，请改名后导入")
        store(path, item.model_dump())
    return {"id": item.key()}


def remove_snippet(directory: Path, key: str) -> dict:
    if len(key) != 64 or any(c not in "0123456789abcdef" for c in key):
        raise HTTPException(400, "无效的提示词编号")
    with _lock:
        path = directory / (key + ".json")
        if not path.is_file() or path.is_symlink():
            raise HTTPException(404, "提示词已移除")
        # hard-delete: out-of-scope -- personal template outside project storage
        path.unlink()
    return {"removed": key}
