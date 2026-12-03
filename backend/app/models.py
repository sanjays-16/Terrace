from datetime import datetime, timezone

from datetime import date

from sqlalchemy import JSON, Date, DateTime, Float, ForeignKey, Integer, SmallInteger, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(24), unique=True, index=True)
    # Every sign-in method is optional; an account has at least one of them.
    email: Mapped[str | None] = mapped_column(String(254), unique=True, index=True, nullable=True)
    password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(20), unique=True, index=True, nullable=True)  # E.164
    google_sub: Mapped[str | None] = mapped_column(String(64), unique=True, index=True, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class PhoneCode(Base):
    """One-time SMS codes. Only a keyed hash of the code is stored."""

    __tablename__ = "phone_codes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    phone: Mapped[str] = mapped_column(String(20), index=True)
    code_hash: Mapped[str] = mapped_column(String(64))
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    used: Mapped[bool] = mapped_column(default=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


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


class Tactic(Base):
    """A tactics board: formation, player positions and arrows, plus a write-up."""

    __tablename__ = "tactics"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    author: Mapped[str] = mapped_column(String(24))
    title: Mapped[str] = mapped_column(String(140))
    description: Mapped[str] = mapped_column(Text, default="")
    lang: Mapped[str] = mapped_column(String(8), default="en")
    formation: Mapped[str] = mapped_column(String(16), index=True)  # home side, e.g. "4-3-3"
    board: Mapped[dict] = mapped_column(JSON)  # players + arrows, validated by schemas.Board
    parent_id: Mapped[int | None] = mapped_column(ForeignKey("tactics.id", ondelete="SET NULL"), nullable=True)
    likes: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class TacticLike(Base):
    __tablename__ = "tactic_likes"
    __table_args__ = (UniqueConstraint("user_id", "tactic_id", name="uq_like_user_tactic"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    tactic_id: Mapped[int] = mapped_column(ForeignKey("tactics.id", ondelete="CASCADE"), index=True)


class TacticComment(Base):
    __tablename__ = "tactic_comments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tactic_id: Mapped[int] = mapped_column(ForeignKey("tactics.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    author: Mapped[str] = mapped_column(String(24))
    text: Mapped[str] = mapped_column(Text)
    lang: Mapped[str] = mapped_column(String(8), default="en")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class HistoricalMatch(Base):
    """Finished matches imported from football-data.co.uk (results since 1993, stats since ~2000)."""

    __tablename__ = "historical_matches"
    __table_args__ = (UniqueConstraint("league_code", "date", "home", "away", name="uq_hist_match"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    league_code: Mapped[str] = mapped_column(String(8), index=True)  # E0, D1, SP1, ...
    season: Mapped[str] = mapped_column(String(9), index=True)  # "2023-24"
    date: Mapped[date] = mapped_column(Date, index=True)
    home: Mapped[str] = mapped_column(String(80), index=True)
    away: Mapped[str] = mapped_column(String(80), index=True)
    home_goals: Mapped[int] = mapped_column(SmallInteger)
    away_goals: Mapped[int] = mapped_column(SmallInteger)
    result: Mapped[str] = mapped_column(String(1))  # H, D, A
    ht_home_goals: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    ht_away_goals: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    home_shots: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    away_shots: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    home_shots_on_target: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    away_shots_on_target: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    home_corners: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    away_corners: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    home_fouls: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    away_fouls: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    home_yellow: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    away_yellow: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    home_red: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    away_red: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    referee: Mapped[str | None] = mapped_column(String(80), nullable=True)