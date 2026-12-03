from typing import Protocol

from ..schemas import MatchSnapshot


class DataProvider(Protocol):
    """Anything that can supply live football data. Swap providers via DATA_PROVIDER."""

    name: str

    async def live_matches(self) -> list[MatchSnapshot]:
        """Cheap call: all live matches with score, minute and status."""
        ...

    async def fixtures(self, days_ahead: int) -> list[MatchSnapshot]:
        """Scheduled (and recently finished) matches for the next days."""
        ...

    async def match_detail(self, match_id: str) -> MatchSnapshot | None:
        """More expensive call: stats and events for one match."""
        ...

    async def close(self) -> None: ...