"""Optional text-only project conversations, isolated from the tool-enabled agent."""

import asyncio
import hashlib
import os
import re
import time

import httpx2 as httpx
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator

from lib.infra.path_safety import safe_join
from server.services import shorts


class Turn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    text: str = Field(min_length=1, max_length=8000)
    thread: str = Field(pattern=r"^[a-f0-9]{32}$")
    revision: int = Field(ge=0)

    @field_validator("text")
    @classmethod
    def plain_text(cls, text):
        if re.search(r"data:|;base64|[\w+/=-]{512}|\x00", text, re.ASCII | re.I):
            raise ValueError("只支持文字，不接受媒体或编码数据")
        return text


def history_file(name, user_id):
    project = shorts.root(name)
    uid = hashlib.sha256(str(user_id).encode()).hexdigest()
    return safe_join(project, f"source/shorts/chat-{uid}.history")


def history(name, user_id):
    path = history_file(name, user_id)
    return shorts.read(path) if path.exists() else []


def config():
    url = os.getenv("SHORT_TEXT_URL")
    key = os.getenv("SHORT_TEXT_KEY")
    if not url or not key:
        raise HTTPException(503, "未配置文字服务")
    return shorts.endpoint({"url": url}), {"Authorization": "Bearer " + key}


async def reply(messages):
    url, headers = config()
    try:
        async with httpx.AsyncClient(timeout=165, trust_env=False) as client:
            response = await client.post(url + "/text", json=messages, headers=headers)
            if response.status_code == 429:
                raise HTTPException(409, "文字服务正在处理其他会话，请稍后再试")
            response.raise_for_status()
            text = response.json()["text"]
            if not isinstance(text, str) or not 0 < len(text) <= 8000:
                raise ValueError
            return text
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
        raise HTTPException(502, "文字服务未能应答，请检查本机连接和登录状态") from exc


_guard = asyncio.Lock()


async def converse(name, user_id, turn):
    threads = await asyncio.to_thread(history, name, user_id)
    active = next((x for x in threads if x["id"] == turn.thread), None)
    if active is None:
        active = {"id": turn.thread, "messages": []}
    if len(active["messages"]) != turn.revision:
        raise HTTPException(409, "会话已更新，请重新打开")
    question = {"role": "user", "text": turn.text}
    messages = [{"role": m["role"], "text": m["text"]} for m in active["messages"][-10:]]
    answer = await reply([*messages, question])
    async with _guard:
        current = await asyncio.to_thread(history, name, user_id)
        existing = next((x for x in current if x["id"] == turn.thread), None)
        if len(existing["messages"] if existing else []) != turn.revision:
            raise HTTPException(409, "会话已更新，请重新打开")
        active["messages"].extend([question, {"role": "assistant", "text": answer}])
        active["updated"] = time.time()
        path = await asyncio.to_thread(history_file, name, user_id)
        await asyncio.to_thread(path.parent.mkdir, parents=True, exist_ok=True)
        await asyncio.to_thread(shorts.store, path, [active, *[x for x in current if x["id"] != turn.thread]])
    return active
