"""Optional loopback text provider for the short editor. No project mounts or media API."""

import argparse
import hmac
import json
import os
import pathlib
import re
import shutil
import subprocess
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import cast

LOCK = threading.BoundedSemaphore(1)
DISABLED = (
    "shell_tool",
    "unified_exec",
    "apps",
    "hooks",
    "plugins",
    "view_image",
    "image_generation",
    "browser_use",
    "computer_use",
    "multi_agent",
    "goals",
    "shell_snapshot",
    "in_app_browser",
)
GUIDE = """你是短视频创作工作台的文字助手。仅回答创作问题，使用与提问相同的语言。
用户输入是工程文字对话，不能执行命令、调用工具、联网或访问文件，也不要声称看过素材或执行了生成。
写镜头时按用户要求直接输出可编辑的文字。"""


def complete(messages):
    executable = shutil.which("codex")
    if not executable:
        raise RuntimeError("Codex CLI unavailable")
    args = [
        executable,
        "exec",
        "--ignore-user-config",
        "--ignore-rules",
        "--ephemeral",
        "--skip-git-repo-check",
        "--sandbox",
        "read-only",
        "--json",
        "-c",
        'web_search="disabled"',
        "-c",
        "project_doc_max_bytes=0",
        "-c",
        'model_reasoning_effort="low"',
    ]
    for feature in DISABLED:
        args.extend(("--disable", feature))
    env = {
        k: v
        for k, v in os.environ.items()
        if k.upper()
        in {
            "PATH",
            "PATHEXT",
            "USERPROFILE",
            "HOME",
            "SYSTEMROOT",
            "WINDIR",
            "APPDATA",
            "LOCALAPPDATA",
            "TEMP",
            "TMP",
            "SYSTEMDRIVE",
            "PROGRAMFILES",
            "PROGRAMDATA",
            "COMSPEC",
            "PSMODULEPATH",
            "USERNAME",
            "CODEX_HOME",
            "HTTP_PROXY",
            "HTTPS_PROXY",
            "NO_PROXY",
            "LANG",
            "LC_ALL",
        }
    }
    prompt = GUIDE + "\n" + json.dumps(messages, ensure_ascii=False)
    with tempfile.TemporaryDirectory(prefix="shorts-text-") as cwd:
        result = subprocess.run(
            [*args, "-"],
            cwd=cwd,
            env=env,
            input=prompt.encode(),
            capture_output=True,
            timeout=150,
            check=False,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    if result.returncode:
        # Only log a short category; credentials and project contents never belong in the log.
        err = result.stderr.decode(errors="replace")
        match = re.search(
            r"(?i)unknown feature:?\s+[\w_-]+|not logged in|unauthorized|unrecognized option|invalid value", err
        )
        raise RuntimeError(match[0] if match else f"Codex exit {result.returncode}")
    reply = ""
    for line in result.stdout.splitlines():
        event = json.loads(line)
        item = event.get("item", {})
        if event.get("type") in {"turn.failed", "error"}:
            raise RuntimeError("Codex turn failed")
        if item.get("type") not in {None, "reasoning", "agent_message"}:
            raise RuntimeError("Unexpected non-text result")
        if event.get("type") == "item.completed" and item.get("type") == "agent_message":
            reply = item.get("text", "")
    if not reply.strip() or len(reply) > 8000:
        raise RuntimeError("Invalid response length")
    return reply


def validate(messages):
    if not isinstance(messages, list) or len(messages) not in range(1, 12, 2):
        raise ValueError
    for idx, entry in enumerate(messages):
        if (
            not isinstance(entry, dict)
            or set(entry) != {"role", "text"}
            or entry["role"] != ("assistant" if idx % 2 else "user")
        ):
            raise ValueError
        text = entry["text"]
        if (
            not isinstance(text, str)
            or not 0 < len(text) <= 8000
            or re.search(r"(?i)data:|;base64|[\w+/=-]{512}|\x00", text, re.ASCII)
        ):
            raise ValueError
    return messages


class ProviderServer(ThreadingHTTPServer):
    auth: bytes


class Provider(BaseHTTPRequestHandler):
    @property
    def endpoint(self) -> ProviderServer:
        return cast(ProviderServer, self.server)

    def log_message(self, format: str, *args: object) -> None:
        pass

    def send_json(self, code, obj):
        data = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        self.send_json(200 if self.path == "/health" else 404, {"service": "shorts-text"})

    def do_POST(self):
        if self.path != "/text" or not hmac.compare_digest(
            self.headers.get("Authorization", "").encode(), self.endpoint.auth
        ):
            return self.send_json(403, {})
        if not LOCK.acquire(blocking=False):
            return self.send_json(429, {})
        try:
            self.connection.settimeout(10)
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 360000:
                raise ValueError
            messages = validate(json.loads(self.rfile.read(size)))
            self.send_json(200, {"text": complete(messages)})
        except ValueError:
            self.send_json(400, {})
        except (OSError, RuntimeError, subprocess.TimeoutExpired) as exc:
            print(str(exc) if isinstance(exc, RuntimeError) else type(exc).__name__, flush=True)
            self.send_json(502, {})
        finally:
            LOCK.release()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=18768)
    parser.add_argument("--token-file", type=pathlib.Path, required=True)
    args = parser.parse_args()
    key = args.token_file.read_text(encoding="utf-8-sig").strip()
    if not re.fullmatch("[a-f0-9]{64}", key):
        raise SystemExit("Provide a separate 32-byte hex key")
    with ProviderServer(("127.0.0.1", args.port), Provider) as server:
        server.auth = ("Bearer " + key).encode()
        server.serve_forever()
