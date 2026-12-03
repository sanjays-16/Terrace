"""Communities, posts, votes and threaded comments."""

import math
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_db
from ..models import (
    Community, CommentVote, Match, Membership, Post, PostComment, PostVote, Tactic, User,
)
from ..schemas import (
    CommunityIn, CommunityOut, EmbeddedMatch, PostCommentIn, PostCommentOut, PostEdit, PostIn, PostOut, TacticOut,
    VoteValueIn,
)
from ..security import current_user, current_user_optional

router = APIRouter(prefix="/api", tags=["forum"])

EPOCH = 1134028003  # Reddit's epoch constant; any fixed point works
POSTS_PER_HOUR = 10
COMMENTS_PER_10_MIN = 30
COMMUNITIES_PER_DAY = 3
DELETED = "[deleted]"
TOP_WINDOWS = {"day": 1, "week": 7, "month": 30, "year": 365}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def hot_score(score: int, created: datetime) -> float:
    """Reddit's 'hot': log of the score plus a time bonus, so 10x the votes ≈ 12.5 hours newer."""
    order = math.log10(max(abs(score), 1))
    sign = 1 if score > 0 else -1 if score < 0 else 0
    return round(sign * order + (_aware(created).timestamp() - EPOCH) / 45000, 7)


async def _recent_count(db: AsyncSession, model, user_id: int, since: timedelta) -> int:
    return await db.scalar(select(func.count()).select_from(model)
                           .where(model.user_id == user_id, model.created_at > _now() - since)) or 0


# ---- communities -------------------------------------------------------------

async def _joined_ids(db: AsyncSession, user: User | None) -> set[int]:
    if not user:
        return set()
    return set(await db.scalars(select(Membership.community_id).where(Membership.user_id == user.id)))


async def _community(db: AsyncSession, slug: str) -> Community:
    c = await db.scalar(select(Community).where(Community.slug == slug.lower()))
    if not c:
        raise HTTPException(404, "Community not found")
    return c


@router.get("/communities", response_model=list[CommunityOut])
async def list_communities(q: str | None = None, kind: str | None = None, db: AsyncSession = Depends(get_db),
                           user: User | None = Depends(current_user_optional)):
    stmt = select(Community).order_by(Community.member_count.desc(), Community.name)
    if kind:
        stmt = stmt.where(Community.kind == kind)
    if q:
        like = f"%{q.strip().lower()}%"
        stmt = stmt.where(func.lower(Community.name).like(like) | Community.slug.like(like))
    joined = await _joined_ids(db, user)
    return [CommunityOut.model_validate(c).model_copy(update={"joined": c.id in joined})
            for c in await db.scalars(stmt.limit(100))]


@router.post("/communities", response_model=CommunityOut, status_code=status.HTTP_201_CREATED)
async def create_community(body: CommunityIn, db: AsyncSession = Depends(get_db), user: User = Depends(current_user)):
    made_today = await db.scalar(select(func.count()).select_from(Community).where(
        Community.created_by == user.id, Community.created_at > _now() - timedelta(days=1))) or 0
    if made_today >= COMMUNITIES_PER_DAY:
        raise HTTPException(429, "You can create up to 3 communities a day")
    c = Community(slug=body.slug, name=body.name.strip(), description=body.description.strip(), kind="topic",
                  created_by=user.id, member_count=1)
    db.add(c)
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, {"field": "slug", "message": "That community name is taken"})
    db.add(Membership(user_id=user.id, community_id=c.id))
    await db.commit()
    await db.refresh(c)
    return CommunityOut.model_validate(c).model_copy(update={"joined": True})


@router.get("/communities/{slug}", response_model=CommunityOut)
async def get_community(slug: str, db: AsyncSession = Depends(get_db), user: User | None = Depends(current_user_optional)):
    c = await _community(db, slug)
    return CommunityOut.model_validate(c).model_copy(update={"joined": c.id in await _joined_ids(db, user)})


