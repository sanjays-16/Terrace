from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator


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
    competition_code: str | None = None
    matchday: int | None = None
    status: Literal["NS", "LIVE", "HT", "FT", "PST"] = "NS"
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
    competition_code: str | None = None
    matchday: int | None = None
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
    email: str | None
    phone: str | None
    created_at: datetime

    @model_validator(mode="after")
    def _mask_phone(self) -> "UserOut":
        # Never send the full number back to the browser: +49 •••• •• 4567
        if self.phone and len(self.phone) > 6:
            self.phone = f"{self.phone[:3]} •••• {self.phone[-4:]}"
        return self


USERNAME_PATTERN = r"^[A-Za-z0-9_]+$"


class PhoneStartIn(BaseModel):
    phone: str = Field(min_length=6, max_length=24, description="International format, e.g. +4915112345678")


class PhoneStartOut(BaseModel):
    phone: str  # normalised E.164
    expires_in: int
    resend_in: int
    dev_code: str | None = None  # only in development (SMS_PROVIDER=console)


class PhoneVerifyIn(BaseModel):
    phone: str = Field(min_length=6, max_length=24)
    code: str = Field(pattern=r"^\d{6}$")


class PhoneVerifyOut(BaseModel):
    status: Literal["logged_in", "needs_username"]
    user: UserOut | None = None
    signup_token: str | None = None
    suggested_username: str | None = None


class PhoneCompleteIn(BaseModel):
    signup_token: str
    username: str = Field(min_length=3, max_length=24, pattern=USERNAME_PATTERN)


class ProvidersOut(BaseModel):
    google: bool
    phone: bool
    phone_dev_mode: bool
    email: bool = True


# ---- Tactics board -------------------------------------------------------
# Pitch coordinates are in metres on a 68 x 105 pitch, home side attacking upward.
PITCH_W, PITCH_L = 68.0, 105.0


class BoardPlayer(BaseModel):
    id: str = Field(min_length=1, max_length=8)
    team: Literal["home", "away"]
    x: float = Field(ge=0, le=PITCH_W)
    y: float = Field(ge=0, le=PITCH_L)
    num: int = Field(ge=1, le=99)
    label: str = Field(default="", max_length=20)


class BoardArrow(BaseModel):
    id: str = Field(min_length=1, max_length=12)
    kind: Literal["run", "pass", "press"]
    x1: float = Field(ge=0, le=PITCH_W)
    y1: float = Field(ge=0, le=PITCH_L)
    x2: float = Field(ge=0, le=PITCH_W)
    y2: float = Field(ge=0, le=PITCH_L)


FORMATION_PATTERN = r"^[1-6](-[1-6]){1,4}$"


class Board(BaseModel):
    home_formation: str = Field(pattern=FORMATION_PATTERN)
    away_formation: str | None = Field(default=None, pattern=FORMATION_PATTERN)
    show_away: bool = False
    players: list[BoardPlayer] = Field(min_length=1, max_length=22)
    arrows: list[BoardArrow] = Field(default_factory=list, max_length=40)

    @model_validator(mode="after")
    def _check(self) -> "Board":
        home = sum(p.team == "home" for p in self.players)
        away = sum(p.team == "away" for p in self.players)
        if home > 11 or away > 11:
            raise ValueError("At most 11 players per team")
        if len({p.id for p in self.players}) != len(self.players):
            raise ValueError("Player ids must be unique")
        return self


class TacticIn(BaseModel):
    title: str = Field(min_length=3, max_length=140)
    description: str = Field(default="", max_length=4000)
    lang: str = Field(default="en", max_length=8)
    board: Board
    parent_id: int | None = None
    match_id: str | None = Field(default=None, max_length=64)


class TacticOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    author: str
    title: str
    description: str
    lang: str
    formation: str
    board: Board
    parent_id: int | None
    parent_title: str | None = None
    match_id: str | None = None
    likes: int
    comments: int = 0
    remixes: int = 0
    liked: bool = False
    created_at: datetime


class TacticCommentIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    lang: str = Field(default="en", max_length=8)


class TacticCommentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    tactic_id: int
    author: str
    text: str
    lang: str
    created_at: datetime


# ---- Forum -----------------------------------------------------------------

class CommunityIn(BaseModel):
    slug: str = Field(min_length=3, max_length=24, pattern=r"^[a-z0-9_]+$")
    name: str = Field(min_length=3, max_length=60)
    description: str = Field(default="", max_length=300)


class CommunityOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    slug: str
    name: str
    description: str
    kind: str
    color: str
    member_count: int
    post_count: int
    joined: bool = False


class PostIn(BaseModel):
    community: str = Field(min_length=3, max_length=24)
    kind: Literal["text", "link", "tactic", "match"] = "text"
    title: str = Field(min_length=3, max_length=300)
    body: str = Field(default="", max_length=20000)
    link_url: str | None = Field(default=None, max_length=2000, pattern=r"^https?://\S+$")
    tactic_id: int | None = None
    match_id: str | None = Field(default=None, max_length=64)
    lang: str = Field(default="en", max_length=8)

    @model_validator(mode="after")
    def _kind_fields(self) -> "PostIn":
        need = {"link": self.link_url, "tactic": self.tactic_id, "match": self.match_id}
        if self.kind in need and not need[self.kind]:
            raise ValueError(f"A {self.kind} post needs its {self.kind}")
        return self


class PostEdit(BaseModel):
    body: str = Field(max_length=20000)


class EmbeddedMatch(BaseModel):
    id: str
    league: str
    home: str
    away: str
    home_score: int
    away_score: int
    status: str
    minute: int


class PostOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    community: str = ""
    community_name: str = ""
    community_color: str = "#c8f03c"
    author: str
    kind: str
    title: str
    body: str
    link_url: str | None
    tactic_id: int | None
    match_id: str | None
    lang: str
    score: int
    comment_count: int
    deleted: bool
    created_at: datetime
    edited_at: datetime | None
    my_vote: int = 0
    tactic: "TacticOut | None" = None
    match: EmbeddedMatch | None = None


class VoteValueIn(BaseModel):
    value: Literal[-1, 0, 1]


class PostCommentIn(BaseModel):
    text: str = Field(min_length=1, max_length=10000)
    parent_id: int | None = None
    lang: str = Field(default="en", max_length=8)


class PostCommentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    post_id: int
    parent_id: int | None
    author: str
    text: str
    lang: str
    score: int
    deleted: bool
    created_at: datetime
    edited_at: datetime | None
    my_vote: int = 0


class PredictionIn(BaseModel):
    pick: Literal["H", "D", "A"]


class PredictionsOut(BaseModel):
    home: int
    draw: int
    away: int
    total: int
    mine: Literal["H", "D", "A"] | None = None
    open: bool


class CompetitionOut(BaseModel):
    code: str
    name: str
    matches: int