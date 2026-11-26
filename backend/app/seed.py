from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from .models import Debate

# Starter debates so the feed isn't empty in development. Deliberately data-free:
# StatBot notes are left empty instead of inventing numbers.
_DEBATES = [
    ("Premier League", "@highline_harry", "Is a back three the best way to stop a possession side's build-up?",
     "Yes, back three", "No, it's the press", 612, 388),
    ("Bundesliga", "@yellowwall", "Should a top side sign a pure No. 6 in January or trust the squad?",
     "Sign a 6 now", "Trust the squad", 455, 545),
    ("La Liga", "@cule_data", "Are teenage wingers being given too much responsibility too early?",
     "Yes, too early", "No, let them play", 301, 699),
    ("Serie A", "@catenaccio_now", "Has Serie A become the most tactically interesting league again?",
     "Yes, it's back", "Still the Premier League", 340, 660),
]


async def seed(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as db:
        if await db.scalar(select(func.count()).select_from(Debate)):
            return
        for league, author, title, a, b, va, vb in _DEBATES:
            db.add(Debate(league=league, author=author, title=title, side_a=a, side_b=b,
                          votes_a=va, votes_b=vb, replies=0))
        await db.commit()
