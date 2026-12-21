"""First-run settings, opt-in networking and shareable support reports."""

import io
import zipfile
from pathlib import Path

import pytest

from scripts.start_studio import create_settings
from server.routers.system import system
from server.services import shorts


def test_private_install_is_repeatable(tmp_path: Path, monkeypatch):
    monkeypatch.setattr("scripts.start_studio.ROOT", tmp_path / "source")
    root = tmp_path / "outside"
    settings = create_settings(root)
    original = settings.read_bytes()
    assert (root / "data").is_dir()
    assert b"AUTH_PASSWORD=" in original
    assert create_settings(root).read_bytes() == original
    with pytest.raises(ValueError, match="outside"):
        create_settings(tmp_path / "source" / "private")


def test_existing_data_without_settings_needs_explicit_restore(tmp_path: Path, monkeypatch):
    monkeypatch.setattr("scripts.start_studio.ROOT", tmp_path / "src")
    (tmp_path / "data").mkdir()
    (tmp_path / "data" / "existing").touch()
    with pytest.raises(ValueError, match="Restore"):
        create_settings(tmp_path)
    assert not (tmp_path / "private.env").exists()


def test_catalog_checks_require_opt_in(monkeypatch):
    from server import app

    monkeypatch.delenv("SHORTSTUDIO_CATALOG_SYNC", raising=False)
    marker = object()
    monkeypatch.setattr(app, "start_official_sync", lambda *args, **kw: marker)
    assert app.start_catalog_sync(None) is None
    monkeypatch.setenv("SHORTSTUDIO_CATALOG_SYNC", "1")
    assert app.start_catalog_sync(None) is marker


def test_public_report_matches_preview(monkeypatch):
    monkeypatch.setenv("SHORT_TEXT_KEY", "private-marker")
    monkeypatch.setenv("AUTH_PASSWORD", "private-marker")
    result = io.BytesIO()
    system._write_diagnostics_zip(result)
    with zipfile.ZipFile(result) as archive:
        assert archive.namelist() == ["diagnostics.txt"]
        content = archive.read("diagnostics.txt").decode()
    assert "private-marker" not in content
    assert content == system.preview_diagnostics()["summary"]


@pytest.mark.parametrize(
    "url", ["http://127.0.0.1:0", "http://localhost:70000", "http://user@localhost", "http://localhost?key=abc"]
)
def test_invalid_engine_urls_are_excluded(url):
    with pytest.raises(ValueError, match=r"Port out of range|仅接受"):
        shorts.endpoint({"url": url})


def test_provider_compatibility_is_independent_of_product_version():
    from lib.app_version import provider_protocol_version
    from lib.catalog.query import meets_min_app_version
    from server.routers.system.system_config import get_provider_version_reader

    current = get_provider_version_reader()()
    assert current == provider_protocol_version()
    assert meets_min_app_version("0.40.0", current)
    assert not meets_min_app_version("999.0.0", current)
