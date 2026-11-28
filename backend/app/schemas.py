from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class MatchEvent(BaseModel):
    minute: int
    type: Literal["goal", "yellow", "red", "sub", "var"]
    team: Literal["home", "away"]
    player: str | None = None
    detail: str | None = None


class MatchSnapshot(BaseModel):
    """What a data provider returns for one match. Provider-agnostic."""

    id: str
    league: str
    home: str
    away: str
    home_score: int = 0
    away_score: int = 0
    status: Literal["NS", "LIVE", "HT", "FT"] = "NS"
    minute: int = 0
    kickoff: datetime | None = None
    stats: dict[str, list[float]] = Field(default_factory=dict)
    events: list[MatchEvent] = Field(default_factory=list)


class WinProb(BaseModel):
    home: float
    draw: float
    away: float


class MatchOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    league: str
    home: str
    away: str
    home_score: int
    away_score: int
    status: str
    minute: int
    kickoff: datetime | None = None
    stats: dict
    events: list
    win_prob: dict
    win_prob_history: list
    updated_at: datetime | None = None


class CommentIn(BaseModel):
    text: str = Field(min_length=1, max_length=1000)
    lang: str = Field(default="en", max_length=8)


class CommentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    match_id: str
    author: str
    text: str
    lang: str
    is_bot: bool
    sentiment: float
    match_minute: int
    created_at: datetime


class MoodBucket(BaseModel):
    start_minute: int
    end_minute: int
    comments: int
    sentiment: float


class DebateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    league: str
    title: str
    author: str
    side_a: str
    side_b: str
    votes_a: int
    votes_b: int
    replies: int
    bot_note: str | None
    lang: str
    my_vote: Literal["a", "b"] | None = None


class VoteIn(BaseModel):
    side: Literal["a", "b"]


class TranslateIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    target: str = Field(min_length=2, max_length=8)
    source: str | None = None


class TranslateOut(BaseModel):
    translated: str
    target: str
    provider: str
    cached: bool


class RegisterIn(BaseModel):
    username: str = Field(min_length=3, max_length=24, pattern=r"^[A-Za-z0-9_]+$")
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class LoginIn(BaseModel):
    login: str = Field(min_length=3, max_length=254, description="Username or email")
    password: str = Field(min_length=1, max_length=128)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    email: str
    created_at: datetime