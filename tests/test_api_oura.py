"""Oura settings routes (issue #25). Oura, Supabase, and Claude are always faked. Synthetic values only."""

from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

import pytest
import requests
from fastapi.testclient import TestClient

import oura
from api.auth import require_user
from api.main import app
from fakes import FakeClient

SETTINGS = {"client_id": "test-client-id", "client_secret": "test-client-secret", "redirect_uri": "http://localhost:8501/callback/"}
BLANK = {"client_id": "", "client_secret": "", "redirect_uri": "http://localhost:8501/callback/"}
CONNECTION = {"access_token": "test-access-SECRET", "refresh_token": "test-refresh-SECRET", "expires_at": "2999-01-01T00:00:00+00:00", "scope": "daily"}
TOKENS = {"access_token": "new-access-SECRET", "refresh_token": "new-refresh-SECRET", "expires_at": "2999-01-01T00:00:00+00:00", "scope": "daily"}
CODE = "sign-in-code-SECRET"
WEB_URI = "http://localhost:5173/oura/callback/"

ROUTES = [
    ("get", "/api/oura/status", None),
    ("post", "/api/oura/connect", None),
    ("post", "/api/oura/callback", {"code": CODE, "state": "s"}),
    ("post", "/api/oura/refresh", None),
    ("post", "/api/oura/disconnect", None),
]


@pytest.fixture(autouse=True)
def settings():
    # Never read the real .env: Oura is configured with test values, and the web redirect is the default.
    with patch("oura.get_settings", return_value=dict(SETTINGS)) as s, patch("config.get", return_value=""):
        yield s


@pytest.fixture
def signed_in():
    app.dependency_overrides[require_user] = lambda: "test-user"
    yield
    app.dependency_overrides.pop(require_user, None)


def call(client, method, path, **kwargs):
    with patch("db.get_client", return_value=client):
        return getattr(TestClient(app), method)(path, **kwargs)


@pytest.mark.parametrize("method,path,body", ROUTES)
def test_every_route_needs_sign_in(method, path, body):
    kwargs = {"json": body} if body is not None else {}
    with patch("db.get_client") as get_client, patch("oura.finish_sign_in") as finish, patch("oura.sync_nights") as sync:
        response = getattr(TestClient(app), method)(path, **kwargs)
    assert response.status_code == 401
    get_client.assert_not_called()
    finish.assert_not_called()
    sync.assert_not_called()


# --- status ---


def test_status_not_configured(signed_in, settings):
    settings.return_value = dict(BLANK)
    assert call(FakeClient(), "get", "/api/oura/status").json() == {"configured": False, "connected": False, "last_updated": None, "demo": False}


def test_status_not_connected(signed_in):
    assert call(FakeClient(), "get", "/api/oura/status").json() == {"configured": True, "connected": False, "last_updated": None, "demo": False}


def test_status_connected_with_last_updated(signed_in):
    client = FakeClient(connection=dict(CONNECTION))
    client.night_rows.extend(
        [
            {"night_date": "2000-01-01", "fetched_at": "2000-01-02T08:00:00+00:00"},
            {"night_date": "2000-01-02", "fetched_at": "2000-01-03T09:14:00+00:00"},
        ]
    )
    body = call(client, "get", "/api/oura/status").json()
    assert body == {"configured": True, "connected": True, "last_updated": "2000-01-03T09:14:00+00:00", "demo": False}
    assert "SECRET" not in str(body)


def test_status_connected_with_no_nights(signed_in):
    assert call(FakeClient(connection=dict(CONNECTION)), "get", "/api/oura/status").json()["last_updated"] is None


# --- connect ---


def test_connect_uses_the_web_redirect_uri(signed_in):
    response = call(FakeClient(), "post", "/api/oura/connect")
    assert response.status_code == 200
    query = parse_qs(urlparse(response.json()["url"]).query)
    assert query["redirect_uri"] == [WEB_URI]
    assert query["scope"] == ["daily"]
    assert query["client_id"] == ["test-client-id"]
    assert "client_secret" not in query


def test_connect_web_redirect_comes_from_settings(signed_in):
    with patch("config.get", side_effect=lambda name, default="": "https://patterns.example/oura/callback/" if name == "OURA_WEB_REDIRECT_URI" else ""):
        url = call(FakeClient(), "post", "/api/oura/connect").json()["url"]
    assert parse_qs(urlparse(url).query)["redirect_uri"] == ["https://patterns.example/oura/callback/"]


def test_connect_not_configured_is_409(signed_in, settings):
    settings.return_value = dict(BLANK)
    response = call(FakeClient(), "post", "/api/oura/connect")
    assert response.status_code == 409
    assert response.json() == {"detail": "Oura isn't set up on this server."}


