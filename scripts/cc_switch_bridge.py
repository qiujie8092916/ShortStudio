"""Opt-in local reader for CC Switch. No remote listener, writes or command execution."""

import argparse
import hashlib
import hmac
import json
import re
import secrets
import sqlite3
import time
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import cast
from urllib.parse import urlsplit

SECRET = re.compile(
    r"token|passw|secret|api[_-]?key|bearer|authorization|private[_-]?key|sk-[\w-]{8}|://[^/]+@|[A-Za-z0-9_-]{42,}",
    re.I,
)
SAFE_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")


def fingerprint(*fields):
    return hashlib.sha256(json.dumps(fields, ensure_ascii=False).encode()).hexdigest()


def service(raw, label):
    cfg = json.loads(raw)
    if not isinstance(cfg, dict):
        raise ValueError()
    mode = str(cfg.get("type") or cfg.get("transport") or "").lower()
    if mode == "sse":
        return {"reason": "暂不支持 SSE，请使用服务方提供的 Streamable HTTP 地址"}
    url = cfg.get("url") or cfg.get("httpUrl") or cfg.get("serverUrl")
    if mode not in ("", "stdio", "http", "streamable-http", "streamable_http"):
        return {"reason": "不支持的传输类型"}
    name = re.sub(r"[^A-Za-z0-9._-]+", "-", label).strip("-._")[:64]
    if not name or name.lower() == "arcreel":
        name = "cc-" + fingerprint(label)[:10]
    fields = set()
    for field in ("env", "headers", "http_headers", "env_http_headers"):
        for key in cfg.get(field) or {}:
            if isinstance(key, str) and re.fullmatch(r"[\w.-]{1,100}", key):
                fields.add(key)
    if cfg.get("bearer_token_env_var") or cfg.get("oauth"):
        fields.add("Authorization")
    common = {"name": name, "missing": sorted(fields)}
    if mode == "stdio" or (not mode and cfg.get("command")):
        cmd, args = cfg.get("command"), cfg.get("args", [])
        if not isinstance(cmd, str) or not cmd.strip() or not isinstance(args, list):
            raise ValueError()
        if not all(isinstance(a, str) for a in args):
            raise ValueError()
        if any(SECRET.search(a) or "?" in a or "\n" in a or "\0" in a for a in [cmd, *args]):
            return {"reason": "启动参数可能包含凭据，请在工作台手动配置"}
        return {**common, "transport": "stdio", "command": cmd, "args": args}
    if not isinstance(url, str):
        raise ValueError()
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise ValueError()
    if parts.query or parts.fragment or parts.username is not None or SECRET.search(url):
        return {"reason": "地址含认证信息或查询参数，请在工作台手动配置"}
    return {**common, "transport": "http", "url": url}


def read_items(database: Path, kind: str, selected: list[str] | None):
    if kind not in ("mcp", "prompts") or not database.is_file():
        raise ValueError()
    result = []
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True, timeout=3)) as db:
        db.execute("PRAGMA query_only=ON")
        db.execute("PRAGMA trusted_schema=OFF")
        if kind == "prompts":
            rows = db.execute("SELECT id, app_type, name FROM prompts ORDER BY app_type, name")
            for identity, app, label in rows:
                key = fingerprint(app, identity)
                entry = {"key": key, "app": app, "name": label}
                if selected is not None:
                    if key not in selected:
                        continue
                    (text,) = db.execute(
                        "SELECT content FROM prompts WHERE app_type=? AND id=?", (app, identity)
                    ).fetchone()
                    if not isinstance(text, str) or not text.strip() or len(text) > 128000:
                        entry["reason"] = "提示词为空或长度超过 128000 字符"
                    else:
                        entry["content"] = text
                result.append(entry)
        else:
            for identity, label, raw in db.execute("SELECT id, name, server_config FROM mcp_servers ORDER BY name"):
                key = fingerprint(identity)
                if selected is not None and key not in selected:
                    continue
                try:
                    values = service(
                        raw, identity if isinstance(identity, str) and SAFE_NAME.fullmatch(identity) else label
                    )
                except ValueError, TypeError, AttributeError:
                    values = {"reason": "无法解析这条配置"}
                if selected is None:
                    values = {k: v for k, v in values.items() if k in ("name", "transport", "reason")}
                result.append({"key": key, "label": label, "name": label, **values})
    return result


