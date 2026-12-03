"""StatBot v0: answers @StatBot mentions from the live match stats.

This version is deterministic and never invents numbers. Phase 3 swaps it for
an LLM agent with a fixed set of read-only query tools over the stats database.
"""

from sqlalchemy.ext.asyncio import AsyncSession

from ..models import Match
from . import history

_LABELS = {
    "possession": "possession",
    "xg": "xG",
    "shots": "shots",
    "shots_on_target": "shots on target",
    "corners": "corners",
}


def wants_statbot(text: str) -> bool:
    return "@statbot" in text.lower()


_HISTORY_WORDS = ("head to head", "head-to-head", "h2h", "history", "record", "last time", "all time", "all-time",
                  "bilanz", "historial", "historique")


def wants_history(text: str) -> bool:
    t = text.lower()
    return any(w in t for w in _HISTORY_WORDS)


async def history_answer(db: AsyncSession, home: str, away: str) -> str | None:
    """Head-to-head from the imported archive, or None if we don't know these clubs."""
    h = await history.head_to_head(db, home, away, limit=3)
    if not h:
        return None
    a, b = h["team_a"], h["team_b"]
    if h["played"] == 0:
        return f"No league meetings between {a} and {b} in my archive (since 1993)."
    since = h["first"][:4]
    lines = [
        f"{a} vs {b}, league meetings since {since}: {h['played']} games, "
        f"{a} {h['a_wins']} wins, {h['draws']} draws, {b} {h['b_wins']} wins "
        f"(goals {h['a_goals']}–{h['b_goals']})."
    ]
    last = h["recent"][0]
    lines.append(f"Last time: {last['home']} {last['home_goals']}–{last['away_goals']} {last['away']} ({last['date']}).")
    return " ".join(lines)


def _fmt(v: float, key: str) -> str:
    if key == "possession":
        return f"{v:.0f}%"
    if key == "xg":
        return f"{v:.2f}"
    return f"{v:.0f}"


def answer(match: Match) -> str:
    s = match.stats or {}
    if not s:
        return "I don't have detailed stats for this match yet. Ask me again in a minute."

    parts = [f"{_LABELS[k]} {_fmt(s[k][0], k)}–{_fmt(s[k][1], k)}" for k in _LABELS if k in s]
    summary = f"{match.home} vs {match.away}, {match.minute}': " + ", ".join(parts) + "."

    xg = s.get("xg")
    poss = s.get("possession")
    verdict = ""
    if xg and poss and sum(xg) > 0.3:
        better_xg = 0 if xg[0] >= xg[1] else 1
        more_ball = 0 if poss[0] >= poss[1] else 1
        names = (match.home, match.away)
        if better_xg != more_ball:
            verdict = (f" {names[more_ball]} have more of the ball, but {names[better_xg]} "
                       f"are creating the better chances.")
        else:
            verdict = f" {names[better_xg]} lead on both the ball and the quality of chances."
    return summary + verdict