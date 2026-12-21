import pytest

from server.agent_runtime.drivers.codex import CodexDriver, _CodexOAuthLoginProcess


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "target", ["http://localhost:1455/success?test=1", "https://example.invalid/success", "/auth/callback"]
)
async def test_codex_callback_once(target, http_mock):
    driver = CodexDriver()
    driver._oauth_logins["login"] = _CodexOAuthLoginProcess(
        login_id="login",
        codex_login_id=None,
        mode="remote_callback",
        cli_path="codex",
        state_dir=None,
        expected_callback_port=1455,
        expected_callback_path="/auth/callback",
        expected_oauth_state="fixture",
    )
    url = "http://127.0.0.1:1455/auth/callback?state=fixture&code=dummy"
    callback = http_mock.get(url).respond(302, headers={"location": target})
    finish = None
    allowed = target.startswith("http://localhost:")
    if allowed:
        finish = http_mock.get("http://127.0.0.1:1455/success?test=1").respond(200)
    for _ in range(2):
        await driver.complete_oauth_callback("login", callback_url=url)
    assert callback.call_count == 1
    if finish is not None:
        assert finish.call_count == 1
