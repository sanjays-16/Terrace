from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_db
from ..models import Debate
from ..schemas import DebateOut, VoteIn

router = APIRouter(prefix="/api/debates", tags=["debates"])


@router.get("", response_model=list[DebateOut])
async def list_debates(league: str | None = None, db: AsyncSession = Depends(get_db)):
    q = select(Debate).order_by((Debate.votes_a + Debate.votes_b).desc())
    if league and league.lower() != "all":
        q = q.where(Debate.league == league)
    return list(await db.scalars(q.limit(50)))


@router.post("/{debate_id}/vote", response_model=DebateOut)
async def vote(debate_id: int, body: VoteIn, db: AsyncSession = Depends(get_db)):
    # Atomic increment in SQL, so simultaneous votes are never lost.
    # TODO(auth): one vote per user once accounts exist.
    col = Debate.votes_a if body.side == "a" else Debate.votes_b
    res = await db.execute(update(Debate).where(Debate.id == debate_id).values({col: col + 1}))
    if res.rowcount == 0:
        raise HTTPException(404, "Debate not found")
    await db.commit()
    row = await db.get(Debate, debate_id)
    await db.refresh(row)
    return row