def valid_ticket(secret, ticket, origin, body, now):
    timestamp, _, mac = ticket.partition(".")
    if not re.fullmatch(r"\d{10}", timestamp) or not 0 <= now - int(timestamp) <= 45:
        return False
    data = f"{timestamp}\n{origin}\n".encode() + body
    return hmac.compare_digest(mac, hmac.new(secret, data, "sha256").hexdigest())


def valid_origin(value):
    return bool(re.fullmatch(r"http://127\.0\.0\.1:\d{1,5}|https://[a-z0-9][a-z0-9.-]*(?::\d{1,5})?", value))


class ReaderServer(ThreadingHTTPServer):
    origin: str
    secret: bytes
    database: Path


class Reader(BaseHTTPRequestHandler):
    @property
    def endpoint(self) -> ReaderServer:
        return cast(ReaderServer, self.server)

    def log_message(self, format: str, *args: object) -> None:
        pass

    def local_host(self):
        return self.headers.get("Host") == f"127.0.0.1:{self.endpoint.server_port}"

    def allowed(self):
        if not self.local_host():
            return False
        if self.endpoint.origin.startswith("https://"):
            return (
                self.path == "/approve"
                and self.headers.get("Origin") == f"http://127.0.0.1:{self.endpoint.server_port}"
            )
        return self.path == "/read" and self.headers.get("Origin") == self.endpoint.origin

    def reply(self, status, result):
        data = json.dumps(result, ensure_ascii=False).encode()
        self.send_response(status)
        if self.allowed() and self.path == "/read":
            self.send_header("Access-Control-Allow-Origin", self.endpoint.origin)
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Studio-Ticket")
            self.send_header("Access-Control-Allow-Methods", "POST")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/authorize" and self.local_host() and self.endpoint.origin.startswith("https://"):
            nonce = secrets.token_urlsafe()
            source = Path(__file__).with_name("cc_switch_approval.html").read_text(encoding="utf8")
            page = source.replace("__SITE__", json.dumps(self.endpoint.origin)).replace("__NONCE__", nonce).encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Frame-Options", "DENY")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header(
                "Content-Security-Policy",
                f"default-src 'none'; frame-ancestors 'none'; connect-src 'self'; style-src 'unsafe-inline'; script-src 'nonce-{nonce}'",
            )
            self.send_header("Content-Length", str(len(page)))
            self.end_headers()
            self.wfile.write(page)
            return
        self.reply(200 if self.path == "/health" else 404, {"service": "studio-cc-reader"})

    def do_OPTIONS(self):
        self.reply(200 if self.allowed() else 403, {})

    def do_POST(self):
        if not self.allowed():
            self.reply(403, {})
            return
        try:
            length = int(self.headers.get("Content-Length", 0))
            if not 0 < length < 16384:
                raise ValueError()
            body = self.rfile.read(length)
            if not valid_ticket(
                self.endpoint.secret, self.headers.get("X-Studio-Ticket", ""), self.endpoint.origin, body, time.time()
            ):
                self.reply(403, {})
                return
            req = json.loads(body)
            self.reply(200, read_items(self.endpoint.database, req["kind"], req.get("selected")))
        except KeyError, TypeError, ValueError, OSError, sqlite3.Error:
            self.reply(422, {})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--origin", required=True)
    parser.add_argument("--key-file", type=Path, required=True)
    parser.add_argument("--database", type=Path, default=Path.home() / ".cc-switch" / "cc-switch.db")
    parser.add_argument("--port", type=int, default=18769)
    args = parser.parse_args()
    if not valid_origin(args.origin):
        parser.error("Use an exact HTTPS site or local studio origin")
    key = args.key_file.read_bytes()
    if len(key) != 32:
        parser.error("Expected a 32-byte private key")
    with ReaderServer(("127.0.0.1", args.port), Reader) as server:
        server.origin, server.secret, server.database = args.origin, key, args.database
        server.serve_forever()


if __name__ == "__main__":
    main()
