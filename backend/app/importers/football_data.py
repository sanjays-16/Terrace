"""Import historical results from football-data.co.uk.

Free CSV files: results for many European leagues since 1993/94, plus match stats
(shots, corners, cards, ...) from about 2000/01. Please keep the source credited
on the site, and check https://www.football-data.co.uk for their terms.

Usage (inside backend/, venv active):
    python -m app.importers.football_data                          # top 5 leagues, every season
    python -m app.importers.football_data --leagues E0 D1 --from 2010
    python -m app.importers.football_data --current                # just this season (run weekly)
    python -m app.importers.football_data --dir C:/data/fd         # use CSVs you downloaded yourself

Re-running is safe: matches are matched on (league, date, home, away) and updated in place.
"""

import argparse
import asyncio
import csv
import io
import logging
from dataclasses import dataclass
from datetime import date, datetime
from pathlib import Path

import httpx
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from ..models import HistoricalMatch

log = logging.getLogger("terrace.import")

BASE_URL = "https://www.football-data.co.uk/mmz4281/{season}/{league}.csv"

LEAGUES: dict[str, tuple[str, str]] = {
    "E0": ("Premier League", "England"), "E1": ("Championship", "England"),
    "D1": ("Bundesliga", "Germany"), "D2": ("2. Bundesliga", "Germany"),
    "SP1": ("La Liga", "Spain"), "SP2": ("Segunda División", "Spain"),
    "I1": ("Serie A", "Italy"), "I2": ("Serie B", "Italy"),
    "F1": ("Ligue 1", "France"), "F2": ("Ligue 2", "France"),
    "N1": ("Eredivisie", "Netherlands"), "P1": ("Primeira Liga", "Portugal"),
    "B1": ("Belgian Pro League", "Belgium"), "SC0": ("Scottish Premiership", "Scotland"),
    "T1": ("Süper Lig", "Turkey"), "G1": ("Super League", "Greece"),
}
TOP5 = ["E0", "D1", "SP1", "I1", "F1"]
FIRST_SEASON = 1993

# Column names vary between seasons and file families; first match wins.
COLUMNS: dict[str, tuple[str, ...]] = {
    "date": ("Date",),
    "home": ("HomeTeam", "Home", "HT"),
    "away": ("AwayTeam", "Away", "AT"),
    "home_goals": ("FTHG", "HG"),
    "away_goals": ("FTAG", "AG"),
    "result": ("FTR", "Res"),
    "ht_home_goals": ("HTHG",),
    "ht_away_goals": ("HTAG",),
    "home_shots": ("HS",), "away_shots": ("AS",),
    "home_shots_on_target": ("HST",), "away_shots_on_target": ("AST",),
    "home_corners": ("HC",), "away_corners": ("AC",),
    "home_fouls": ("HF",), "away_fouls": ("AF",),
    "home_yellow": ("HY",), "away_yellow": ("AY",),
    "home_red": ("HR",), "away_red": ("AR",),
    "referee": ("Referee",),
}
STAT_FIELDS = [k for k in COLUMNS if k.startswith(("ht_", "home_", "away_")) and k not in ("home", "away", "home_goals", "away_goals")]


def season_code(start_year: int) -> str:
    """1993 -> '9394', 1999 -> '9900', 2024 -> '2425' (the folder names football-data uses)."""
    return f"{start_year % 100:02d}{(start_year + 1) % 100:02d}"


def season_label(start_year: int) -> str:
    return f"{start_year}-{(start_year + 1) % 100:02d}"


def current_season_start(today: date | None = None) -> int:
    today = today or date.today()
    return today.year if today.month >= 7 else today.year - 1


