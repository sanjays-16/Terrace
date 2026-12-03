from datetime import timedelta
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.routers import auth as auth_router
from app.services import google_oauth

PHONE = "+4915112345678"  # valid German mobile format


@pytest.fixture
def client(tmp_path):
    settings = Settings(_env_file=None, database_url=f"sqlite+aiosqlite:///{tmp_path}/s.db", ingestion_enabled=False,
                        google_client_id="cid.apps.googleusercontent.com", google_client_secret="secret")
    with TestClient(create_app(settings), follow_redirects=False) as c:
        yield c


def start(client, phone=PHONE):
    r = client.post("/api/auth/phone/start", json={"phone": phone})
    assert r.status_code == 200, r.text
    return r.json()


def test_providers(client):
    assert client.get("/api/auth/providers").json() == {"google": True, "phone": True, "phone_dev_mode": True, "email": True}


def test_phone_signup_then_login(client, monkeypatch):
    sent = start(client, "+49 151 12345678")  # spaces are fine
    assert sent["phone"] == PHONE and len(sent["dev_code"]) == 6

    v = client.post("/api/auth/phone/verify", json={"phone": PHONE, "code": sent["dev_code"]}).json()
    assert v["status"] == "needs_username" and v["signup_token"]
    assert client.get("/api/auth/me").status_code == 401  # not logged in until a username is chosen

    # The sign-up token is not a session token.
    client.cookies.set("terrace_session", v["signup_token"])
    assert client.get("/api/auth/me").status_code == 401
    client.cookies.clear()

    u = client.post("/api/auth/phone/complete", json={"signup_token": v["signup_token"], "username": "ultra_99"})
    assert u.status_code == 201
    assert u.json()["phone"] == "+49 •••• 5678"  # masked
    assert client.get("/api/auth/me").json()["username"] == "ultra_99"

    # Code is single-use.
    assert client.post("/api/auth/phone/verify", json={"phone": PHONE, "code": sent["dev_code"]}).status_code == 400

    # Log out and back in with the phone: no username step this time.
    client.post("/api/auth/logout")
    monkeypatch.setattr(auth_router, "RESEND_AFTER", timedelta(0))  # skip the 30 s resend wait
    sent2 = start(client)
    v2 = client.post("/api/auth/phone/verify", json={"phone": PHONE, "code": sent2["dev_code"]}).json()
    assert v2["status"] == "logged_in" and v2["user"]["username"] == "ultra_99"


def test_phone_limits_and_errors(client, monkeypatch):
    assert client.post("/api/auth/phone/start", json={"phone": "12345"}).status_code == 422
    assert client.post("/api/auth/phone/start", json={"phone": "+49 000"}).status_code == 422

    sent = start(client)
    assert client.post("/api/auth/phone/start", json={"phone": PHONE}).status_code == 429  # resend too soon

    wrong = "000000" if sent["dev_code"] != "000000" else "111111"
    for left in range(4, -1, -1):
        r = client.post("/api/auth/phone/verify", json={"phone": PHONE, "code": wrong})
        assert r.status_code == 400 and r.json()["detail"]["attempts_left"] == left
    # Locked: even the right code no longer works.
    assert client.post("/api/auth/phone/verify", json={"phone": PHONE, "code": sent["dev_code"]}).status_code == 429

    # Username taken during phone sign-up.
    client.post("/api/auth/register", json={"username": "taken", "email": "t@ex.com", "password": "supersecret1"})
    client.post("/api/auth/logout")
    monkeypatch.setattr(auth_router, "RESEND_AFTER", timedelta(0))
    other = "+447911123456"
    s2 = start(client, other)
    v = client.post("/api/auth/phone/verify", json={"phone": other, "code": s2["dev_code"]}).json()
    r = client.post("/api/auth/phone/complete", json={"signup_token": v["signup_token"], "username": "TAKEN"})
    assert r.status_code == 409
    assert client.post("/api/auth/phone/complete", json={"signup_token": "forged", "username": "newname"}).status_code == 400


def _fake_profile(sub="g-123", email="sanjay@gmail.com", verified=True, name="Sanjay S"):
    async def fake(*args, **kwargs):
        return google_oauth.GoogleProfile(sub=sub, email=email, email_verified=verified, name=name)
    return fake


def test_google_new_user_and_link_existing(client, monkeypatch):
    r = client.get("/api/auth/google/start", params={"next": "/tactics", "locale": "de"})
    assert r.status_code == 302
    q = parse_qs(urlparse(r.headers["location"]).query)
    assert q["client_id"] == ["cid.apps.googleusercontent.com"] and q["code_challenge_method"] == ["S256"]
    state = q["state"][0]

    # Wrong state is rejected.
    bad = client.get("/api/auth/google/callback", params={"code": "c", "state": "nope"})
    assert bad.headers["location"] == "http://localhost:3000/de/login?error=google"

    monkeypatch.setattr(google_oauth, "fetch_profile", _fake_profile())
    state = parse_qs(urlparse(client.get("/api/auth/google/start", params={"next": "/tactics", "locale": "de"})
                              .headers["location"]).query)["state"][0]
    ok = client.get("/api/auth/google/callback", params={"code": "c", "state": state})
    assert ok.headers["location"] == "http://localhost:3000/de/tactics"
    me = client.get("/api/auth/me").json()
    assert me["username"] == "SanjayS" and me["email"] == "sanjay@gmail.com"

    # An existing email/password account with the same verified email gets linked, not duplicated.
    client.post("/api/auth/logout")
    client.post("/api/auth/register", json={"username": "lena", "email": "lena@gmail.com", "password": "supersecret1"})
    client.post("/api/auth/logout")
    monkeypatch.setattr(google_oauth, "fetch_profile", _fake_profile(sub="g-456", email="lena@gmail.com", name="Lena"))
    state = parse_qs(urlparse(client.get("/api/auth/google/start").headers["location"]).query)["state"][0]
    client.get("/api/auth/google/callback", params={"code": "c", "state": state})
    assert client.get("/api/auth/me").json()["username"] == "lena"

    # Google-only accounts can't be logged into with an empty password.
    client.post("/api/auth/logout")
    assert client.post("/api/auth/login", json={"login": "SanjayS", "password": "anything"}).status_code == 401


def test_google_not_configured(tmp_path):
    settings = Settings(_env_file=None, database_url=f"sqlite+aiosqlite:///{tmp_path}/n.db", ingestion_enabled=False)
    with TestClient(create_app(settings), follow_redirects=False) as c:
        assert c.get("/api/auth/providers").json()["google"] is False
        assert c.get("/api/auth/google/start").status_code == 503