"""API-Football (api-sports.io) provider.

Docs: https://www.api-football.com/documentation-v3
Free plan has a small daily request quota, so `live_matches` uses one call for
all live games, and `match_detail` (stats + events) is only called for matches
someone is actually watching.
"""

from datetime import datetime

import httpx

from ..schemas import MatchEvent, MatchSnapshot

_STATUS = {
    "1H": "LIVE", "2H": "LIVE", "ET": "LIVE", "P": "LIVE", "LIVE": "LIVE", "BT": "LIVE", "INT": "LIVE",
    "HT": "HT", "FT": "FT", "AET": "FT", "PEN": "FT",
}
_EVENT = {"Goal": "goal", "subst": "sub", "Var": "var"}
_STAT_KEYS = {
    "Ball Possession": "possession",
    "expected_goals": "xg",
    "Total Shots": "shots",
    "Shots on Goal": "shots_on_target",
    "Corner Kicks": "corners",
    "Passes accurate": "passes_completed",
    "Fouls": "fouls",
}


def _num(v) -> float:
    if v is None:
        return 0.0
    if isinstance(v, str):
        v = v.strip().rstrip("%")
        try:
            return float(v)
        except ValueError:
            return 0.0
    return float(v)


class ApiFootballProvider:
    name = "api_football"

    def __init__(self, api_key: str, base_url: str) -> None:
        if not api_key:
            raise ValueError("API_FOOTBALL_KEY is required when DATA_PROVIDER=api_football")
        self._client = httpx.AsyncClient(base_url=base_url, headers={"x-apisports-key": api_key}, timeout=10)

    async def _get(self, path: str, **params) -> list[dict]:
        r = await self._client.get(path, params=params)
        r.raise_for_status()
        body = r.json()
        if body.get("errors"):
            raise RuntimeError(f"API-Football error: {body['errors']}")
        return body.get("response", [])

    @staticmethod
    def _base(item: dict) -> MatchSnapshot:
        fx, teams, goals = item["fixture"], item["teams"], item["goals"]
        return MatchSnapshot(
            id=f"af-{fx['id']}",
            league=item["league"]["name"],
            home=teams["home"]["name"],
            away=teams["away"]["name"],
            home_score=goals.get("home") or 0,
            away_score=goals.get("away") or 0,
            status=_STATUS.get(fx["status"]["short"], "NS"),
            minute=fx["status"].get("elapsed") or 0,
            kickoff=datetime.fromisoformat(fx["date"]) if fx.get("date") else None,
        )

    async def live_matches(self) -> list[MatchSnapshot]:
        return [self._base(i) for i in await self._get("/fixtures", live="all")]

    async def fixtures(self, days_ahead: int) -> list[MatchSnapshot]:
        # Not wired up yet: this app loads fixtures from football-data.org
        # (DATA_PROVIDER=football_data_org). Add /fixtures?league=&season=&from=&to= here if needed.
        return []

    async def match_detail(self, match_id: str) -> MatchSnapshot | None:
        raw_id = match_id.removeprefix("af-")
        items = await self._get("/fixtures", id=raw_id)
        if not items:
            return None
        item = items[0]
        snap = self._base(item)
        home_id = item["teams"]["home"]["id"]

        stats: dict[str, list[float]] = {}
        for side, block in enumerate(item.get("statistics", [])[:2]):
            for s in block.get("statistics", []):
                key = _STAT_KEYS.get(s.get("type"))
                if key:
                    stats.setdefault(key, [0.0, 0.0])[side] = _num(s.get("value"))
        snap.stats = stats

        for e in item.get("events", []):
            etype = _EVENT.get(e.get("type"))
            if e.get("type") == "Card":
                etype = "red" if "Red" in (e.get("detail") or "") else "yellow"
            if not etype:
                continue
            snap.events.append(MatchEvent(
                minute=(e.get("time") or {}).get("elapsed") or 0,
                type=etype,
                team="home" if (e.get("team") or {}).get("id") == home_id else "away",
                player=(e.get("player") or {}).get("name"),
                detail=e.get("detail"),
            ))
        return snap

    async def close(self) -> None:
        await self._client.aclose()