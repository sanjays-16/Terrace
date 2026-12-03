from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_db
from ..models import Match, Tactic, TacticComment, TacticLike, User
from ..schemas import TacticCommentIn, TacticCommentOut, TacticIn, TacticOut
from ..security import current_user, current_user_optional

router = APIRouter(prefix="/api/tactics", tags=["tactics"])


async def _hydrate(db: AsyncSession, rows: list[Tactic], user: User | None) -> list[TacticOut]:
    """Attach comment/remix counts, parent title and whether the viewer liked each board."""
    if not rows:
        return []
    ids = [t.id for t in rows]
    comments = dict((await db.execute(
        select(TacticComment.tactic_id, func.count()).where(TacticComment.tactic_id.in_(ids))
        .group_by(TacticComment.tactic_id))).all())
    remixes = dict((await db.execute(
        select(Tactic.parent_id, func.count()).where(Tactic.parent_id.in_(ids)).group_by(Tactic.parent_id))).all())
    parent_ids = {t.parent_id for t in rows if t.parent_id}
    parents = dict((await db.execute(select(Tactic.id, Tactic.title).where(Tactic.id.in_(parent_ids)))).all()) if parent_ids else {}
    liked: set[int] = set()
    if user:
        liked = set(await db.scalars(select(TacticLike.tactic_id).where(TacticLike.user_id == user.id,
                                                                       TacticLike.tactic_id.in_(ids))))
    return [
        TacticOut.model_validate(t).model_copy(update={
            "comments": comments.get(t.id, 0), "remixes": remixes.get(t.id, 0),
            "parent_title": parents.get(t.parent_id), "liked": t.id in liked,
        })
        for t in rows
    ]


@router.get("", response_model=list[TacticOut])
async def list_tactics(sort: Literal["new", "top"] = "new", formation: str | None = None, match: str | None = None, limit: int = 30,
                       db: AsyncSession = Depends(get_db), user: User | None = Depends(current_user_optional)):
    q = select(Tactic)
    if formation:
        q = q.where(Tactic.formation == formation)
    if match:
        q = q.where(Tactic.match_id == match)
    q = q.order_by(Tactic.likes.desc(), Tactic.created_at.desc()) if sort == "top" else q.order_by(Tactic.created_at.desc())
    rows = list(await db.scalars(q.limit(max(1, min(limit, 60)))))
    return await _hydrate(db, rows, user)


@router.get("/{tactic_id}", response_model=TacticOut)
async def get_tactic(tactic_id: int, db: AsyncSession = Depends(get_db), user: User | None = Depends(current_user_optional)):
    row = await db.get(Tactic, tactic_id)
    if not row:
        raise HTTPException(404, "Tactic not found")
    return (await _hydrate(db, [row], user))[0]


@router.get("/{tactic_id}/remixes", response_model=list[TacticOut])
async def list_remixes(tactic_id: int, db: AsyncSession = Depends(get_db), user: User | None = Depends(current_user_optional)):
    rows = list(await db.scalars(select(Tactic).where(Tactic.parent_id == tactic_id).order_by(Tactic.likes.desc()).limit(20)))
    return await _hydrate(db, rows, user)


@router.post("", response_model=TacticOut, status_code=status.HTTP_201_CREATED)
async def create_tactic(body: TacticIn, db: AsyncSession = Depends(get_db), user: User = Depends(current_user)):
    if body.parent_id is not None and not await db.get(Tactic, body.parent_id):
        raise HTTPException(422, "The board you remixed no longer exists")
    if body.match_id is not None and not await db.get(Match, body.match_id):
        raise HTTPException(422, "That match doesn't exist")
    row = Tactic(user_id=user.id, author=user.username, title=body.title.strip(), description=body.description.strip(),
                 lang=body.lang, formation=body.board.home_formation, board=body.board.model_dump(),
                 parent_id=body.parent_id, match_id=body.match_id)
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return (await _hydrate(db, [row], user))[0]


@router.delete("/{tactic_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_tactic(tactic_id: int, db: AsyncSession = Depends(get_db), user: User = Depends(current_user)):
    row = await db.get(Tactic, tactic_id)
    if not row:
        raise HTTPException(404, "Tactic not found")
    if row.user_id != user.id:
        raise HTTPException(403, "You can only delete your own boards")
    # Remixes keep working: their parent link is cleared instead of deleting them.
    await db.execute(update(Tactic).where(Tactic.parent_id == tactic_id).values(parent_id=None))
    await db.execute(delete(TacticComment).where(TacticComment.tactic_id == tactic_id))
    await db.execute(delete(TacticLike).where(TacticLike.tactic_id == tactic_id))
    await db.delete(row)
    await db.commit()


@router.post("/{tactic_id}/like", response_model=TacticOut)
async def toggle_like(tactic_id: int, db: AsyncSession = Depends(get_db), user: User = Depends(current_user)):
    if not await db.get(Tactic, tactic_id):
        raise HTTPException(404, "Tactic not found")
    existing = await db.scalar(select(TacticLike).where(TacticLike.user_id == user.id, TacticLike.tactic_id == tactic_id))
    if existing:
        await db.delete(existing)
        await db.execute(update(Tactic).where(Tactic.id == tactic_id).values(likes=Tactic.likes - 1))
    else:
        db.add(TacticLike(user_id=user.id, tactic_id=tactic_id))
        await db.execute(update(Tactic).where(Tactic.id == tactic_id).values(likes=Tactic.likes + 1))
    try:
        await db.commit()
    except IntegrityError:  # double click: the first request already liked it
        await db.rollback()
    row = await db.get(Tactic, tactic_id)
    await db.refresh(row)
    return (await _hydrate(db, [row], user))[0]


@router.get("/{tactic_id}/comments", response_model=list[TacticCommentOut])
async def list_comments(tactic_id: int, db: AsyncSession = Depends(get_db)):
    rows = await db.scalars(select(TacticComment).where(TacticComment.tactic_id == tactic_id)
                            .order_by(TacticComment.id).limit(300))
    return list(rows)


@router.post("/{tactic_id}/comments", response_model=TacticCommentOut, status_code=status.HTTP_201_CREATED)
async def add_comment(tactic_id: int, body: TacticCommentIn, db: AsyncSession = Depends(get_db),
                      user: User = Depends(current_user)):
    if not await db.get(Tactic, tactic_id):
        raise HTTPException(404, "Tactic not found")
    row = TacticComment(tactic_id=tactic_id, user_id=user.id, author=user.username, text=body.text.strip(), lang=body.lang)
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return row