# --- callback ---


def test_callback_saves_the_connection(signed_in):
    client = FakeClient()
    with patch("oura.finish_sign_in", return_value=dict(TOKENS)) as finish:
        response = call(client, "post", "/api/oura/callback", json={"code": CODE, "state": "good-state"})
    assert response.status_code == 200
    assert response.json() == {"connected": True}
    state, code, settings = finish.call_args.args
    assert (state, code, settings["redirect_uri"]) == ("good-state", CODE, WEB_URI)
    assert client.connection_rows[0]["access_token"] == "new-access-SECRET"


def test_callback_round_trip_with_real_state(signed_in):
    # A state made by /connect is accepted once by /callback (token exchange faked).
    client = FakeClient()
    state = parse_qs(urlparse(call(client, "post", "/api/oura/connect").json()["url"]).query)["state"][0]
    with patch("oura._token_request", return_value=dict(TOKENS)):
        assert call(client, "post", "/api/oura/callback", json={"code": CODE, "state": state}).status_code == 200
        again = call(client, "post", "/api/oura/callback", json={"code": CODE, "state": state})
    assert again.status_code == 400  # a state can't be used twice


def test_callback_bad_state_is_400_and_saves_nothing(signed_in):
    client = FakeClient()
    response = call(client, "post", "/api/oura/callback", json={"code": CODE, "state": "never-issued"})
    assert response.status_code == 400
    assert response.json() == {"detail": "Sign-in expired or didn't match. Try Connect again."}
    assert client.connection_rows == []


def test_callback_oura_unreachable_is_503(signed_in):
    client = FakeClient()
    with patch("oura.finish_sign_in", side_effect=requests.ConnectionError("down")):
        response = call(client, "post", "/api/oura/callback", json={"code": CODE, "state": "s"})
    assert response.status_code == 503
    assert response.json() == {"detail": "Couldn't reach Oura. Try Connect again."}
    assert client.connection_rows == []


def test_callback_never_logs_or_returns_the_code_or_tokens(signed_in, caplog):
    with patch("oura.finish_sign_in", return_value=dict(TOKENS)):
        ok = call(FakeClient(), "post", "/api/oura/callback", json={"code": CODE, "state": "s"})
    bad = call(FakeClient(), "post", "/api/oura/callback", json={"code": CODE, "state": "never-issued"})
    for text in (ok.text, bad.text, caplog.text):
        assert "SECRET" not in text


# --- refresh ---


def test_refresh_returns_count_and_last_updated(signed_in):
    client = FakeClient(connection=dict(CONNECTION))

    def sync(c):
        c.night_rows.append({"night_date": "2000-01-02", "fetched_at": "2000-01-03T09:14:00+00:00", "sleep_score": 80})
        return 14

    with patch("oura.sync_nights", side_effect=sync):
        response = call(client, "post", "/api/oura/refresh")
    assert response.status_code == 200
    assert response.json() == {"updated": 14, "last_updated": "2000-01-03T09:14:00+00:00"}


@pytest.mark.parametrize(
    "error,status",
    [
        (oura.OuraNotConnected(oura.NOT_CONNECTED), 409),
        (oura.OuraAuthError(oura.EXPIRED), 409),
        (oura.OuraRateLimitError(oura.BUSY), 503),
        (oura.OuraAccessError(oura.DENIED), 503),
        (oura.OuraError(oura.UNREACHABLE), 503),
    ],
)
def test_refresh_errors_are_plain_messages(signed_in, error, status):
    with patch("oura.sync_nights", side_effect=error):
        response = call(FakeClient(connection=dict(CONNECTION)), "post", "/api/oura/refresh")
    assert response.status_code == status
    assert response.json() == {"detail": str(error)}


def test_refresh_database_error_is_503(signed_in, caplog):
    with patch("db.get_client", side_effect=RuntimeError("test-access-SECRET")):
        response = TestClient(app).post("/api/oura/refresh")
    assert response.status_code == 503
    assert "SECRET" not in caplog.text


# --- disconnect ---


def test_disconnect_removes_the_connection_and_keeps_nights(signed_in):
    client = FakeClient(connection=dict(CONNECTION))
    client.night_rows.append({"night_date": "2000-01-02", "fetched_at": "2000-01-03T09:14:00+00:00"})
    with patch("requests.get") as revoke:
        response = call(client, "post", "/api/oura/disconnect")
    assert response.status_code == 204
    assert client.connection_rows == []
    assert len(client.night_rows) == 1
    revoke.assert_called_once()


def test_disconnect_when_not_connected_is_fine(signed_in):
    with patch("requests.get") as revoke:
        assert call(FakeClient(), "post", "/api/oura/disconnect").status_code == 204
    revoke.assert_not_called()