@router.post("/communities/{slug}/join", response_model=CommunityOut)
async def join(slug: str, db: AsyncSession = Depends(get_db), user: User = Depends(current_user)):
    c = await _community(db, slug)
    db.add(Membership(user_id=user.id, community_id=c.id))
    try:
        await db.flush()
        await db.execute(update(Community).where(Community.id == c.id).values(member_count=Community.member_count + 1))
        await db.commit()
    except IntegrityError:  # already a member
        await db.rollback()
    await db.refresh(c)
    return CommunityOut.model_validate(c).model_copy(update={"joined": True})


@router.delete("/communities/{slug}/join", response_model=CommunityOut)
async def leave(slug: str, db: AsyncSession = Depends(get_db), user: User = Depends(current_user)):
    c = await _community(db, slug)
    m = await db.scalar(select(Membership).where(Membership.user_id == user.id, Membership.community_id == c.id))
    if m:
        await db.delete(m)
        await db.execute(update(Community).where(Community.id == c.id).values(member_count=Community.member_count - 1))
        await db.commit()
        await db.refresh(c)
    return CommunityOut.model_validate(c).model_copy(update={"joined": False})


# ---- posts ---------------------------------------------------------------------

async def _post_out(db: AsyncSession, posts: list[Post], user: User | None) -> list[PostOut]:
    if not posts:
        return []
    comms = {c.id: c for c in await db.scalars(select(Community).where(Community.id.in_({p.community_id for p in posts})))}
    tactic_ids = {p.tactic_id for p in posts if p.tactic_id}
    tactics = {t.id: t for t in await db.scalars(select(Tactic).where(Tactic.id.in_(tactic_ids)))} if tactic_ids else {}
    match_ids = {p.match_id for p in posts if p.match_id}
    matches = {m.id: m for m in await db.scalars(select(Match).where(Match.id.in_(match_ids)))} if match_ids else {}
    votes: dict[int, int] = {}
    if user:
        votes = dict((await db.execute(select(PostVote.post_id, PostVote.value).where(
            PostVote.user_id == user.id, PostVote.post_id.in_([p.id for p in posts])))).all())
    out = []
    for p in posts:
        c = comms.get(p.community_id)
        o = PostOut.model_validate(p).model_copy(update={
            "community": c.slug if c else "", "community_name": c.name if c else "", "community_color": c.color if c else "#c8f03c",
            "my_vote": votes.get(p.id, 0),
            "tactic": TacticOut.model_validate(tactics[p.tactic_id]) if p.tactic_id in tactics else None,
            "match": EmbeddedMatch.model_validate(matches[p.match_id], from_attributes=True) if p.match_id in matches else None,
        })
        if p.deleted:
            o = o.model_copy(update={"author": DELETED, "body": "", "link_url": None, "tactic": None, "match": None})
        out.append(o)
    return out


