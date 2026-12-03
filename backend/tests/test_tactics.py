from fastapi.testclient import TestClient
import pytest

from app.config import Settings
from app.main import create_app


@pytest.fixture
def client(tmp_path):
    settings = Settings(_env_file=None, database_url=f"sqlite+aiosqlite:///{tmp_path}/t.db", ingestion_enabled=False)
    with TestClient(create_app(settings)) as c:
        yield c


def login(client, name):
    client.cookies.clear()
    r = client.post("/api/auth/register", json={"username": name, "email": f"{name}@ex.com", "password": "supersecret1"})
    if r.status_code == 409:
        r = client.post("/api/auth/login", json={"login": name, "password": "supersecret1"})
    assert r.status_code in (200, 201), r.text


def board(formation="4-3-3", arrows=1):
    players = [{"id": f"h{i}", "team": "home", "x": 5 + i * 5, "y": 60 + i, "num": i + 1, "label": ""} for i in range(11)]
    return {
        "home_formation": formation, "away_formation": None, "show_away": False, "players": players,
        "arrows": [{"id": f"a{i}", "kind": "run", "x1": 10, "y1": 60, "x2": 12, "y2": 40} for i in range(arrows)],
    }


def test_create_list_like_comment_remix(client):
    assert client.post("/api/tactics", json={"title": "High press", "board": board()}).status_code == 401
    login(client, "pep_fan")
    r = client.post("/api/tactics", json={"title": "High press 4-3-3", "description": "Wingers stay wide.", "board": board()})
    assert r.status_code == 201, r.text
    t = r.json()
    assert t["author"] == "pep_fan" and t["formation"] == "4-3-3" and t["likes"] == 0

    liked = client.post(f"/api/tactics/{t['id']}/like").json()
    assert (liked["likes"], liked["liked"]) == (1, True)
    unliked = client.post(f"/api/tactics/{t['id']}/like").json()
    assert (unliked["likes"], unliked["liked"]) == (0, False)

    c = client.post(f"/api/tactics/{t['id']}/comments", json={"text": "The 6 gets isolated here", "lang": "en"})
    assert c.status_code == 201 and c.json()["author"] == "pep_fan"

    login(client, "klopp_fan")
    remix = client.post("/api/tactics", json={"title": "Counter: 4-4-2 block", "board": board("4-4-2"), "parent_id": t["id"]}).json()
    assert remix["parent_title"] == "High press 4-3-3"

    original = client.get(f"/api/tactics/{t['id']}").json()
    assert (original["comments"], original["remixes"]) == (1, 1)
    assert [x["id"] for x in client.get(f"/api/tactics/{t['id']}/remixes").json()] == [remix["id"]]
    assert [x["formation"] for x in client.get("/api/tactics", params={"formation": "4-4-2"}).json()] == ["4-4-2"]
    assert len(client.get("/api/tactics", params={"sort": "top"}).json()) == 2

    # Only the author can delete; deleting keeps remixes alive.
    assert client.delete(f"/api/tactics/{t['id']}").status_code == 403
    login(client, "pep_fan")
    assert client.delete(f"/api/tactics/{t['id']}").status_code == 204
    assert client.get(f"/api/tactics/{remix['id']}").json()["parent_id"] is None


def test_board_validation(client):
    login(client, "validator")
    bad_formation = board()
    bad_formation["home_formation"] = "4-3-3; DROP TABLE"
    assert client.post("/api/tactics", json={"title": "Bad", "board": bad_formation}).status_code == 422

    off_pitch = board()
    off_pitch["players"][0]["x"] = 500
    assert client.post("/api/tactics", json={"title": "Off pitch", "board": off_pitch}).status_code == 422

    twelve = board()
    twelve["players"].append({"id": "h99", "team": "home", "x": 1, "y": 1, "num": 12, "label": ""})
    assert client.post("/api/tactics", json={"title": "Twelve men", "board": twelve}).status_code == 422

    assert client.post("/api/tactics", json={"title": "Too many arrows", "board": board(arrows=41)}).status_code == 422
    assert client.post("/api/tactics", json={"title": "Ghost parent", "board": board(), "parent_id": 999}).status_code == 422