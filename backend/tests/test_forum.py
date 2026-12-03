from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.routers import forum


@pytest.fixture
def client(tmp_path):
    settings = Settings(_env_file=None, database_url=f"sqlite+aiosqlite:///{tmp_path}/f.db", ingestion_enabled=False)
    with TestClient(create_app(settings)) as c:
        yield c


def login(client, name):
    client.cookies.clear()
    r = client.post("/api/auth/register", json={"username": name, "email": f"{name}@ex.com", "password": "supersecret1"})
    if r.status_code == 409:
        r = client.post("/api/auth/login", json={"login": name, "password": "supersecret1"})
    assert r.status_code in (200, 201), r.text


def post(client, title="Is the high line dead?", community="tactics", **extra):
    r = client.post("/api/posts", json={"community": community, "title": title, "body": "Discuss.", **extra})
    assert r.status_code == 201, r.text
    return r.json()


def test_seeded_communities_and_membership(client):
    comms = client.get("/api/communities").json()
    assert {"bundesliga", "tactics", "fcbayern"} <= {c["slug"] for c in comms}
    assert client.post("/api/communities/bundesliga/join").status_code == 401

    login(client, "anna")
    j = client.post("/api/communities/bundesliga/join").json()
    assert (j["joined"], j["member_count"]) == (True, 1)
    assert client.post("/api/communities/bundesliga/join").json()["member_count"] == 1  # joining twice is a no-op
    assert client.get("/api/communities/bundesliga").json()["joined"] is True
    left = client.delete("/api/communities/bundesliga/join").json()
    assert (left["joined"], left["member_count"]) == (False, 0)
    assert client.get("/api/communities/nope").status_code == 404


def test_create_community_rules(client):
    login(client, "founder")
    c = client.post("/api/communities", json={"slug": "koblenz_fc", "name": "Koblenz Football", "description": "Local"})
    assert c.status_code == 201 and c.json()["joined"] and c.json()["member_count"] == 1
    assert client.post("/api/communities", json={"slug": "koblenz_fc", "name": "Again"}).status_code == 409
    assert client.post("/api/communities", json={"slug": "Bad Slug!", "name": "Bad"}).status_code == 422
    client.post("/api/communities", json={"slug": "second", "name": "Second"})
    client.post("/api/communities", json={"slug": "third", "name": "Third"})
    assert client.post("/api/communities", json={"slug": "fourth", "name": "Fourth"}).status_code == 429


def test_post_kinds_and_validation(client):
    login(client, "writer")
    p = post(client)
    assert (p["score"], p["my_vote"], p["community"], p["author"]) == (1, 1, "tactics", "writer")

    link = post(client, "Great read", kind="link", link_url="https://example.com/article")
    assert link["link_url"] == "https://example.com/article"
    bad = client.post("/api/posts", json={"community": "tactics", "title": "x link", "kind": "link", "link_url": "javascript:alert(1)"})
    assert bad.status_code == 422
    assert client.post("/api/posts", json={"community": "tactics", "title": "No link", "kind": "link"}).status_code == 422

    match_id = client.get("/api/matches/live").json()[0]["id"]
    m = post(client, "Match thread", kind="match", match_id=match_id)
    assert m["match"]["id"] == match_id and "home_score" in m["match"]
    assert client.post("/api/posts", json={"community": "tactics", "title": "Ghost", "kind": "match", "match_id": "nope"}).status_code == 422

    board = {"home_formation": "4-3-3", "players": [{"id": "h1", "team": "home", "x": 34, "y": 100, "num": 1, "label": "GK"}]}
    tactic = client.post("/api/tactics", json={"title": "My press", "board": board}).json()
    tp = post(client, "Look at this press", kind="tactic", tactic_id=tactic["id"])
    assert tp["tactic"]["title"] == "My press"
    assert client.post("/api/posts", json={"community": "nowhere", "title": "Lost"}).status_code == 404


