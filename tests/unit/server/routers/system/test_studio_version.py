"""ShortStudio release discovery is opt-in and scoped to one GitHub repository."""

from unittest.mock import AsyncMock, Mock

import pytest

from server.routers.system import system_config as versions


@pytest.mark.parametrize("repo", ["", " ", "../upstream", "https://example.com/other", "owner/repo?token=x"])
async def test_no_network_without_valid_repository(monkeypatch, repo):
    monkeypatch.setenv("SHORTSTUDIO_RELEASE_REPO", repo)
    http_client = Mock()
    monkeypatch.setattr(versions, "get_http_client", http_client)
    result = await versions.get_system_version(Mock(return_value="invalid"), lambda: "1.2.0")
    http_client.assert_not_called()
    assert result["current"] == {"version": "1.2.0"}
    assert result["checked_at"] is result["latest"] is result["releases_url"] is None
    assert not result["has_update"]
    assert result["update_check_error"] == ("invalid" if repo.strip() else None)


async def test_configured_repository_is_the_only_source_and_cache_is_scoped(monkeypatch):
    response = Mock(status_code=200)
    response.json.return_value = {"tag_name": "v2.0.0", "name": "Summer edition"}
    client = Mock(get=AsyncMock(return_value=response))
    monkeypatch.setattr(versions, "get_http_client", lambda: client)
    for owner in ("first", "second"):
        monkeypatch.setenv("SHORTSTUDIO_RELEASE_REPO", f"{owner}/studio")
        for _ in range(2):
            result = await versions.get_system_version(Mock(), lambda: "1.0.0")
            assert result["has_update"]
            assert result["latest"]["version"] == "2.0.0"
            assert result["releases_url"] == f"https://github.com/{owner}/studio/releases"
            assert result["checked_at"]
            assert result["update_check_error"] is None
    assert [call.args[0] for call in client.get.await_args_list] == [
        "https://api.github.com/repos/first/studio/releases/latest",
        "https://api.github.com/repos/second/studio/releases/latest",
    ]
