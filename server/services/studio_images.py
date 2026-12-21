"""Opt-in Codex OAuth image adapter. No shell, project mounts or external MCP servers."""

import asyncio
import json
import os
import shutil
import tempfile
from pathlib import Path

from fastapi import HTTPException

from server.agent_runtime.process_env import build_agent_cli_env

_lock = asyncio.Lock()


def _image_env():
    env = build_agent_cli_env()
    env.pop("CODEX_HOME", None)
    return env


async def available():
    if os.getenv("SHORT_CODEX_IMAGES") != "1" or not shutil.which("codex"):
        return False
    for args, marker in [(("login", "status"), "logged in using chatgpt"), (("features", "list"), "image_generation")]:
        proc = await asyncio.create_subprocess_exec(
            "codex", *args, env=_image_env(), stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT
        )
        try:
            data, _ = await asyncio.wait_for(proc.communicate(), 6)
        except TimeoutError:
            proc.kill()
            await proc.wait()
            return False
        lines = data.decode(errors="replace").lower().splitlines()
        if proc.returncode or not any(
            line.startswith(marker)
            and (marker != "image_generation" or (line.split()[0] == marker and line.endswith("true")))
            for line in lines
        ):
            return False
    return True


async def generate(prompt: str):
    if not await available():
        raise HTTPException(503, "请先连接支持图片生成的 Codex OAuth")
    if _lock.locked():
        raise HTTPException(409, "图片服务忙，请稍后重试")
    async with _lock:
        with tempfile.TemporaryDirectory() as cwd:
            args = ["codex", "-c", "mcp_servers={}"]
            for feature in (
                "shell_tool",
                "unified_exec",
                "apps",
                "hooks",
                "plugins",
                "browser_use",
                "computer_use",
                "multi_agent",
                "view_image",
            ):
                args.extend(["--disable", feature])
            args.extend(["-c", 'web_search="disabled"', "app-server", "--stdio"])
            proc = await asyncio.create_subprocess_exec(
                *args,
                cwd=cwd,
                env=_image_env(),
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.DEVNULL,
                limit=48 * 1024 * 1024,
            )
            try:
                async with asyncio.timeout(300):
                    return await _run(proc, cwd, prompt)
            except (TimeoutError, ValueError, OSError, KeyError) as exc:
                raise HTTPException(502, "未收到 Codex 图片，请检查订阅权限、额度和连接") from exc
            finally:
                if proc.returncode is None:
                    proc.kill()
                await proc.wait()


async def _run(proc, cwd, prompt):
    async def send(method, params, index=None):
        frame = {"method": method, "params": params}
        if index is not None:
            frame["id"] = index
        proc.stdin.write((json.dumps(frame) + "\n").encode())
        await proc.stdin.drain()

    await send(
        "initialize",
        {"clientInfo": {"name": "shortstudio", "version": "1"}, "capabilities": {"experimentalApi": True}},
        1,
    )
    thread = None
    while raw := await proc.stdout.readline():
        frame = json.loads(raw)
        if frame.get("error") or (frame.get("method") and "id" in frame):
            raise ValueError("unsupported tool request")
        if frame.get("id") == 1:
            await send("initialized", {})
            await send(
                "thread/start",
                {
                    "ephemeral": True,
                    "cwd": cwd,
                    "approvalPolicy": "never",
                    "sandbox": "read-only",
                    "developerInstructions": "Use the image generation tool once for the supplied prompt. Do not use other tools.",
                },
                2,
            )
        elif frame.get("id") == 2:
            thread = frame["result"]["thread"]["id"]
            await send("turn/start", {"threadId": thread, "input": [{"type": "text", "text": prompt}]}, 3)
        elif frame.get("method") == "item/completed" and thread:
            params = frame["params"]
            item = params["item"]
            if params.get("threadId") != thread or item.get("type") != "imageGeneration" or not item.get("savedPath"):
                continue
            path = await asyncio.to_thread(Path(item["savedPath"]).resolve)
            base = await asyncio.to_thread((Path.home() / ".codex" / "generated_images").resolve)
            if (
                path.is_relative_to(base)
                and path.suffix.lower() in {".png", ".webp", ".jpg", ".jpeg"}
                and (await asyncio.to_thread(path.stat)).st_size <= 32 * 1024 * 1024
            ):
                return path.suffix, await asyncio.to_thread(path.read_bytes)
            raise ValueError("invalid output")
        elif frame.get("method") == "turn/completed":
            break
    raise ValueError("no image")