def test_voting_score_and_hot(client):
    login(client, "poster")
    p = post(client)
    login(client, "fan1")
    up = client.post(f"/api/posts/{p['id']}/vote", json={"value": 1}).json()
    assert (up["score"], up["my_vote"]) == (2, 1)
    again = client.post(f"/api/posts/{p['id']}/vote", json={"value": 1}).json()
    assert again["score"] == 2  # same vote twice doesn't count twice
    down = client.post(f"/api/posts/{p['id']}/vote", json={"value": -1}).json()
    assert (down["score"], down["my_vote"]) == (0, -1)  # switching moves it by 2
    cleared = client.post(f"/api/posts/{p['id']}/vote", json={"value": 0}).json()
    assert (cleared["score"], cleared["my_vote"]) == (1, 0)
    client.cookies.clear()
    assert client.post(f"/api/posts/{p['id']}/vote", json={"value": 1}).status_code == 401

    # Hot: more votes rank higher, but newer posts get a time bonus.
    now = datetime(2026, 12, 3, tzinfo=timezone.utc)
    assert forum.hot_score(100, now) > forum.hot_score(10, now) > forum.hot_score(1, now) > forum.hot_score(-5, now)
    assert forum.hot_score(1, now + timedelta(hours=13)) > forum.hot_score(10, now)


def test_sorting_and_feed(client):
    login(client, "alpha")
    first = post(client, "Old but loved", community="bundesliga")
    second = post(client, "New post", community="laliga")
    login(client, "bravo")
    client.post(f"/api/posts/{first['id']}/vote", json={"value": 1})

    assert [p["id"] for p in client.get("/api/posts", params={"sort": "new"}).json()][:2] == [second["id"], first["id"]]
    assert client.get("/api/posts", params={"sort": "top", "t": "all"}).json()[0]["id"] == first["id"]
    assert [p["id"] for p in client.get("/api/posts", params={"community": "laliga"}).json()] == [second["id"]]

    # Feed without memberships shows everything; after joining, only joined communities.
    assert len(client.get("/api/posts", params={"feed": True}).json()) == 2
    client.post("/api/communities/laliga/join")
    assert [p["id"] for p in client.get("/api/posts", params={"feed": True}).json()] == [second["id"]]
    assert [p["my_vote"] for p in client.get("/api/posts", params={"community": "bundesliga"}).json()] == [1]


def test_edit_delete_permissions(client):
    login(client, "owner")
    p = post(client)
    login(client, "stranger")
    assert client.patch(f"/api/posts/{p['id']}", json={"body": "hacked"}).status_code == 403
    assert client.delete(f"/api/posts/{p['id']}").status_code == 403
    login(client, "owner")
    edited = client.patch(f"/api/posts/{p['id']}", json={"body": "Updated thoughts"}).json()
    assert edited["body"] == "Updated thoughts" and edited["edited_at"]
    assert client.delete(f"/api/posts/{p['id']}").status_code == 204
    gone = client.get(f"/api/posts/{p['id']}").json()
    assert (gone["deleted"], gone["author"], gone["body"]) == (True, "[deleted]", "")
    assert all(x["id"] != p["id"] for x in client.get("/api/posts").json())
    assert client.get("/api/communities/tactics").json()["post_count"] == 0


def test_threaded_comments(client):
    login(client, "poster")
    p = post(client)
    top = client.post(f"/api/posts/{p['id']}/comments", json={"text": "First!"}).json()
    login(client, "replier")
    reply = client.post(f"/api/posts/{p['id']}/comments", json={"text": "Agreed", "parent_id": top["id"]}).json()
    assert reply["parent_id"] == top["id"] and reply["score"] == 1 and reply["my_vote"] == 1

    other = post(client, "Other post")
    cross = client.post(f"/api/posts/{other['id']}/comments", json={"text": "x", "parent_id": top["id"]})
    assert cross.status_code == 422  # can't reply to a comment on a different post

    assert client.post(f"/api/comments/{top['id']}/vote", json={"value": 1}).json()["score"] == 2
    assert client.get(f"/api/posts/{p['id']}").json()["comment_count"] == 2

    # Deleting keeps the place in the thread but hides the content.
    login(client, "poster")
    assert client.delete(f"/api/comments/{top['id']}").status_code == 204
    rows = client.get(f"/api/posts/{p['id']}/comments").json()
    deleted = next(c for c in rows if c["id"] == top["id"])
    assert (deleted["author"], deleted["text"], deleted["deleted"]) == ("[deleted]", "", True)
    assert any(c["parent_id"] == top["id"] for c in rows)
    assert client.delete(f"/api/comments/{reply['id']}").status_code == 403


def test_rate_limits(client, monkeypatch):
    login(client, "spammer")
    monkeypatch.setattr(forum, "POSTS_PER_HOUR", 2)
    post(client, "one")
    post(client, "two")
    assert client.post("/api/posts", json={"community": "tactics", "title": "three"}).status_code == 429