"""Hardening tests: auth fail-closed, rate limit, Roku IP constraint."""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
os.environ.setdefault("ROKU_API_TOKEN", "x" * 40)

import app as app_module  # noqa: E402


def _client(monkeypatch, token="x" * 40):
    monkeypatch.setattr(app_module, "API_TOKEN", token)
    app_module._failed_auths.clear()
    app_module.app.config["TESTING"] = True
    return app_module.app.test_client()


def test_auth_fails_closed_when_token_unset(monkeypatch):
    client = _client(monkeypatch, token="")
    resp = client.get("/api/status", headers={"Authorization": "Bearer anything"})
    assert resp.status_code == 401


def test_wrong_token_401_and_rate_limit_429(monkeypatch):
    client = _client(monkeypatch)
    for _ in range(app_module.MAX_FAILED_AUTHS):
        resp = client.get("/api/status", headers={"Authorization": "Bearer wrong"})
        assert resp.status_code == 401
    resp = client.get("/api/status", headers={"Authorization": "Bearer wrong"})
    assert resp.status_code == 429
    # Even the correct token is refused while rate-limited.
    resp = client.get(
        "/api/status",
        headers={"Authorization": "Bearer " + "x" * 40},
    )
    assert resp.status_code == 429


def test_correct_token_accepted_and_clears_failures(monkeypatch):
    client = _client(monkeypatch)
    client.get("/api/status", headers={"Authorization": "Bearer wrong"})
    resp = client.get(
        "/api/status", headers={"Authorization": "Bearer " + "x" * 40}
    )
    assert resp.status_code == 200
    assert not app_module._failed_auths


def test_roku_ip_rfc1918_only():
    for good in ("192.168.1.100", "10.0.0.5", "172.16.0.9", "172.31.255.254"):
        assert app_module.is_valid_roku_ip(good), good
    for bad in (
        "8.8.8.8", "127.0.0.1", "169.254.1.1", "172.32.0.1",
        "192.168.1.999", "not-an-ip", "", None, 1234, "::1",
        "192.168.1.1:9999", "192.168.1.1/path",
    ):
        assert not app_module.is_valid_roku_ip(bad), bad


def test_config_rejects_public_ip(monkeypatch):
    client = _client(monkeypatch)
    resp = client.post(
        "/api/config",
        json={"roku_ip": "8.8.8.8"},
        headers={"Authorization": "Bearer " + "x" * 40},
    )
    assert resp.status_code == 400


def test_config_accepts_private_ip(monkeypatch, tmp_path):
    monkeypatch.setattr(
        app_module, "CONFIG_FILE", str(tmp_path / "config.json")
    )
    client = _client(monkeypatch)
    resp = client.post(
        "/api/config",
        json={"roku_ip": "192.168.1.100"},
        headers={"Authorization": "Bearer " + "x" * 40},
    )
    assert resp.status_code == 200
    assert app_module.roku_config.get_roku_url("query/device-info") == (
        "http://192.168.1.100:8060/query/device-info"
    )
