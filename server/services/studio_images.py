"""Opt-in Codex OAuth image adapter. No shell, project mounts or external MCP servers."""

import asyncio
import json
import shutil
import tempfile
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import HTTPException

from server.agent_runtime.drivers.codex import account_ref_from_codex_account, codex_env, oauth_codex_home

_lock = asyncio.Lock()


def _image_env(connection=None):
    env = codex_env(oauth_codex_home(connection.state_dir if connection else None))
    for key in ("OPENAI_API_KEY", "CODEX_API_KEY", "OPENAI_BASE_URL"):
        env.pop(key, None)
    return env


async def available(connection=None):
    cli = (connection and connection.cli_path) or "codex"
    if not connection or not await asyncio.to_thread(shutil.which, cli):
        return False
    for args, marker in [(("login", "status"), "logged in using chatgpt"), (("features", "list"), "image_generation")]:
        proc = await asyncio.create_subprocess_exec(
            cli, *args, env=_image_env(connection), stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT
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


async def generate(prompt: str, connection):
    if not await available(connection):
        raise HTTPException(503, "请先连接支持图片生成的 Codex OAuth")
    if _lock.locked():
        raise HTTPException(409, "图片服务忙，请稍后重试")
    async with _lock:
        return await run_codex(prompt, connection, image=True)


@asynccontextmanager
async def temporary_workspace():
    directory = await asyncio.to_thread(tempfile.TemporaryDirectory)
    try:
        yield directory.name
    finally:
        await asyncio.to_thread(directory.cleanup)


async def run_codex(prompt, connection, *, image, schema=None, usage=None, model=None, discover=False):
    async with temporary_workspace() as cwd:
        args = [(connection and connection.cli_path) or "codex", "-c", "mcp_servers={}"]
        if not image:
            args.extend(["--disable", "image_generation"])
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
            env=_image_env(connection),
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
            limit=48 * 1024 * 1024,
        )
        try:
            async with asyncio.timeout(25 if discover else 300):
                return await _run(
                    proc,
                    cwd,
                    prompt,
                    connection=connection,
                    image=image,
                    schema=schema,
                    usage=usage,
                    model=model,
                    discover=discover,
                )
        except (TimeoutError, ValueError, OSError, KeyError) as exc:
            raise HTTPException(502, "未收到 Codex 结果，请检查订阅权限、额度和连接") from exc
        finally:
            if proc.returncode is None:
                proc.kill()
            await proc.wait()


async def _run(proc, cwd, prompt, *, connection=None, image=True, schema=None, usage=None, model=None, discover=False):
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
    answer = ""
    models = {}
    cursors = set()
    while raw := await proc.stdout.readline():
        frame = json.loads(raw)
        if frame.get("error") or (frame.get("method") and "id" in frame):
            raise ValueError("unsupported tool request")
        if frame.get("id") == 1:
            await send("initialized", {})
            await send("account/read", {"refreshToken": False}, 4)
        elif frame.get("id") == 4:
            ref, _, _ = account_ref_from_codex_account(frame["result"].get("account"))
            if not ref or (connection and ref != connection.account_ref):
                raise HTTPException(409, "Codex 登录账号已变化，请在供应商设置重新连接")
            if discover:
                await send("model/list", {"limit": 100, "includeHidden": False}, 5)
                continue
            await send(
                "thread/start",
                {
                    "ephemeral": True,
                    **({"model": model} if model else {}),
                    "cwd": cwd,
                    "approvalPolicy": "never",
                    "sandbox": "read-only",
                    "developerInstructions": "Use the image generation tool once for the supplied prompt. Do not use other tools."
                    if image
                    else "Return JSON matching the requested schema. Never use tools."
                    if schema is not None
                    else "Reply to the last user message in this short video conversation. Use plain text only. Never use tools.",
                },
                2,
            )
        elif frame.get("id") == 5 and discover:
            result = frame["result"]
            for row in result["data"]:
                name = row.get("model")
                if (
                    not row.get("hidden")
                    and isinstance(name, str)
                    and name
                    and "/" not in name
                    and name not in ("auto", "image_generation")
                ):
                    models[name] = row.get("displayName") or name
            cursor = result.get("nextCursor")
            if not cursor:
                if not models:
                    raise ValueError("empty Codex inventory")
                return models
            if cursor in cursors or len(cursors) >= 30:
                raise ValueError("invalid model pagination")
            cursors.add(cursor)
            await send("model/list", {"cursor": cursor, "limit": 100, "includeHidden": False}, 5)
        elif frame.get("id") == 2:
            thread = frame["result"]["thread"]["id"]
            turn = {"threadId": thread, "input": [{"type": "text", "text": prompt}]}
            if schema is not None:
                turn["outputSchema"] = schema
            await send("turn/start", turn, 3)
        elif frame.get("method") == "thread/tokenUsage/updated" and thread and usage is not None:
            params = frame["params"]
            if params.get("threadId") == thread:
                total = params.get("tokenUsage", {}).get("total") or {}
                for key in ("inputTokens", "outputTokens", "cachedInputTokens"):
                    if isinstance(total.get(key), int) and total[key] >= 0:
                        usage[key] = total[key]
        elif frame.get("method") == "item/completed" and thread:
            params = frame["params"]
            item = params["item"]
            if params.get("threadId") != thread:
                continue
            if not image:
                if item.get("type") == "agentMessage":
                    answer = item.get("text", "")
                continue
            if item.get("type") != "imageGeneration" or not item.get("savedPath"):
                continue
            path = await asyncio.to_thread(Path(item["savedPath"]).resolve)
            home = oauth_codex_home(connection.state_dir if connection else None) or Path.home() / ".codex"
            base = await asyncio.to_thread((home / "generated_images").resolve)
            if (
                path.is_relative_to(base)
                and path.suffix.lower() in {".png", ".webp", ".jpg", ".jpeg"}
                and (await asyncio.to_thread(path.stat)).st_size <= 32 * 1024 * 1024
            ):
                return path.suffix, await asyncio.to_thread(path.read_bytes)
            raise ValueError("invalid output")
        elif frame.get("method") == "turn/completed" and thread and frame["params"].get("threadId") == thread:
            if (
                not image
                and frame["params"]["turn"]["status"] == "completed"
                and answer.strip()
                and len(answer) <= 8000
            ):
                return answer
            break
    raise ValueError("no image")
