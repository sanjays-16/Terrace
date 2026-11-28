from datetime import datetime, timezone

from sqlalchemy import JSON, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(24), unique=True, index=True)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Match(Base):
    __tablename__ = "matches"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    league: Mapped[str] = mapped_column(String(120))
    home: Mapped[str] = mapped_column(String(120))
    away: Mapped[str] = mapped_column(String(120))
    home_score: Mapped[int] = mapped_column(Integer, default=0)
    away_score: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(8), default="NS")  # NS, LIVE, HT, FT
    minute: Mapped[int] = mapped_column(Integer, default=0)
    kickoff: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # {"possession": [48, 52], "xg": [1.84, 0.71], "shots": [13, 9], ...}
    stats: Mapped[dict] = mapped_column(JSON, default=dict)
    # [{"minute": 23, "type": "goal", "team": "home", "player": "Wirtz"}]
    events: Mapped[list] = mapped_column(JSON, default=list)
    win_prob: Mapped[dict] = mapped_column(JSON, default=dict)  # {"home": .7, "draw": .2, "away": .1}
    win_prob_history: Mapped[list] = mapped_column(JSON, default=list)  # [{"minute": 10, "home": ...}]
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class Debate(Base):
    __tablename__ = "debates"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    league: Mapped[str] = mapped_column(String(120), index=True)
    title: Mapped[str] = mapped_column(String(300))
    author: Mapped[str] = mapped_column(String(80))
    side_a: Mapped[str] = mapped_column(String(120))
    side_b: Mapped[str] = mapped_column(String(120))
    votes_a: Mapped[int] = mapped_column(Integer, default=0)
    votes_b: Mapped[int] = mapped_column(Integer, default=0)
    replies: Mapped[int] = mapped_column(Integer, default=0)
    bot_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    lang: Mapped[str] = mapped_column(String(8), default="en")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class DebateVote(Base):
    """One row per user per debate, so each person votes once (and can switch sides)."""

    __tablename__ = "debate_votes"
    __table_args__ = (UniqueConstraint("user_id", "debate_id", name="uq_vote_user_debate"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    debate_id: Mapped[int] = mapped_column(ForeignKey("debates.id", ondelete="CASCADE"), index=True)
    side: Mapped[str] = mapped_column(String(1))  # "a" or "b"
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Comment(Base):
    __tablename__ = "comments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    match_id: Mapped[str] = mapped_column(String(64), index=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    author: Mapped[str] = mapped_column(String(80))
    text: Mapped[str] = mapped_column(Text)
    lang: Mapped[str] = mapped_column(String(8), default="en")
    is_bot: Mapped[bool] = mapped_column(default=False)
    sentiment: Mapped[float] = mapped_column(Float, default=0.0)  # -1 .. 1
    match_minute: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class TranslationCache(Base):
    __tablename__ = "translation_cache"
    __table_args__ = (UniqueConstraint("text_hash", "target", name="uq_translation"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    text_hash: Mapped[str] = mapped_column(String(64), index=True)
    target: Mapped[str] = mapped_column(String(8))
    translated: Mapped[str] = mapped_column(Text)
    provider: Mapped[str] = mapped_column(String(20))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)