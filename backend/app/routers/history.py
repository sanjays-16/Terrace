from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_db
from ..services import history

router = APIRouter(prefix="/api/history", tags=["history"])


@router.get("/leagues")
async def leagues(db: AsyncSession = Depends(get_db)):
    """Imported leagues with their seasons (newest first)."""
    return await history.leagues_with_seasons(db)


@router.get("/table")
async def table(league: str, season: str = Query(pattern=r"^\d{4}-\d{2}$"), db: AsyncSession = Depends(get_db)):
    """Final (or current) league table, rebuilt from results. Points deductions aren't included."""
    data = await history.standings(db, league, season)
    if not data["rows"]:
        raise HTTPException(404, "No matches imported for that league and season")
    return data


@router.get("/h2h")
async def h2h(a: str = Query(min_length=2, max_length=80), b: str = Query(min_length=2, max_length=80),
              limit: int = Query(10, ge=1, le=50), db: AsyncSession = Depends(get_db)):
    """Every league meeting between two clubs since 1993. Accepts full names ("Borussia Dortmund") or short ones."""
    data = await history.head_to_head(db, a, b, limit)
    if data is None:
        raise HTTPException(404, "Couldn't find one or both teams in the imported history")
    return data


@router.get("/teams")
async def teams(q: str = Query(min_length=1, max_length=60), db: AsyncSession = Depends(get_db)):
    return await history.search_teams(db, q)