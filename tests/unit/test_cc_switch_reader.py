import json
import sqlite3
import time
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from scripts.cc_switch_bridge import read_items, valid_ticket
from server.routers.generation.shorts import ReaderRequest, local_reader_ticket
from server.services.studio_prompts import Snippet, add_snippet, list_snippets, remove_snippet


def test_selective_read_does_not_export_credentials_or_start_services(tmp_path):
    path = tmp_path / "data.db"
    with sqlite3.connect(path) as db:
        db.execute("CREATE TABLE prompts(id, app_type, name, content)")
        db.execute("INSERT INTO prompts VALUES('a','demo','Morning','private draft')")
        db.execute("CREATE TABLE mcp_servers(id, name, server_config)")
        for name, cfg in [
            ("local", {"command": "example", "args": ["--read"], "env": {"MY_TOKEN": "private key"}}),
            ("cloud", {"url": "https://example.invalid/mcp", "headers": {"Authorization": "private key"}}),
            ("skip", {"type": "sse", "url": "https://example.invalid/sse"}),
            ("query", {"url": "https://example.invalid/mcp?value=private"}),
            ("arg", {"command": "tool", "args": ["--api-key", "private"]}),
        ]:
            db.execute("INSERT INTO mcp_servers VALUES(?,?,?)", (name, name, json.dumps(cfg)))
    items = read_items(path, "mcp", None)
    assert "private" not in str(items)
    assert all(not set(row).intersection({"url", "args", "command", "missing"}) for row in items)
    preview = read_items(path, "mcp", [item["key"] for item in items])
    assert "private" not in str(preview)
    by_name = {x["name"]: x for x in preview}
    assert by_name["local"]["missing"] == ["MY_TOKEN"]
    assert by_name["cloud"]["missing"] == ["Authorization"]
    assert all("reason" in by_name[k] for k in ("skip", "query", "arg"))
    prompts = read_items(path, "prompts", None)
    assert "content" not in prompts[0]
    assert read_items(path, "prompts", []) == []
    assert read_items(path, "prompts", [prompts[0]["key"]])[0]["content"] == "private draft"


def test_cc_authorization_is_scoped_and_expires(tmp_path, monkeypatch):
    origin = "http://127.0.0.1:8000"
    key = tmp_path / "secret"
    key.write_bytes(bytes(range(32)))
    monkeypatch.setenv("SHORT_CC_KEY_FILE", str(key))
    monkeypatch.setenv("SHORT_CC_ORIGIN", origin)
    monkeypatch.setenv("AUTH_ENABLED", "true")
    user = SimpleNamespace(role="admin")
    req = SimpleNamespace(headers={"origin": origin})
    selection = ReaderRequest(kind="prompts")
    auth = local_reader_ticket(req, selection, user)
    now = time.time()
    args = (key.read_bytes(), auth["ticket"], origin)
    assert valid_ticket(*args, auth["body"].encode(), now)
    assert not valid_ticket(*args, b"{}", now)
    assert not valid_ticket(*args, auth["body"].encode(), now + 50)
    req.headers["origin"] = "https://example.invalid"
    with pytest.raises(HTTPException):
        local_reader_ticket(req, selection, user)


def test_personal_copies_do_not_overwrite(tmp_path):
    item = Snippet(app="Demo", name="Example", content="First")
    saved = add_snippet(tmp_path, item)
    with pytest.raises(HTTPException) as conflict:
        add_snippet(tmp_path, Snippet(app="demo", name="example", content="Second"))
    assert conflict.value.status_code == 409
    assert list_snippets(tmp_path)[0]["content"] == "First"
    remove_snippet(tmp_path, saved["id"])
    assert not list_snippets(tmp_path)


def test_sites_need_local_consent():
    from scripts.cc_switch_bridge import Reader, valid_origin

    site = "https://studio.example.org"
    assert valid_origin(site)
    assert not any(
        valid_origin(x) for x in ("http://studio.example.org", "https://*", site + "/app", site + "@other.org")
    )
    reader = object.__new__(Reader)
    reader.server = SimpleNamespace(origin=site, server_port=18769)
    reader.headers = {"Host": "127.0.0.1:18769", "Origin": site}
    reader.path = "/read"
    assert not reader.allowed()
    reader.path = "/approve"
    assert not reader.allowed()
    reader.headers["Origin"] = "http://127.0.0.1:18769"
    assert reader.allowed()
    reader.headers["Host"] = "other.example.org"
    assert not reader.allowed()
