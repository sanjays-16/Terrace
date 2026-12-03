from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from .models import Community, Debate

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


# Starter communities: (slug, name, kind, colour, description)
COMMUNITIES = [
    ("premierleague", "Premier League", "league", "#a855f7", "Everything about the English top flight."),
    ("bundesliga", "Bundesliga", "league", "#ef4444", "Germany's top league: matches, transfers, tactics."),
    ("laliga", "La Liga", "league", "#f97316", "Spanish football, from El Clásico to the relegation fight."),
    ("seriea", "Serie A", "league", "#3b82f6", "Italian football, calcio talk."),
    ("ligue1", "Ligue 1", "league", "#14b8a6", "French football."),
    ("ucl", "Champions League", "league", "#6366f1", "European nights."),
    ("tactics", "Tactics", "topic", "#c8f03c", "Formations, pressing, build-up. Bring a board."),
    ("transfers", "Transfers", "topic", "#eab308", "Rumours, deals, and who's really going where."),
    ("data", "Football Data", "topic", "#22d3ee", "xG, models, charts and the numbers behind the game."),
    ("fcbayern", "FC Bayern", "club", "#dc2626", "Mia san mia."),
    ("bvb", "Borussia Dortmund", "club", "#facc15", "Echte Liebe."),
    ("realmadrid", "Real Madrid", "club", "#e5e7eb", "Hala Madrid."),
    ("barca", "FC Barcelona", "club", "#2563eb", "Més que un club."),
    ("liverpool", "Liverpool", "club", "#e11d48", "You'll never walk alone."),
    ("arsenal", "Arsenal", "club", "#ef4444", "North London is red."),
    ("manutd", "Manchester United", "club", "#dc2626", "Glory glory."),
]


async def seed_communities(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as db:
        if await db.scalar(select(func.count()).select_from(Community)):
            return
        for slug, name, kind, color, desc in COMMUNITIES:
            db.add(Community(slug=slug, name=name, kind=kind, color=color, description=desc))
        await db.commit()