import asyncio
import contextlib
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_bus, get_db
from ..models import Comment, Match, MatchPrediction, User
from ..realtime import Broadcaster
from ..schemas import CommentIn, CommentOut, CompetitionOut, MatchOut, MoodBucket, PredictionIn, PredictionsOut
from ..security import current_user, current_user_optional
from ..services import sentiment, statbot
from ..services.ingestion import LIVE_CHANNEL, match_channel

router = APIRouter(tags=["matches"])


@router.get("/api/matches/live", response_model=list[MatchOut])
async def live_matches(db: AsyncSession = Depends(get_db)):
    rows = await db.scalars(select(Match).where(Match.status.in_(["LIVE", "HT"])).order_by(Match.league))
    return list(rows)


@router.get("/api/matches", response_model=list[MatchOut])
async def all_matches(db: AsyncSession = Depends(get_db)):
    rows = await db.scalars(select(Match).order_by(Match.updated_at.desc()).limit(50))
    return list(rows)


@router.get("/api/fixtures", response_model=list[MatchOut])
async def fixtures(competition: str | None = None, days_back: int = Query(1, ge=0, le=7),
                   days_ahead: int = Query(10, ge=0, le=30), db: AsyncSession = Depends(get_db)):
    """Recent results, live games and upcoming fixtures, in kickoff order."""
    now = datetime.now(timezone.utc)
    start = now.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=days_back)  # from the start of that day
    q = select(Match).where(or_(
        Match.status.in_(["LIVE", "HT"]),
        Match.kickoff.between(start, now + timedelta(days=days_ahead)),
    ))
    if competition:
        q = q.where(Match.competition_code == competition)
    return list(await db.scalars(q.order_by(Match.kickoff).limit(400)))


@router.get("/api/competitions/active", response_model=list[CompetitionOut])
async def active_competitions(db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(Match.competition_code, func.min(Match.league), func.count())
                             .where(Match.competition_code.is_not(None)).group_by(Match.competition_code))).all()
    order = ["PL", "CL", "BL1", "PD", "SA", "FL1", "DED", "PPL", "ELC", "BSA", "WC", "EC"]
    out = [CompetitionOut(code=c, name=n, matches=k) for c, n, k in rows]
    return sorted(out, key=lambda c: order.index(c.code) if c.code in order else 99)


def _predictions_open(m: Match) -> bool:
    return m.status == "NS" and (m.kickoff is None or m.kickoff > datetime.now(timezone.utc))


async def _prediction_counts(db: AsyncSession, m: Match, user: User | None) -> PredictionsOut:
    counts = dict((await db.execute(select(MatchPrediction.pick, func.count()).where(MatchPrediction.match_id == m.id)
                                    .group_by(MatchPrediction.pick))).all())
    mine = None
    if user:
        mine = await db.scalar(select(MatchPrediction.pick).where(MatchPrediction.match_id == m.id,
                                                                 MatchPrediction.user_id == user.id))
    h, d, a = counts.get("H", 0), counts.get("D", 0), counts.get("A", 0)
    return PredictionsOut(home=h, draw=d, away=a, total=h + d + a, mine=mine, open=_predictions_open(m))


@router.get("/api/matches/{match_id}/predictions", response_model=PredictionsOut)
async def get_predictions(match_id: str, db: AsyncSession = Depends(get_db), user: User | None = Depends(current_user_optional)):
    m = await db.get(Match, match_id)
    if not m:
        raise HTTPException(404, "Match not found")
    return await _prediction_counts(db, m, user)


@router.post("/api/matches/{match_id}/predict", response_model=PredictionsOut)
async def predict(match_id: str, body: PredictionIn, db: AsyncSession = Depends(get_db), user: User = Depends(current_user)):
    """Pick home / draw / away. You can change your mind until kickoff."""
    m = await db.get(Match, match_id)
    if not m:
        raise HTTPException(404, "Match not found")
    if not _predictions_open(m):
        raise HTTPException(409, "Predictions close at kickoff")
    row = await db.scalar(select(MatchPrediction).where(MatchPrediction.match_id == match_id, MatchPrediction.user_id == user.id))
    if row:
        row.pick = body.pick
    else:
        db.add(MatchPrediction(user_id=user.id, match_id=match_id, pick=body.pick))
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
    return await _prediction_counts(db, m, user)


