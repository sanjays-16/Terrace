"""Baseline live win-probability model.

Remaining goals for each team are modelled as Poisson, with the rate scaled by
the time left and nudged by the in-game xG balance. This is the transparent
baseline to beat; the trained model (MLflow) replaces `estimate` later behind
the same interface.
"""

import math

from ..schemas import WinProb

AVG_GOALS_PER_TEAM = 1.35  # per 90 minutes, rough top-league average
MAX_GOALS = 10


def _poisson(k: int, lam: float) -> float:
    return math.exp(-lam) * lam**k / math.factorial(k)


def estimate(home_score: int, away_score: int, minute: int, xg: list[float] | None = None,
             status: str = "LIVE", home_advantage: float = 1.1) -> WinProb:
    if status == "FT":
        if home_score > away_score:
            return WinProb(home=1.0, draw=0.0, away=0.0)
        if home_score < away_score:
            return WinProb(home=0.0, draw=0.0, away=1.0)
        return WinProb(home=0.0, draw=1.0, away=0.0)

    remaining = max(0.0, (90 - min(minute, 90)) / 90)
    lam_h = AVG_GOALS_PER_TEAM * remaining * home_advantage
    lam_a = AVG_GOALS_PER_TEAM * remaining / home_advantage

    # Shift scoring rates toward whoever is creating more (bounded so early noise can't dominate).
    if xg and sum(xg) > 0.3:
        share = xg[0] / (xg[0] + xg[1])
        tilt = max(0.6, min(1.6, 0.5 + share))
        lam_h *= tilt
        lam_a *= max(0.6, min(1.6, 1.5 - share))

    p_home = p_draw = p_away = 0.0
    for gh in range(MAX_GOALS):
        ph = _poisson(gh, lam_h)
        for ga in range(MAX_GOALS):
            p = ph * _poisson(ga, lam_a)
            fh, fa = home_score + gh, away_score + ga
            if fh > fa:
                p_home += p
            elif fh < fa:
                p_away += p
            else:
                p_draw += p
    total = p_home + p_draw + p_away
    return WinProb(home=round(p_home / total, 4), draw=round(p_draw / total, 4), away=round(p_away / total, 4))