@router.get("/posts", response_model=list[PostOut])
async def list_posts(
    community: str | None = None,
    match: str | None = None,
    feed: bool = False,
    sort: Literal["hot", "new", "top"] = "hot",
    t: Literal["day", "week", "month", "year", "all"] = "week",
    offset: int = Query(0, ge=0, le=5000),
    limit: int = Query(25, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
    user: User | None = Depends(current_user_optional),
):
    """`feed=true`: posts from the communities you joined (everything if you joined none)."""
    stmt = select(Post).where(Post.deleted.is_(False))
    if match:
        stmt = stmt.where(Post.match_id == match)
    if community:
        stmt = stmt.where(Post.community_id == (await _community(db, community)).id)
    elif feed and user:
        joined = await _joined_ids(db, user)
        if joined:
            stmt = stmt.where(Post.community_id.in_(joined))
    if sort == "new":
        stmt = stmt.order_by(Post.created_at.desc())
    elif sort == "top":
        if t != "all":
            stmt = stmt.where(Post.created_at > _now() - timedelta(days=TOP_WINDOWS[t]))
        stmt = stmt.order_by(Post.score.desc(), Post.created_at.desc())
    else:
        stmt = stmt.order_by(Post.hot.desc())
    posts = list(await db.scalars(stmt.offset(offset).limit(limit)))
    return await _post_out(db, posts, user)


@router.post("/posts", response_model=PostOut, status_code=status.HTTP_201_CREATED)
async def create_post(body: PostIn, db: AsyncSession = Depends(get_db), user: User = Depends(current_user)):
    if await _recent_count(db, Post, user.id, timedelta(hours=1)) >= POSTS_PER_HOUR:
        raise HTTPException(429, "You're posting too fast. Try again in a bit.")
    c = await _community(db, body.community)
    if body.kind == "tactic" and not await db.get(Tactic, body.tactic_id):
        raise HTTPException(422, "That tactics board doesn't exist")
    if body.kind == "match" and not await db.get(Match, body.match_id):
        raise HTTPException(422, "That match doesn't exist")
    now = _now()
    p = Post(community_id=c.id, user_id=user.id, author=user.username, kind=body.kind, title=body.title.strip(),
             body=body.body.strip(), lang=body.lang, created_at=now, score=1, hot=hot_score(1, now),
             link_url=body.link_url if body.kind == "link" else None,
             tactic_id=body.tactic_id if body.kind == "tactic" else None,
             match_id=body.match_id if body.kind == "match" else None)
    db.add(p)
    await db.flush()
    db.add(PostVote(user_id=user.id, post_id=p.id, value=1))
    await db.execute(update(Community).where(Community.id == c.id).values(post_count=Community.post_count + 1))
    await db.commit()
    await db.refresh(p)
    return (await _post_out(db, [p], user))[0]


async def _own_post(db: AsyncSession, post_id: int, user: User) -> Post:
    p = await db.get(Post, post_id)
    if not p or p.deleted:
        raise HTTPException(404, "Post not found")
    if p.user_id != user.id:
        raise HTTPException(403, "You can only change your own posts")
    return p


@router.get("/posts/{post_id}", response_model=PostOut)
async def get_post(post_id: int, db: AsyncSession = Depends(get_db), user: User | None = Depends(current_user_optional)):
    p = await db.get(Post, post_id)
    if not p:
        raise HTTPException(404, "Post not found")
    return (await _post_out(db, [p], user))[0]


@router.patch("/posts/{post_id}", response_model=PostOut)
async def edit_post(post_id: int, body: PostEdit, db: AsyncSession = Depends(get_db), user: User = Depends(current_user)):
    p = await _own_post(db, post_id, user)
    p.body, p.edited_at = body.body.strip(), _now()
    await db.commit()
    await db.refresh(p)
    return (await _post_out(db, [p], user))[0]


@router.delete("/posts/{post_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_post(post_id: int, db: AsyncSession = Depends(get_db), user: User = Depends(current_user)):
    p = await _own_post(db, post_id, user)
    p.deleted = True  # soft delete: replies stay readable
    await db.execute(update(Community).where(Community.id == p.community_id).values(post_count=Community.post_count - 1))
    await db.commit()


async def _apply_vote(db: AsyncSession, vote_model, key: str, target_id: int, user_id: int, value: int) -> int:
    """Set the user's vote to value (-1, 0, +1). Returns how much the score changes."""
    existing = await db.scalar(select(vote_model).where(vote_model.user_id == user_id, getattr(vote_model, key) == target_id))
    old = existing.value if existing else 0
    if value == old:
        return 0
    if existing and value == 0:
        await db.delete(existing)
    elif existing:
        existing.value = value
    else:
        db.add(vote_model(user_id=user_id, value=value, **{key: target_id}))
    return value - old


@router.post("/posts/{post_id}/vote", response_model=PostOut)
async def vote_post(post_id: int, body: VoteValueIn, db: AsyncSession = Depends(get_db), user: User = Depends(current_user)):
    p = await db.get(Post, post_id)
    if not p or p.deleted:
        raise HTTPException(404, "Post not found")
    delta = await _apply_vote(db, PostVote, "post_id", post_id, user.id, body.value)
    if delta:
        await db.execute(update(Post).where(Post.id == post_id).values(score=Post.score + delta))
        await db.flush()
        await db.refresh(p)
        p.hot = hot_score(p.score, p.created_at)
    try:
        await db.commit()
    except IntegrityError:  # two clicks raced; the first one counted
        await db.rollback()
    await db.refresh(p)
    return (await _post_out(db, [p], user))[0]


# ---- comments --------------------------------------------------------------------

def _comment_out(c: PostComment, my_vote: int = 0) -> PostCommentOut:
    o = PostCommentOut.model_validate(c).model_copy(update={"my_vote": my_vote})
    return o.model_copy(update={"author": DELETED, "text": ""}) if c.deleted else o


@router.get("/posts/{post_id}/comments", response_model=list[PostCommentOut])
async def list_comments(post_id: int, sort: Literal["top", "new", "old"] = "top", db: AsyncSession = Depends(get_db),
                        user: User | None = Depends(current_user_optional)):
    """Flat list; the client builds the tree from parent_id. Siblings come in the requested order."""
    order = {"top": (PostComment.score.desc(), PostComment.created_at), "new": (PostComment.created_at.desc(),),
             "old": (PostComment.created_at,)}[sort]
    rows = list(await db.scalars(select(PostComment).where(PostComment.post_id == post_id).order_by(*order).limit(1000)))
    votes: dict[int, int] = {}
    if user and rows:
        votes = dict((await db.execute(select(CommentVote.comment_id, CommentVote.value).where(
            CommentVote.user_id == user.id, CommentVote.comment_id.in_([c.id for c in rows])))).all())
    return [_comment_out(c, votes.get(c.id, 0)) for c in rows]


@router.post("/posts/{post_id}/comments", response_model=PostCommentOut, status_code=status.HTTP_201_CREATED)
async def add_comment(post_id: int, body: PostCommentIn, db: AsyncSession = Depends(get_db), user: User = Depends(current_user)):
    p = await db.get(Post, post_id)
    if not p or p.deleted:
        raise HTTPException(404, "Post not found")
    if body.parent_id is not None:
        parent = await db.get(PostComment, body.parent_id)
        if not parent or parent.post_id != post_id:
            raise HTTPException(422, "You can only reply to a comment on the same post")
    if await _recent_count(db, PostComment, user.id, timedelta(minutes=10)) >= COMMENTS_PER_10_MIN:
        raise HTTPException(429, "You're commenting too fast. Take a breath.")
    c = PostComment(post_id=post_id, parent_id=body.parent_id, user_id=user.id, author=user.username,
                    text=body.text.strip(), lang=body.lang, score=1)
    db.add(c)
    await db.flush()
    db.add(CommentVote(user_id=user.id, comment_id=c.id, value=1))
    await db.execute(update(Post).where(Post.id == post_id).values(comment_count=Post.comment_count + 1))
    await db.commit()
    await db.refresh(c)
    return _comment_out(c, 1)


async def _own_comment(db: AsyncSession, comment_id: int, user: User) -> PostComment:
    c = await db.get(PostComment, comment_id)
    if not c or c.deleted:
        raise HTTPException(404, "Comment not found")
    if c.user_id != user.id:
        raise HTTPException(403, "You can only change your own comments")
    return c


@router.patch("/comments/{comment_id}", response_model=PostCommentOut)
async def edit_comment(comment_id: int, body: PostCommentIn, db: AsyncSession = Depends(get_db), user: User = Depends(current_user)):
    c = await _own_comment(db, comment_id, user)
    c.text, c.edited_at = body.text.strip(), _now()
    await db.commit()
    await db.refresh(c)
    return _comment_out(c, 0)


@router.delete("/comments/{comment_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_comment(comment_id: int, db: AsyncSession = Depends(get_db), user: User = Depends(current_user)):
    c = await _own_comment(db, comment_id, user)
    c.deleted = True  # keep the row so replies underneath stay in place
    await db.execute(update(Post).where(Post.id == c.post_id).values(comment_count=Post.comment_count - 1))
    await db.commit()


@router.post("/comments/{comment_id}/vote", response_model=PostCommentOut)
async def vote_comment(comment_id: int, body: VoteValueIn, db: AsyncSession = Depends(get_db), user: User = Depends(current_user)):
    c = await db.get(PostComment, comment_id)
    if not c or c.deleted:
        raise HTTPException(404, "Comment not found")
    delta = await _apply_vote(db, CommentVote, "comment_id", comment_id, user.id, body.value)
    if delta:
        await db.execute(update(PostComment).where(PostComment.id == comment_id).values(score=PostComment.score + delta))
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
    await db.refresh(c)
    return _comment_out(c, body.value)