@router.get("/api/matches/{match_id}", response_model=MatchOut)
async def get_match(match_id: str, db: AsyncSession = Depends(get_db)):
    row = await db.get(Match, match_id)
    if not row:
        raise HTTPException(404, "Match not found")
    return row


@router.get("/api/matches/{match_id}/comments", response_model=list[CommentOut])
async def list_comments(match_id: str, limit: int = 50, db: AsyncSession = Depends(get_db)):
    rows = await db.scalars(select(Comment).where(Comment.match_id == match_id)
                            .order_by(Comment.id.desc()).limit(min(limit, 200)))
    return list(reversed(list(rows)))


@router.post("/api/matches/{match_id}/comments", response_model=CommentOut, status_code=201)
async def post_comment(match_id: str, body: CommentIn, db: AsyncSession = Depends(get_db),
                       bus: Broadcaster = Depends(get_bus), user: User = Depends(current_user)):
    match = await db.get(Match, match_id)
    if not match:
        raise HTTPException(404, "Match not found")

    comment = Comment(match_id=match_id, user_id=user.id, author=user.username, text=body.text.strip(),
                      lang=body.lang, sentiment=sentiment.score(body.text), match_minute=match.minute)
    db.add(comment)
    await db.commit()
    await db.refresh(comment)
    await bus.publish(match_channel(match_id),
                      {"type": "comment", "comment": CommentOut.model_validate(comment).model_dump(mode="json")})

    if statbot.wants_statbot(body.text):
        text = None
        if statbot.wants_history(body.text):
            text = await statbot.history_answer(db, match.home, match.away)
        reply = Comment(match_id=match_id, author="StatBot", text=text or statbot.answer(match), lang="en",
                        is_bot=True, sentiment=0.0, match_minute=match.minute)
        db.add(reply)
        await db.commit()
        await db.refresh(reply)
        await bus.publish(match_channel(match_id),
                          {"type": "comment", "comment": CommentOut.model_validate(reply).model_dump(mode="json")})
    return comment


@router.get("/api/matches/{match_id}/mood", response_model=list[MoodBucket])
async def mood(match_id: str, bucket: int = 5, db: AsyncSession = Depends(get_db)):
    """Fan sentiment over the match, in N-minute buckets (powers the Sentiment Pulse)."""
    bucket = max(1, min(bucket, 15))
    rows = await db.scalars(select(Comment).where(Comment.match_id == match_id, Comment.is_bot.is_(False)))
    buckets: dict[int, list[float]] = {}
    for c in rows:
        buckets.setdefault(c.match_minute // bucket, []).append(c.sentiment)
    out = []
    for i in range(0, 90 // bucket + 1):
        vals = buckets.get(i, [])
        out.append(MoodBucket(start_minute=i * bucket, end_minute=i * bucket + bucket - 1,
                              comments=len(vals), sentiment=round(sum(vals) / len(vals), 3) if vals else 0.0))
    return out


async def _pump(ws: WebSocket, bus: Broadcaster, channel: str) -> None:
    async with bus.subscribe(channel) as stream:
        async for msg in stream:
            await ws.send_json(msg)


async def _serve_ws(ws: WebSocket, channel: str, first: dict | None) -> None:
    bus: Broadcaster = ws.app.state.bus
    await ws.accept()
    if first:
        await ws.send_json(first)
    pump = asyncio.create_task(_pump(ws, bus, channel))
    try:
        while True:  # we only read to notice disconnects (and answer pings)
            msg = await ws.receive_text()
            if msg == "ping":
                await ws.send_text("pong")
    except WebSocketDisconnect:
        pass
    finally:
        pump.cancel()
        with contextlib.suppress(asyncio.CancelledError, Exception):
            await pump


@router.websocket("/ws/matches/{match_id}")
async def match_socket(ws: WebSocket, match_id: str):
    async with ws.app.state.db.sessionmaker() as db:
        row = await db.get(Match, match_id)
        first = {"type": "match_update", "match": MatchOut.model_validate(row).model_dump(mode="json")} if row else None
    await _serve_ws(ws, match_channel(match_id), first)


@router.websocket("/ws/live")
async def live_socket(ws: WebSocket):
    """All live score changes, for the ticker and the home feed."""
    await _serve_ws(ws, LIVE_CHANNEL, None)