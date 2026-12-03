import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.services import sentiment, win_prob
from app.services.translation import Translator


@pytest.fixture
def client(tmp_path):
    settings = Settings(_env_file=None, database_url=f"sqlite+aiosqlite:///{tmp_path}/test.db", ingestion_enabled=False,
                        data_provider="mock", translation_provider="none")
    with TestClient(create_app(settings)) as c:
        yield c


def test_health_and_live_matches(client):
    assert client.get("/api/health").json()["provider"] == "mock"
    live = client.get("/api/matches/live").json()
    assert len(live) >= 3
    m = live[0]
    assert {"home", "away", "home_score", "win_prob", "stats"} <= m.keys()
    assert abs(sum(m["win_prob"].values()) - 1) < 1e-3


def signup(client, name="sanjay", email=None, password="supersecret1"):
    r = client.post("/api/auth/register",
                    json={"username": name, "email": email or f"{name}@example.com", "password": password})
    assert r.status_code == 201, r.text
    return r.json()


def test_register_login_logout(client):
    assert client.get("/api/auth/me").status_code == 401
    user = signup(client)
    assert user["username"] == "sanjay" and "password" not in str(user)
    assert client.get("/api/auth/me").json()["username"] == "sanjay"  # cookie set on sign-up

    dup = client.post("/api/auth/register", json={"username": "SANJAY", "email": "x@example.com", "password": "supersecret1"})
    assert dup.status_code == 409 and dup.json()["detail"]["field"] == "username"
    dup = client.post("/api/auth/register", json={"username": "other", "email": "Sanjay@Example.com", "password": "supersecret1"})
    assert dup.status_code == 409 and dup.json()["detail"]["field"] == "email"
    assert client.post("/api/auth/register", json={"username": "a b", "email": "q@example.com", "password": "supersecret1"}).status_code == 422
    assert client.post("/api/auth/register", json={"username": "shortpw", "email": "s@example.com", "password": "short"}).status_code == 422

    assert client.post("/api/auth/logout").status_code == 204
    assert client.get("/api/auth/me").status_code == 401
    assert client.post("/api/auth/login", json={"login": "sanjay", "password": "wrongpass1"}).status_code == 401
    assert client.post("/api/auth/login", json={"login": "nobody", "password": "wrongpass1"}).status_code == 401
    assert client.post("/api/auth/login", json={"login": "SANJAY@example.com", "password": "supersecret1"}).status_code == 200
    assert client.get("/api/auth/me").status_code == 200


def test_tampered_cookie_is_rejected(client):
    signup(client)
    client.cookies.clear()  # replace the real session cookie, don't add a second one next to it
    client.cookies.set("terrace_session", "not.a.valid.token")
    assert client.get("/api/auth/me").status_code == 401


def test_one_vote_per_user_and_switching(client):
    debate = client.get("/api/debates").json()[0]
    assert debate["my_vote"] is None
    assert client.post(f"/api/debates/{debate['id']}/vote", json={"side": "a"}).status_code == 401

    signup(client)
    d1 = client.post(f"/api/debates/{debate['id']}/vote", json={"side": "a"}).json()
    assert (d1["votes_a"], d1["my_vote"]) == (debate["votes_a"] + 1, "a")
    d2 = client.post(f"/api/debates/{debate['id']}/vote", json={"side": "a"}).json()
    assert d2["votes_a"] == d1["votes_a"]  # same side again: no double count
    d3 = client.post(f"/api/debates/{debate['id']}/vote", json={"side": "b"}).json()
    assert (d3["votes_a"], d3["votes_b"], d3["my_vote"]) == (debate["votes_a"], debate["votes_b"] + 1, "b")
    listed = {d["id"]: d for d in client.get("/api/debates").json()}
    assert listed[debate["id"]]["my_vote"] == "b"
    assert client.post("/api/debates/99999/vote", json={"side": "a"}).status_code == 404


def test_debates_filter_by_league(client):
    rows = client.get("/api/debates", params={"league": "Bundesliga"}).json()
    assert rows and all(r["league"] == "Bundesliga" for r in rows)


def test_comment_statbot_and_websocket(client):
    match_id = client.get("/api/matches/live").json()[0]["id"]
    with client.websocket_connect(f"/ws/matches/{match_id}") as ws:
        first = ws.receive_json()
        assert first["type"] == "match_update" and first["match"]["id"] == match_id

        body = {"text": "What a goal!! @StatBot who is better?", "lang": "en"}
        assert client.post(f"/api/matches/{match_id}/comments", json=body).status_code == 401
        signup(client)
        r = client.post(f"/api/matches/{match_id}/comments", json=body)
        assert r.status_code == 201
        assert r.json()["sentiment"] > 0

        fan = ws.receive_json()
        bot = ws.receive_json()
        assert fan["comment"]["author"] == "sanjay"
        assert bot["comment"]["is_bot"] and "xG" in bot["comment"]["text"]

    comments = client.get(f"/api/matches/{match_id}/comments").json()
    assert [c["author"] for c in comments] == ["sanjay", "StatBot"]
    mood = client.get(f"/api/matches/{match_id}/mood").json()
    assert sum(b["comments"] for b in mood) == 1  # bot replies don't count toward fan mood


def test_translation_passthrough_and_cache(client):
    r = client.post("/api/translate", json={"text": "Was für ein Tor!", "target": "en"}).json()
    assert r == {"translated": "Was für ein Tor!", "target": "en", "provider": "none", "cached": False}
    assert client.post("/api/translate", json={"text": "hi", "target": "xx"}).status_code == 422

    class Fake(Translator):
        name = "fake"
        calls = 0

        async def translate(self, text, target, source=None):
            Fake.calls += 1
            return f"[{target}] {text}"

    client.app.state.translator = Fake()
    one = client.post("/api/translate", json={"text": "Was für ein Tor!", "target": "en"}).json()
    two = client.post("/api/translate", json={"text": "Was für ein Tor!", "target": "en"}).json()
    assert one["translated"] == "[en] Was für ein Tor!" and not one["cached"]
    assert two["cached"] and Fake.calls == 1


def test_locales(client):
    body = client.get("/api/locales").json()
    assert body["default"] == "en" and "de" in body["supported"]


def test_win_prob_behaves():
    level_start = win_prob.estimate(0, 0, 0)
    assert level_start.home > level_start.away  # home advantage
    late_lead = win_prob.estimate(2, 1, 88)
    assert late_lead.home > 0.85
    assert win_prob.estimate(1, 3, 90, status="FT").away == 1.0


def test_sentiment_signs():
    assert sentiment.score("What a goal, brilliant!") > 0
    assert sentiment.score("This is robbery, shocking ref") < 0
    assert sentiment.score("Kickoff at eight") == 0