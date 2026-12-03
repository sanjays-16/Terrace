"""History importer + API. CSV fixtures mimic football-data.co.uk's formats (values are test data)."""

import asyncio
from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.config import Settings
from app.importers import football_data as fd
from app.main import create_app
from app.models import HistoricalMatch, Match

NEW_FORMAT = (
    "﻿Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,FTR,HTHG,HTAG,HTR,Referee,HS,AS,HST,AST,HF,AF,HC,AC,HY,AY,HR,AR,B365H\n"
    "D1,18/08/2023,19:30,Bayern Munich,Dortmund,4,0,H,2,0,H,F Zwayer,18,7,9,2,10,12,7,3,1,2,0,0,1.5\n"
    "D1,19/08/2023,14:30,Leverkusen,Bayern Munich,3,0,H,1,0,H,D Siebert,15,9,6,3,11,9,5,4,2,3,0,1,2.9\n"
    "D1,26/08/2023,17:30,Dortmund,Leverkusen,1,1,D,0,1,A,,12,14,4,5,13,10,6,6,3,2,0,0,2.4\n"
    "D1,02/09/2023,17:30,Dortmund,Bayern Munich,2,2,D,1,1,D,S Stegemann,10,16,3,7,14,8,2,9,4,1,1,0,3.8\n"
    ",,,,,,,,,,,,,,,,,,,,,,,,\n"
    "D1,09/09/2023,15:30,Bayern Munich,Leverkusen,,,,,,,,,,,,,,,,,,,,\n"  # postponed: no score
)
OLD_FORMAT = (  # 1994-95: 2-digit years, results only, 2 points for a win in Germany
    "Div,Date,HomeTeam,AwayTeam,FTHG,FTAG,FTR\n"
    "D1,20/08/94,Bayern Munich,Dortmund,1,2,A\n"
    "D1,27/08/94,Dortmund,Leverkusen,3,3,D\n"
    "D1,03/09/94,Leverkusen,Bayern Munich,0,1,A\n"
)
ALT_COLUMNS = "Country,League,Season,Date,Time,Home,Away,HG,AG,Res\nGermany,Bundesliga,2024/2025,2024-09-14,15:30,Dortmund,Bayern Munich,0,1,A\n"


@pytest.fixture
def client(tmp_path):
    settings = Settings(_env_file=None, database_url=f"sqlite+aiosqlite:///{tmp_path}/h.db", ingestion_enabled=False)
    with TestClient(create_app(settings)) as c:
        yield c


def load(client, text, league, year):
    return client.portal.call(fd.import_text, client.app.state.db.engine, text, league, year)


def count(client) -> int:
    async def q():
        async with client.app.state.db.sessionmaker() as db:
            return await db.scalar(select(func.count()).select_from(HistoricalMatch))
    return client.portal.call(q)


def test_parser_formats():
    new = fd.parse_csv(NEW_FORMAT, "D1", 2023)
    assert len(new.rows) == 4 and new.skipped == 1  # blank row ignored, postponed row skipped
    first = new.rows[0]
    assert first["date"] == date(2023, 8, 18) and first["home"] == "Bayern Munich" and first["season"] == "2023-24"
    assert (first["home_shots"], first["away_shots_on_target"], first["home_corners"], first["referee"]) == (18, 2, 7, "F Zwayer")
    assert new.rows[2]["referee"] is None

    old = fd.parse_csv(OLD_FORMAT, "D1", 1994)
    assert old.rows[0]["date"] == date(1994, 8, 20) and old.rows[0]["home_shots"] is None

    alt = fd.parse_csv(ALT_COLUMNS, "D1", 2024)
    assert alt.rows[0]["result"] == "A" and alt.rows[0]["date"] == date(2024, 9, 14)

    with pytest.raises(ValueError):
        fd.parse_csv("a,b,c\n1,2,3\n", "D1", 2024)


def test_season_helpers_and_encoding():
    assert fd.season_code(1993) == "9394" and fd.season_code(1999) == "9900" and fd.season_code(2024) == "2425"
    assert fd.season_label(1999) == "1999-00"
    assert fd.current_season_start(date(2026, 12, 3)) == 2026 and fd.current_season_start(date(2027, 3, 1)) == 2026
    assert fd.decode("Referee,\nMateu Lahoz é".encode("cp1252")).endswith("é")


