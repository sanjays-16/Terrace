import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.services import sentiment, win_prob
from app.services.translation import Translator


@pytest.fixture
def client(tmp_path):
    settings = Settings(database_url=f"sqlite+aiosqlite:///{tmp_path}/test.db", ingestion_enabled=False,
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


def test_vote_is_counted(client):
    debate = client.get("/api/debates").json()[0]
    after = client.post(f"/api/debates/{debate['id']}/vote", json={"side": "b"}).json()
    assert after["votes_b"] == debate["votes_b"] + 1
    assert after["votes_a"] == debate["votes_a"]
    assert client.post("/api/debates/99999/vote", json={"side": "a"}).status_code == 404


def test_debates_filter_by_league(client):
    rows = client.get("/api/debates", params={"league": "Bundesliga"}).json()
    assert rows and all(r["league"] == "Bundesliga" for r in rows)


def test_comment_statbot_and_websocket(client):
    match_id = client.get("/api/matches/live").json()[0]["id"]
    with client.websocket_connect(f"/ws/matches/{match_id}") as ws:
        first = ws.receive_json()
        assert first["type"] == "match_update" and first["match"]["id"] == match_id

        r = client.post(f"/api/matches/{match_id}/comments",
                        json={"author": "sanjay", "text": "What a goal!! @StatBot who is better?", "lang": "en"})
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
