"""Polls the data provider and pushes changes to subscribers.

One poller per deployment calls the API; fans never hit the provider directly.
"""

import asyncio
import logging

from sqlalchemy.ext.asyncio import async_sessionmaker

from ..models import Match
from ..providers.base import DataProvider
from ..realtime import Broadcaster
from ..schemas import MatchOut, MatchSnapshot
from . import win_prob

log = logging.getLogger("terrace.ingestion")

LIVE_CHANNEL = "matches:live"
MATCH_PREFIX = "match:"


def match_channel(match_id: str) -> str:
    return f"{MATCH_PREFIX}{match_id}"


def _merge(existing: MatchSnapshot, detail: MatchSnapshot | None) -> MatchSnapshot:
    if detail is None:
        return existing
    existing.stats = detail.stats or existing.stats
    existing.events = detail.events or existing.events
    return existing


async def upsert_snapshot(sessionmaker: async_sessionmaker, snap: MatchSnapshot) -> tuple[Match, bool]:
    """Store a snapshot; returns (row, changed)."""
    async with sessionmaker() as db:
        row = await db.get(Match, snap.id)
        if row is None:
            row = Match(id=snap.id, league=snap.league, home=snap.home, away=snap.away,
                        stats={}, events=[], win_prob={}, win_prob_history=[])
            db.add(row)

        new_stats = snap.stats or row.stats or {}
        new_events = [e.model_dump() for e in snap.events] if snap.events else (row.events or [])
        changed = (
            row.home_score != snap.home_score or row.away_score != snap.away_score
            or row.minute != snap.minute or row.status != snap.status
            or row.stats != new_stats or row.events != new_events
            or row.kickoff != snap.kickoff or row.competition_code != snap.competition_code
        )
        if not changed:
            return row, False

        prob = win_prob.estimate(snap.home_score, snap.away_score, snap.minute,
                                 new_stats.get("xg"), snap.status)
        history = list(row.win_prob_history or [])
        if history and snap.minute < history[-1]["minute"]:  # a replayed/restarted fixture
            history, new_events = [], [e.model_dump() for e in snap.events]
        if not history or history[-1]["minute"] != snap.minute:
            history.append({"minute": snap.minute, **prob.model_dump()})

        row.home_score, row.away_score = snap.home_score, snap.away_score
        row.minute, row.status, row.kickoff = snap.minute, snap.status, snap.kickoff
        row.league, row.home, row.away = snap.league, snap.home, snap.away
        row.competition_code, row.matchday = snap.competition_code, snap.matchday
        row.stats, row.events = new_stats, new_events
        row.win_prob, row.win_prob_history = prob.model_dump(), history[-120:]
        await db.commit()
        await db.refresh(row)
        return row, True


async def poll_once(provider: DataProvider, sessionmaker: async_sessionmaker, bus: Broadcaster) -> int:
    snaps = await provider.live_matches()
    watched = bus.watched(MATCH_PREFIX)
    updated = 0
    for snap in snaps:
        # Mock provider has stats in the cheap call; real APIs need a detail call.
        if not snap.stats and snap.id in watched:
            try:
                snap = _merge(snap, await provider.match_detail(snap.id))
            except Exception:  # keep the score flowing even if detail fails
                log.exception("detail fetch failed for %s", snap.id)
        row, changed = await upsert_snapshot(sessionmaker, snap)
        if changed:
            updated += 1
            payload = {"type": "match_update", "match": MatchOut.model_validate(row).model_dump(mode="json")}
            await bus.publish(match_channel(row.id), payload)
            await bus.publish(LIVE_CHANNEL, payload)
    return updated


async def sync_fixtures(provider: DataProvider, sessionmaker: async_sessionmaker, bus: Broadcaster, days: int) -> int:
    """Load upcoming fixtures (and yesterday's results). Live polling keeps today's games fresh."""
    changed = 0
    for snap in await provider.fixtures(days):
        row, did_change = await upsert_snapshot(sessionmaker, snap)
        if did_change:
            changed += 1
            await bus.publish(match_channel(row.id), {"type": "match_update",
                                                      "match": MatchOut.model_validate(row).model_dump(mode="json")})
    return changed


async def run_fixtures_forever(provider: DataProvider, sessionmaker: async_sessionmaker, bus: Broadcaster,
                               days: int, minutes: float) -> None:
    while True:
        try:
            n = await sync_fixtures(provider, sessionmaker, bus, days)
            log.info("fixtures synced, %d changed", n)
        except asyncio.CancelledError:
            raise
        except Exception:
            log.exception("fixture sync failed")
        await asyncio.sleep(minutes * 60)


async def run_forever(provider: DataProvider, sessionmaker: async_sessionmaker, bus: Broadcaster,
                      interval: float) -> None:
    backoff = interval
    while True:
        try:
            n = await poll_once(provider, sessionmaker, bus)
            log.debug("poll ok, %d matches changed", n)
            backoff = interval
        except asyncio.CancelledError:
            raise
        except Exception:
            log.exception("poll failed; backing off")
            backoff = min(backoff * 2, 300)
        await asyncio.sleep(backoff)
