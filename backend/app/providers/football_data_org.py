"""football-data.org v4 provider: fixtures and results for 12 competitions on the free plan.

Docs: https://docs.football-data.org/general/v4/index.html
Free plan: 10 calls per minute and delayed scores, so this is a good source for fixtures
and results, and "near-live" scores. Swap in a paid live provider later without touching
the rest of the app.
"""

import asyncio
import logging
from datetime import date, datetime, timedelta, timezone

import httpx

from ..schemas import MatchSnapshot

log = logging.getLogger("terrace.fdorg")

BASE_URL = "https://api.football-data.org/v4"
STATUS = {
    "SCHEDULED": "NS", "TIMED": "NS",
    "IN_PLAY": "LIVE", "PAUSED": "HT",
    "FINISHED": "FT", "AWARDED": "FT",
    "POSTPONED": "PST", "SUSPENDED": "PST", "CANCELLED": "PST",
}
COMPETITION_NAMES = {
    "PL": "Premier League", "CL": "Champions League", "BL1": "Bundesliga", "PD": "La Liga", "SA": "Serie A",
    "FL1": "Ligue 1", "DED": "Eredivisie", "PPL": "Primeira Liga", "ELC": "Championship",
    "BSA": "Brasileirão", "WC": "World Cup", "EC": "European Championship",
}


def _approx_minute(kickoff: datetime | None, status: str) -> int:
    """The free plan may not send the minute; estimate it from kickoff (15-minute half-time break)."""
    if status != "LIVE" or not kickoff:
        return 45 if status == "HT" else 90 if status == "FT" else 0
    elapsed = int((datetime.now(timezone.utc) - kickoff).total_seconds() // 60)
    return max(1, min(90, elapsed if elapsed <= 45 else elapsed - 15))


def to_snapshot(m: dict) -> MatchSnapshot | None:
    try:
        comp = m.get("competition") or {}
        home, away = m["homeTeam"], m["awayTeam"]
        status = STATUS.get(m.get("status", ""), "NS")
        kickoff = datetime.fromisoformat(m["utcDate"].replace("Z", "+00:00")) if m.get("utcDate") else None
        full = (m.get("score") or {}).get("fullTime") or {}
        return MatchSnapshot(
            id=f"fd-{m['id']}",
            league=comp.get("name") or COMPETITION_NAMES.get(comp.get("code", ""), "Football"),
            competition_code=comp.get("code"),
            matchday=m.get("matchday"),
            home=home.get("shortName") or home.get("name") or "TBD",
            away=away.get("shortName") or away.get("name") or "TBD",
            home_score=full.get("home") or 0,
            away_score=full.get("away") or 0,
            status=status,
            minute=m.get("minute") or _approx_minute(kickoff, status),
            kickoff=kickoff,
        )
    except (KeyError, TypeError, ValueError):
        log.warning("skipping malformed match %s", m.get("id"))
        return None


class FootballDataOrgProvider:
    name = "football_data_org"
    min_poll_seconds = 30.0  # stay well under 10 calls/minute

    def __init__(self, api_key: str, competitions: list[str], base_url: str = BASE_URL) -> None:
        if not api_key:
            raise ValueError("FOOTBALL_DATA_ORG_KEY is required when DATA_PROVIDER=football_data_org")
        self.competitions = competitions
        self._client = httpx.AsyncClient(base_url=base_url, headers={"X-Auth-Token": api_key}, timeout=15)

    async def _get(self, path: str, **params) -> list[dict]:
        r = await self._client.get(path, params=params)
        if r.status_code == 429:
            raise RuntimeError("football-data.org rate limit hit (10 calls/min on the free plan)")
        r.raise_for_status()
        return r.json().get("matches", [])

    def _keep(self, snap: MatchSnapshot | None) -> bool:
        return snap is not None and (not self.competitions or snap.competition_code in self.competitions)

    async def live_matches(self) -> list[MatchSnapshot]:
        """One call: today's matches in every competition on the plan (scheduled, live and finished)."""
        snaps = [to_snapshot(m) for m in await self._get("/matches")]
        return [s for s in snaps if self._keep(s)]

    async def fixtures(self, days_ahead: int) -> list[MatchSnapshot]:
        """One call per competition, spaced out to respect the rate limit."""
        today = date.today()
        out: list[MatchSnapshot] = []
        for i, code in enumerate(self.competitions):
            if i:
                await asyncio.sleep(7)
            try:
                matches = await self._get(f"/competitions/{code}/matches", dateFrom=(today - timedelta(days=1)).isoformat(),
                                          dateTo=(today + timedelta(days=days_ahead)).isoformat())
            except Exception:
                log.exception("fixtures for %s failed", code)
                continue
            out.extend(s for s in (to_snapshot(m) for m in matches) if s)
        return out

    async def match_detail(self, match_id: str) -> MatchSnapshot | None:
        return None  # stats and events aren't on the free plan

    async def close(self) -> None:
        await self._client.aclose()