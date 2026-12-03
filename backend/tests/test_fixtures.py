import asyncio
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.providers import football_data_org as fdo
from app.services import ingestion

# Shaped like football-data.org v4 /matches responses (values are test data).
def fd_match(mid, status, code="PL", home="Arsenal FC", short="Arsenal", away="Chelsea FC", away_short="Chelsea",
             utc="2026-12-06T15:00:00Z", ft=(None, None), minute=None):
    return {
        "id": mid, "utcDate": utc, "status": status, "matchday": 15, "minute": minute,
        "competition": {"id": 2021, "name": "Premier League", "code": code},
        "homeTeam": {"id": 57, "name": home, "shortName": short},
        "awayTeam": {"id": 61, "name": away, "shortName": away_short},
        "score": {"winner": None, "duration": "REGULAR", "fullTime": {"home": ft[0], "away": ft[1]}, "halfTime": {"home": None, "away": None}},
    }


def test_football_data_org_mapping():
    s = fdo.to_snapshot(fd_match(1, "TIMED"))
    assert (s.id, s.status, s.home, s.away, s.competition_code, s.matchday) == ("fd-1", "NS", "Arsenal", "Chelsea", "PL", 15)
    assert s.kickoff == datetime(2026, 12, 6, 15, tzinfo=timezone.utc)
    assert fdo.to_snapshot(fd_match(2, "FINISHED", ft=(2, 1))).home_score == 2
    assert fdo.to_snapshot(fd_match(3, "PAUSED")).status == "HT"
    assert fdo.to_snapshot(fd_match(4, "POSTPONED")).status == "PST"
    assert fdo.to_snapshot(fd_match(5, "IN_PLAY", minute=63)).minute == 63
    # No minute on the free plan: estimated from kickoff (with a 15-minute half-time break).
    ko = (datetime.now(timezone.utc) - timedelta(minutes=70)).isoformat().replace("+00:00", "Z")
    assert fdo.to_snapshot(fd_match(6, "IN_PLAY", utc=ko)).minute == 55
    assert fdo.to_snapshot({"id": 7}) is None  # malformed rows are skipped, not fatal


def test_football_data_org_provider_calls(monkeypatch):
    seen = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append((req.url.path, dict(req.url.params), req.headers.get("X-Auth-Token")))
        if req.url.path == "/v4/matches":
            return httpx.Response(200, json={"matches": [fd_match(1, "IN_PLAY", minute=10), fd_match(2, "TIMED", code="DED")]})
        return httpx.Response(200, json={"matches": [fd_match(3, "TIMED", code=req.url.path.split("/")[3])]})

    async def run():
        p = fdo.FootballDataOrgProvider("key123", ["PL", "CL"])
        p._client = httpx.AsyncClient(base_url="https://api.football-data.org/v4", headers={"X-Auth-Token": "key123"},
                                      transport=httpx.MockTransport(handler))
        real_sleep = asyncio.sleep
        monkeypatch.setattr(fdo.asyncio, "sleep", lambda *_: real_sleep(0))  # skip the rate-limit pauses
        live = await p.live_matches()
        fixtures = await p.fixtures(10)
        await p.close()
        return live, fixtures

    live, fixtures = asyncio.run(run())
    assert [s.id for s in live] == ["fd-1"]  # Eredivisie filtered out: not in COMPETITIONS
    assert [s.competition_code for s in fixtures] == ["PL", "CL"]
    assert seen[1][0] == "/v4/competitions/PL/matches" and "dateFrom" in seen[1][1] and seen[1][2] == "key123"
    with pytest.raises(ValueError):
        fdo.FootballDataOrgProvider("", ["PL"])


@pytest.fixture
def client(tmp_path):
    settings = Settings(_env_file=None, database_url=f"sqlite+aiosqlite:///{tmp_path}/fx.db", ingestion_enabled=False)
    with TestClient(create_app(settings)) as c:
        app = c.app
        c.portal.call(ingestion.sync_fixtures, app.state.provider, app.state.db.sessionmaker, app.state.bus, 10)
        yield c


def login(client, name):
    client.cookies.clear()
    r = client.post("/api/auth/register", json={"username": name, "email": f"{name}@ex.com", "password": "supersecret1"})
    assert r.status_code == 201, r.text


def test_fixtures_and_competitions(client):
    all_ = client.get("/api/fixtures").json()
    assert len(all_) > 10
    kickoffs = [m["kickoff"] for m in all_ if m["kickoff"]]
    assert kickoffs == sorted(kickoffs)
    assert {m["status"] for m in all_} >= {"NS"}
    pl = client.get("/api/fixtures", params={"competition": "PL"}).json()
    assert pl and all(m["competition_code"] == "PL" for m in pl)
    codes = [c["code"] for c in client.get("/api/competitions/active").json()]
    assert codes[:2] == ["PL", "CL"] and "BL1" in codes


def test_predictions(client):
    upcoming = next(m for m in client.get("/api/fixtures").json() if m["status"] == "NS")
    mid = upcoming["id"]
    assert client.post(f"/api/matches/{mid}/predict", json={"pick": "H"}).status_code == 401
    login(client, "predictor")
    r = client.post(f"/api/matches/{mid}/predict", json={"pick": "H"}).json()
    assert (r["home"], r["total"], r["mine"], r["open"]) == (1, 1, "H", True)
    r = client.post(f"/api/matches/{mid}/predict", json={"pick": "A"}).json()  # change of mind
    assert (r["home"], r["away"], r["total"], r["mine"]) == (0, 1, 1, "A")
    login(client, "other_fan")
    r = client.post(f"/api/matches/{mid}/predict", json={"pick": "D"}).json()
    assert (r["draw"], r["away"], r["total"], r["mine"]) == (1, 1, 2, "D")
    assert client.post(f"/api/matches/{mid}/predict", json={"pick": "X"}).status_code == 422

    finished = next(m for m in client.get("/api/fixtures").json() if m["status"] in ("FT", "LIVE", "HT"))
    assert client.post(f"/api/matches/{finished['id']}/predict", json={"pick": "H"}).status_code == 409
    assert client.get(f"/api/matches/{finished['id']}/predictions").json()["open"] is False
    assert client.get("/api/matches/nope/predictions").status_code == 404


def test_tactics_and_posts_linked_to_match(client):
    mid = next(m for m in client.get("/api/fixtures").json() if m["status"] == "NS")["id"]
    login(client, "planner")
    board = {"home_formation": "4-3-3", "players": [{"id": "h1", "team": "home", "x": 34, "y": 100, "num": 1, "label": "GK"}]}
    t = client.post("/api/tactics", json={"title": "How we beat them", "board": board, "match_id": mid}).json()
    assert t["match_id"] == mid
    client.post("/api/tactics", json={"title": "Unrelated", "board": board})
    assert [x["title"] for x in client.get("/api/tactics", params={"match": mid}).json()] == ["How we beat them"]
    assert client.post("/api/tactics", json={"title": "Ghost", "board": board, "match_id": "nope"}).status_code == 422

    p = client.post("/api/posts", json={"community": "tactics", "title": "Preview thread", "kind": "match", "match_id": mid}).json()
    client.post("/api/posts", json={"community": "tactics", "title": "Something else"})
    assert [x["id"] for x in client.get("/api/posts", params={"match": mid, "sort": "new"}).json()] == [p["id"]]