def decode(raw: bytes) -> str:
    for enc in ("utf-8-sig", "cp1252", "latin-1"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("latin-1", errors="replace")


def _parse_date(value: str) -> date | None:
    value = value.strip()
    for fmt in ("%d/%m/%Y", "%d/%m/%y", "%Y-%m-%d"):
        try:
            return datetime.strptime(value, fmt).date()
        except ValueError:
            continue
    return None


def _int(value: str | None) -> int | None:
    if value is None:
        return None
    value = value.strip()
    if not value:
        return None
    try:
        return int(float(value))
    except ValueError:
        return None


@dataclass
class ParseResult:
    rows: list[dict]
    skipped: int


def parse_csv(text: str, league: str, start_year: int) -> ParseResult:
    reader = csv.reader(io.StringIO(text))
    try:
        header = [h.strip().lstrip("\ufeff") for h in next(reader)]
    except StopIteration:
        return ParseResult([], 0)
    index = {name: i for i, name in enumerate(header) if name}
    pick = {field: next((index[c] for c in cands if c in index), None) for field, cands in COLUMNS.items()}
    if any(pick[f] is None for f in ("date", "home", "away", "home_goals", "away_goals")):
        raise ValueError(f"{league} {season_label(start_year)}: unrecognised columns {header[:12]}")

    def cell(row: list[str], field: str) -> str | None:
        i = pick[field]
        return row[i] if i is not None and i < len(row) else None

    rows, skipped, seen = [], 0, set()
    for row in reader:
        if not any(c.strip() for c in row):
            continue  # blank padding rows at the end of older files
        d = _parse_date(cell(row, "date") or "")
        home, away = (cell(row, "home") or "").strip(), (cell(row, "away") or "").strip()
        hg, ag = _int(cell(row, "home_goals")), _int(cell(row, "away_goals"))
        if not d or not home or not away or hg is None or ag is None:
            skipped += 1  # postponed / abandoned / broken rows
            continue
        key = (d, home, away)
        if key in seen:
            continue
        seen.add(key)
        result = (cell(row, "result") or "").strip().upper()[:1]
        if result not in ("H", "D", "A"):
            result = "H" if hg > ag else "A" if ag > hg else "D"
        rec = {
            "league_code": league, "season": season_label(start_year), "date": d, "home": home[:80], "away": away[:80],
            "home_goals": hg, "away_goals": ag, "result": result,
            "referee": ((cell(row, "referee") or "").strip() or None),
        }
        for f in STAT_FIELDS:
            rec[f] = _int(cell(row, f))
        rows.append(rec)
    return ParseResult(rows, skipped)


async def upsert(engine: AsyncEngine, rows: list[dict]) -> int:
    """Insert or update in batches; works on SQLite and Postgres."""
    if not rows:
        return 0
    if engine.dialect.name == "postgresql":
        from sqlalchemy.dialects.postgresql import insert
    else:
        from sqlalchemy.dialects.sqlite import insert
    table = HistoricalMatch.__table__
    update_cols = [c.name for c in table.columns if c.name not in ("id", "league_code", "date", "home", "away")]
    async with engine.begin() as conn:
        for i in range(0, len(rows), 500):
            stmt = insert(table).values(rows[i:i + 500])
            stmt = stmt.on_conflict_do_update(
                index_elements=["league_code", "date", "home", "away"],
                set_={c: stmt.excluded[c] for c in update_cols},
            )
            await conn.execute(stmt)
    return len(rows)


async def import_text(engine: AsyncEngine, text: str, league: str, start_year: int) -> ParseResult:
    parsed = parse_csv(text, league, start_year)
    await upsert(engine, parsed.rows)
    return parsed


def _local_file(folder: Path, league: str, start_year: int) -> Path | None:
    code = season_code(start_year)
    for p in (folder / f"{league}_{code}.csv", folder / code / f"{league}.csv", folder / "mmz4281" / code / f"{league}.csv"):
        if p.exists():
            return p
    return None


async def run(engine: AsyncEngine, leagues: list[str], first: int, last: int, folder: Path | None = None) -> dict[str, int]:
    totals: dict[str, int] = {}
    async with httpx.AsyncClient(timeout=30, follow_redirects=True, headers={"User-Agent": "terrace-importer"}) as client:
        for league in leagues:
            totals[league] = 0
            for year in range(first, last + 1):
                label = f"{league} {season_label(year)}"
                if folder:
                    path = _local_file(folder, league, year)
                    if not path:
                        continue
                    raw = path.read_bytes()
                else:
                    r = await client.get(BASE_URL.format(season=season_code(year), league=league))
                    if r.status_code == 404:
                        continue  # league not covered that season
                    r.raise_for_status()
                    raw = r.content
                    await asyncio.sleep(0.4)  # be polite to a free service
                try:
                    res = await import_text(engine, decode(raw), league, year)
                except ValueError as exc:
                    log.warning("skipped %s: %s", label, exc)
                    continue
                totals[league] += len(res.rows)
                log.info("%-12s %4d matches%s", label, len(res.rows), f" ({res.skipped} rows skipped)" if res.skipped else "")
    return totals


def main() -> None:
    from ..config import get_settings
    from ..db import Database

    ap = argparse.ArgumentParser(description="Import historical results from football-data.co.uk")
    ap.add_argument("--leagues", nargs="+", default=TOP5, help=f"League codes (default: top 5). Known: {', '.join(LEAGUES)}")
    ap.add_argument("--from", dest="first", type=int, default=FIRST_SEASON, help="First season start year, e.g. 1993")
    ap.add_argument("--to", dest="last", type=int, default=None, help="Last season start year (default: current)")
    ap.add_argument("--current", action="store_true", help="Only the current season (for a weekly refresh)")
    ap.add_argument("--dir", type=Path, default=None, help="Read CSVs from this folder instead of downloading")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(message)s")

    last = args.last or current_season_start()
    first = last if args.current else args.first
    unknown = [lg for lg in args.leagues if lg not in LEAGUES]
    if unknown:
        ap.error(f"unknown league code(s): {', '.join(unknown)}")

    async def go() -> None:
        db = Database(get_settings().database_url)
        await db.migrate()
        totals = await run(db.engine, args.leagues, first, last, args.dir)
        await db.dispose()
        log.info("done: %s", ", ".join(f"{k} {v}" for k, v in totals.items()))

    asyncio.run(go())


if __name__ == "__main__":
    main()