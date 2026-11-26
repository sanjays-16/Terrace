"""A simulated live feed so the whole app runs without any API key.

Every poll advances each match by one minute and occasionally adds shots,
goals and cards. Team and player names are fictional on purpose.
"""

import random

from ..schemas import MatchEvent, MatchSnapshot

_FIXTURES = [
    ("m-1001", "Bundesliga", "Rhine Rovers", "Neckar United", ["Keller", "Brandt"], ["Vogel", "Huber"], 52),
    ("m-1002", "Premier League", "Harbour City", "Northgate", ["Ashby", "Okafor"], ["Lindqvist", "Reid"], 38),
    ("m-1003", "La Liga", "Costa Azul", "Real Sierra", ["Navarro", "Ibáñez"], ["Ferrer", "Montoya"], 70),
    ("m-1004", "Serie A", "Lago Calcio", "Porto Vecchio", ["Ricci", "Bassi"], ["Conti", "Greco"], 5),
]


class MockProvider:
    name = "mock"

    def __init__(self, seed: int = 7) -> None:
        self._rng = random.Random(seed)
        self._state: dict[str, MatchSnapshot] = {}
        self._players: dict[str, tuple[list[str], list[str]]] = {}
        self._ft_polls: dict[str, int] = {}
        for mid, league, home, away, hp, ap, minute in _FIXTURES:
            self._players[mid] = (hp, ap)
            self._state[mid] = self._kickoff(mid, league, home, away)
            for _ in range(minute):  # fast-forward so matches start at different minutes
                self._advance(self._state[mid])

    @staticmethod
    def _kickoff(mid: str, league: str, home: str, away: str) -> MatchSnapshot:
        return MatchSnapshot(
            id=mid, league=league, home=home, away=away, status="LIVE", minute=0,
            stats={"possession": [50, 50], "xg": [0.0, 0.0], "shots": [0, 0],
                   "shots_on_target": [0, 0], "corners": [0, 0]},
        )

    def _advance(self, m: MatchSnapshot) -> None:
        rng = self._rng
        if m.status == "FT":
            # Replay the fixture after a short break so development always has live games.
            self._ft_polls[m.id] = self._ft_polls.get(m.id, 0) + 1
            if self._ft_polls[m.id] >= 8:
                self._ft_polls[m.id] = 0
                self._state[m.id] = self._kickoff(m.id, m.league, m.home, m.away)
            return
        m.minute += 1
        if m.minute >= 90:
            m.status, m.minute = "FT", 90
            return
        m.status = "HT" if m.minute == 45 else "LIVE"
        s = m.stats
        drift = rng.uniform(-1.5, 1.5)
        s["possession"][0] = round(min(70, max(30, s["possession"][0] + drift)))
        s["possession"][1] = 100 - s["possession"][0]
        for side in (0, 1):
            if rng.random() < 0.13:  # a shot
                s["shots"][side] += 1
                chance = rng.choices([0.02, 0.04, 0.07, 0.1, 0.16, 0.3, 0.76],
                                     weights=[22, 25, 20, 14, 10, 6, 3])[0]
                s["xg"][side] = round(s["xg"][side] + chance, 2)
                if rng.random() < 0.4:
                    s["shots_on_target"][side] += 1
                if rng.random() < chance:
                    team = "home" if side == 0 else "away"
                    if side == 0:
                        m.home_score += 1
                    else:
                        m.away_score += 1
                    player = rng.choice(self._players[m.id][side])
                    m.events.append(MatchEvent(minute=m.minute, type="goal", team=team, player=player))
            if rng.random() < 0.03:
                s["corners"][side] += 1
            if rng.random() < 0.015:
                team = "home" if side == 0 else "away"
                player = rng.choice(self._players[m.id][side])
                m.events.append(MatchEvent(minute=m.minute, type="yellow", team=team, player=player))

    async def live_matches(self) -> list[MatchSnapshot]:
        for m in list(self._state.values()):
            self._advance(m)
        return [m.model_copy(deep=True) for m in self._state.values()]

    async def match_detail(self, match_id: str) -> MatchSnapshot | None:
        m = self._state.get(match_id)
        return m.model_copy(deep=True) if m else None

    async def close(self) -> None:
        return None
