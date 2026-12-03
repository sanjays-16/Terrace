"""Queries over imported historical matches: tables, head-to-heads, form."""

import difflib
import unicodedata
from dataclasses import dataclass, field

from sqlalchemy import and_, func, or_, select, union
from sqlalchemy.ext.asyncio import AsyncSession

from ..importers.football_data import LEAGUES
from ..models import HistoricalMatch as H

# Live-data providers use full club names; football-data.co.uk uses short ones.
ALIASES = {
    "manchester united": "Man United", "manchester city": "Man City", "tottenham hotspur": "Tottenham",
    "newcastle united": "Newcastle", "west ham united": "West Ham", "wolverhampton wanderers": "Wolves",
    "brighton & hove albion": "Brighton", "brighton and hove albion": "Brighton", "nottingham forest": "Nott'm Forest",
    "leicester city": "Leicester", "leeds united": "Leeds", "sheffield united": "Sheffield United",
    "afc bournemouth": "Bournemouth", "ipswich town": "Ipswich",
    "bayern münchen": "Bayern Munich", "bayern munchen": "Bayern Munich", "fc bayern münchen": "Bayern Munich",
    "borussia dortmund": "Dortmund", "bayer leverkusen": "Leverkusen", "bayer 04 leverkusen": "Leverkusen",
    "borussia mönchengladbach": "M'gladbach", "borussia monchengladbach": "M'gladbach",
    "eintracht frankfurt": "Ein Frankfurt", "vfb stuttgart": "Stuttgart", "vfl wolfsburg": "Wolfsburg",
    "sc freiburg": "Freiburg", "1. fc union berlin": "Union Berlin", "union berlin": "Union Berlin",
    "tsg hoffenheim": "Hoffenheim", "1899 hoffenheim": "Hoffenheim", "1. fsv mainz 05": "Mainz", "fsv mainz 05": "Mainz",
    "werder bremen": "Werder Bremen", "1. fc köln": "FC Koln", "fc köln": "FC Koln", "fc augsburg": "Augsburg",
    "atlético madrid": "Ath Madrid", "atletico madrid": "Ath Madrid", "athletic club": "Ath Bilbao",
    "athletic bilbao": "Ath Bilbao", "real betis": "Betis", "real sociedad": "Sociedad", "celta vigo": "Celta",
    "rcd espanyol": "Espanol", "espanyol": "Espanol", "rayo vallecano": "Vallecano", "deportivo alavés": "Alaves",
    "inter": "Inter", "inter milan": "Inter", "internazionale": "Inter", "ac milan": "Milan", "as roma": "Roma",
    "ssc napoli": "Napoli", "ss lazio": "Lazio", "hellas verona": "Verona",
    "paris saint germain": "Paris SG", "paris saint-germain": "Paris SG", "psg": "Paris SG",
    "olympique marseille": "Marseille", "olympique de marseille": "Marseille", "olympique lyonnais": "Lyon",
    "as monaco": "Monaco", "losc lille": "Lille", "stade rennais": "Rennes", "ogc nice": "Nice",
}

# Seasons that still gave 2 points for a win (by first season with 3 points).
THREE_POINTS_FROM = {"D1": 1995, "D2": 1995, "SP1": 1995, "SP2": 1995, "I1": 1994, "I2": 1994, "F1": 1994, "F2": 1994,
                     "N1": 1995, "P1": 1995, "B1": 1995, "SC0": 1994, "T1": 1987, "G1": 1992}