def test_import_is_idempotent_and_updates(client):
    load(client, NEW_FORMAT, "D1", 2023)
    load(client, NEW_FORMAT, "D1", 2023)
    assert count(client) == 4
    corrected = NEW_FORMAT.replace("Dortmund,Leverkusen,1,1,D", "Dortmund,Leverkusen,2,1,H")
    load(client, corrected, "D1", 2023)
    assert count(client) == 4
    table = client.get("/api/history/table", params={"league": "D1", "season": "2023-24"}).json()
    dortmund = next(r for r in table["rows"] if r["team"] == "Dortmund")
    assert (dortmund["won"], dortmund["drawn"], dortmund["lost"]) == (1, 1, 1)


def test_history_api(client):
    load(client, NEW_FORMAT, "D1", 2023)
    load(client, OLD_FORMAT, "D1", 1994)

    leagues = client.get("/api/history/leagues").json()
    assert leagues[0]["code"] == "D1" and leagues[0]["name"] == "Bundesliga"
    assert leagues[0]["seasons"] == ["2023-24", "1994-95"] and leagues[0]["matches"] == 7

    t = client.get("/api/history/table", params={"league": "D1", "season": "2023-24"}).json()
    assert [r["team"] for r in t["rows"]] == ["Leverkusen", "Bayern Munich", "Dortmund"]
    assert t["rows"][0]["points"] == 4 and t["rows"][0]["form"] == ["W", "D"] and t["points_per_win"] == 3

    old = client.get("/api/history/table", params={"league": "D1", "season": "1994-95"}).json()
    assert old["points_per_win"] == 2
    assert next(r for r in old["rows"] if r["team"] == "Dortmund")["points"] == 3  # 1 win (2 pts) + 1 draw

    # Full names as a live API would send them are mapped to football-data's short names.
    h = client.get("/api/history/h2h", params={"a": "Borussia Dortmund", "b": "Bayern München"}).json()
    assert (h["team_a"], h["team_b"], h["played"]) == ("Dortmund", "Bayern Munich", 3)
    assert (h["a_wins"], h["draws"], h["b_wins"], h["a_goals"], h["b_goals"]) == (1, 1, 1, 4, 7)
    assert h["first"] == "1994-08-20" and h["recent"][0]["date"] == "2023-09-02"

    assert client.get("/api/history/teams", params={"q": "lev"}).json() == ["Leverkusen"]
    short = client.get("/api/history/h2h", params={"a": "dortmund", "b": "bayern"}).json()
    assert (short["team_a"], short["team_b"]) == ("Dortmund", "Bayern Munich")  # partial names resolve
    assert client.get("/api/history/h2h", params={"a": "Nowhere FC", "b": "Dortmund"}).status_code == 404
    assert client.get("/api/history/table", params={"league": "E0", "season": "2023-24"}).status_code == 404
    assert client.get("/api/history/table", params={"league": "D1", "season": "bad"}).status_code == 422


def test_statbot_answers_head_to_head(client):
    load(client, NEW_FORMAT, "D1", 2023)

    async def add_match():
        async with client.app.state.db.sessionmaker() as db:
            db.add(Match(id="real-1", league="Bundesliga", home="Borussia Dortmund", away="FC Bayern München",
                         status="LIVE", minute=10, stats={}, events=[], win_prob={}, win_prob_history=[]))
            await db.commit()
    client.portal.call(add_match)
    client.post("/api/auth/register", json={"username": "histfan", "email": "h@ex.com", "password": "supersecret1"})
    client.post("/api/matches/real-1/comments", json={"text": "@StatBot what's the head to head record?", "lang": "en"})
    bot = client.get("/api/matches/real-1/comments").json()[-1]
    assert bot["is_bot"] and "league meetings since 2023: 2 games" in bot["text"]
    assert "Last time: Dortmund 2–2 Bayern Munich" in bot["text"]


def test_local_folder_import(client, tmp_path):
    folder = tmp_path / "fd"
    (folder / "2324").mkdir(parents=True)
    (folder / "2324" / "D1.csv").write_text(NEW_FORMAT, encoding="utf-8")
    (folder / "D1_9495.csv").write_text(OLD_FORMAT, encoding="utf-8")
    totals = client.portal.call(fd.run, client.app.state.db.engine, ["D1"], 1993, 2024, folder)
    assert totals == {"D1": 7}


def test_migrations_match_models(tmp_path):
    """Fails if someone changes models.py without adding a migration."""
    from alembic.autogenerate import compare_metadata
    from alembic.migration import MigrationContext

    from app.db import Base, Database

    async def diff():
        db = Database(f"sqlite+aiosqlite:///{tmp_path}/m.db")
        await db.migrate()
        async with db.engine.connect() as conn:
            changes = await conn.run_sync(lambda c: compare_metadata(MigrationContext.configure(c), Base.metadata))
        await db.dispose()
        return changes

    assert asyncio.run(diff()) == []