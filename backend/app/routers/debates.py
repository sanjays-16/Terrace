from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_db
from ..models import Debate, DebateVote, User
from ..schemas import DebateOut, VoteIn
from ..security import current_user, current_user_optional

router = APIRouter(prefix="/api/debates", tags=["debates"])


def _out(d: Debate, my_vote: str | None) -> DebateOut:
    return DebateOut.model_validate(d).model_copy(update={"my_vote": my_vote})


@router.get("", response_model=list[DebateOut])
async def list_debates(league: str | None = None, db: AsyncSession = Depends(get_db),
                       user: User | None = Depends(current_user_optional)):
    q = select(Debate).order_by((Debate.votes_a + Debate.votes_b).desc())
    if league and league.lower() != "all":
        q = q.where(Debate.league == league)
    debates = list(await db.scalars(q.limit(50)))

    mine: dict[int, str] = {}
    if user and debates:
        rows = await db.scalars(select(DebateVote).where(DebateVote.user_id == user.id,
                                                         DebateVote.debate_id.in_([d.id for d in debates])))
        mine = {v.debate_id: v.side for v in rows}
    return [_out(d, mine.get(d.id)) for d in debates]


def _counter(side: str):
    return Debate.votes_a if side == "a" else Debate.votes_b


@router.post("/{debate_id}/vote", response_model=DebateOut)
async def vote(debate_id: int, body: VoteIn, db: AsyncSession = Depends(get_db), user: User = Depends(current_user)):
    """One vote per user. Voting the other side switches your vote; the same side again is a no-op."""
    if not await db.get(Debate, debate_id):
        raise HTTPException(404, "Debate not found")

    existing = await db.scalar(select(DebateVote).where(DebateVote.user_id == user.id, DebateVote.debate_id == debate_id))
    if existing is None:
        db.add(DebateVote(user_id=user.id, debate_id=debate_id, side=body.side))
        col = _counter(body.side)
        await db.execute(update(Debate).where(Debate.id == debate_id).values({col: col + 1}))
    elif existing.side != body.side:
        old, new = _counter(existing.side), _counter(body.side)
        existing.side = body.side
        await db.execute(update(Debate).where(Debate.id == debate_id).values({old: old - 1, new: new + 1}))
    try:
        await db.commit()
    except IntegrityError:  # double-click raced with itself; the first vote already counted
        await db.rollback()

    row = await db.get(Debate, debate_id)
    await db.refresh(row)
    mine = await db.scalar(select(DebateVote.side).where(DebateVote.user_id == user.id, DebateVote.debate_id == debate_id))
    return _out(row, mine)