def _fold(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", s.lower()) if not unicodedata.combining(c)).strip()


async def all_teams(db: AsyncSession, league: str | None = None) -> list[str]:
    home, away = select(H.home.label("team")), select(H.away.label("team"))
    if league:
        home, away = home.where(H.league_code == league), away.where(H.league_code == league)
    return sorted(set(await db.scalars(union(home, away))))


async def resolve_team(db: AsyncSession, name: str) -> str | None:
    """Map any spelling ("Borussia Dortmund", "dortmund", "Bayern München") to the stored team name."""
    name = name.strip()
    if not name:
        return None
    alias = ALIASES.get(name.lower()) or ALIASES.get(_fold(name))
    teams = await all_teams(db)
    by_fold = {_fold(t): t for t in teams}
    for candidate in (alias, name):
        if candidate and _fold(candidate) in by_fold:
            return by_fold[_fold(candidate)]
    # Partial names ("bayern", "forest") work when they point at exactly one club.
    folded = _fold(name)
    if len(folded) >= 3:
        starts = [t for f, t in by_fold.items() if f.startswith(folded)]
        if len(starts) == 1:
            return starts[0]
        words = [t for f, t in by_fold.items() if folded in f.split()]
        if len(words) == 1:
            return words[0]
    close = difflib.get_close_matches(_fold(name), list(by_fold), n=1, cutoff=0.82)
    return by_fold[close[0]] if close else None


def points_per_win(league: str, season: str) -> int:
    return 3 if int(season[:4]) >= THREE_POINTS_FROM.get(league, 1981) else 2


async def leagues_with_seasons(db: AsyncSession) -> list[dict]:
    rows = (await db.execute(select(H.league_code, H.season, func.count()).group_by(H.league_code, H.season))).all()
    out: dict[str, dict] = {}
    for code, season, n in rows:
        name, country = LEAGUES.get(code, (code, ""))
        out.setdefault(code, {"code": code, "name": name, "country": country, "seasons": [], "matches": 0})
        out[code]["seasons"].append(season)
        out[code]["matches"] += n
    for v in out.values():
        v["seasons"].sort(reverse=True)
    order = list(LEAGUES)
    return sorted(out.values(), key=lambda v: order.index(v["code"]) if v["code"] in order else 99)


@dataclass
class Row:
    team: str
    played: int = 0
    won: int = 0
    drawn: int = 0
    lost: int = 0
    gf: int = 0
    ga: int = 0
    points: int = 0
    form: list[str] = field(default_factory=list)


async def standings(db: AsyncSession, league: str, season: str) -> dict:
    matches = list(await db.scalars(select(H).where(H.league_code == league, H.season == season).order_by(H.date)))
    ppw = points_per_win(league, season)
    table: dict[str, Row] = {}
    for m in matches:
        for team, gf, ga in ((m.home, m.home_goals, m.away_goals), (m.away, m.away_goals, m.home_goals)):
            r = table.setdefault(team, Row(team))
            r.played += 1
            r.gf += gf
            r.ga += ga
            if gf > ga:
                r.won += 1
                r.points += ppw
                r.form.append("W")
            elif gf == ga:
                r.drawn += 1
                r.points += 1
                r.form.append("D")
            else:
                r.lost += 1
                r.form.append("L")
    rows = sorted(table.values(), key=lambda r: (-r.points, -(r.gf - r.ga), -r.gf, r.team))
    return {
        "league": league, "season": season, "points_per_win": ppw, "matches": len(matches),
        "rows": [
            {"pos": i + 1, "team": r.team, "played": r.played, "won": r.won, "drawn": r.drawn, "lost": r.lost,
             "gf": r.gf, "ga": r.ga, "gd": r.gf - r.ga, "points": r.points, "form": r.form[-5:]}
            for i, r in enumerate(rows)
        ],
    }


def _match_dict(m: H) -> dict:
    return {"date": m.date.isoformat(), "league": m.league_code, "season": m.season, "home": m.home, "away": m.away,
            "home_goals": m.home_goals, "away_goals": m.away_goals}


async def head_to_head(db: AsyncSession, team_a: str, team_b: str, limit: int = 10) -> dict | None:
    a, b = await resolve_team(db, team_a), await resolve_team(db, team_b)
    if not a or not b or a == b:
        return None
    games = list(await db.scalars(
        select(H).where(or_(and_(H.home == a, H.away == b), and_(H.home == b, H.away == a))).order_by(H.date.desc())))
    if not games:
        return {"team_a": a, "team_b": b, "played": 0, "a_wins": 0, "draws": 0, "b_wins": 0, "a_goals": 0, "b_goals": 0,
                "first": None, "recent": []}
    a_wins = draws = b_wins = a_goals = b_goals = 0
    for m in games:
        ga, gb = (m.home_goals, m.away_goals) if m.home == a else (m.away_goals, m.home_goals)
        a_goals += ga
        b_goals += gb
        if ga > gb:
            a_wins += 1
        elif ga == gb:
            draws += 1
        else:
            b_wins += 1
    return {"team_a": a, "team_b": b, "played": len(games), "a_wins": a_wins, "draws": draws, "b_wins": b_wins,
            "a_goals": a_goals, "b_goals": b_goals, "first": games[-1].date.isoformat(),
            "recent": [_match_dict(m) for m in games[:limit]]}


async def search_teams(db: AsyncSession, q: str, limit: int = 12) -> list[str]:
    q = q.strip()
    if not q:
        return []
    teams = await all_teams(db)
    folded = _fold(q)
    alias = ALIASES.get(q.lower())
    starts = [t for t in teams if _fold(t).startswith(folded)]
    contains = [t for t in teams if folded in _fold(t) and t not in starts]
    out = ([alias] if alias in teams else []) + starts + contains
    return list(dict.fromkeys(out))[:limit]