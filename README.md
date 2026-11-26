# Terrace — live football debates, settled with data

*(Working name: replace once the trademark is decided.)*

A football forum built around live matches. Every live game gets its own room
with the live score, stats, a win-probability model, a fan-mood chart and a chat
where `@StatBot` answers from the match data. The interface is in English by
default, also comes in German, Spanish and French, and fans can translate any
comment into their own language.

```
frontend/  Next.js 16 (App Router) + TypeScript + Tailwind v4 + next-intl
backend/   FastAPI + SQLAlchemy (async) + WebSockets + Redis pub/sub
```

## Run it

### Option A: Docker (Postgres + Redis + both apps)

```bash
cp .env.example .env
docker compose up --build
```

Open http://localhost:3000. API docs are at http://localhost:8000/docs.

### Option B: Locally, no Docker (SQLite, in-memory realtime)

```bash
# terminal 1: backend
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000

# terminal 2: frontend
cd frontend
npm install
npm run dev
```

With `DATA_PROVIDER=mock` (the default) the backend simulates four live matches
with fictional teams. A match advances one minute per poll, and each one replays
after full time, so there's always something live during development.

## Switching to real data

1. Get a key from [API-Football](https://www.api-football.com/). The free plan is fine for development.
2. In `.env`, set `DATA_PROVIDER=api_football` and `API_FOOTBALL_KEY=...`.
3. Keep `POLL_SECONDS` at 15 or more on the free plan.

Each poll makes **one** request to `/fixtures?live=all`, for all scores at
once. Detailed stats and events (`/fixtures?id=`) are fetched only for
matches that someone currently has open, which keeps you inside the quota.

## Languages

| What | How |
|---|---|
| Interface text | `frontend/messages/{en,de,es,fr}.json`. English lives at `/`, the others at `/de`, `/es`, `/fr`. |
| Add a language | Add a messages file, add the code to `frontend/i18n/routing.ts` and `SUPPORTED_LOCALES` in the backend. |
| User comments | Each comment stores the language it was written in. Readers in another language see **Translate**, or switch on **Translate all comments**. |
| Translation engine | `TRANSLATION_PROVIDER=deepl` (DeepL key) or `llm` (any OpenAI-compatible API). Results are cached in the database, so each comment is translated only once per language. |

## How the live part works

```
API-Football ──poll──▶ ingestion loop ──▶ Postgres
                            │
                            └─publish──▶ Redis pub/sub ──▶ WebSocket ──▶ every fan in the room
```

* `GET /api/matches/live`, `GET /api/matches/{id}`: snapshots
* `WS /ws/live`: all score changes (ticker, home cards)
* `WS /ws/matches/{id}`: one room (score, stats, comments)
* `POST /api/matches/{id}/comments`: a post containing `@StatBot` triggers a data answer
* `GET /api/matches/{id}/mood`: fan sentiment in 5-minute buckets
* `GET /api/debates`, `POST /api/debates/{id}/vote`
* `POST /api/translate`, `GET /api/locales`

## The models (baselines, built to be swapped)

* **Win probability** (`backend/app/services/win_prob.py`): Poisson model of the
  remaining goals, scaled by time left and in-game xG. This is the baseline your
  trained MLflow model has to beat, and it sits behind the same function.
* **Sentiment** (`services/sentiment.py`): small EN/DE/ES/FR word list. Replace
  it with a multilingual transformer model once there's real traffic.
* **StatBot** (`services/statbot.py`): deterministic, and never invents numbers.
  Phase 3 replaces it with an LLM agent that uses read-only query tools.

## Tests

```bash
cd backend && pytest        # API, WebSocket, StatBot, translation cache, models
cd frontend && npm run typecheck && npm run build
```

## Not built yet (next phases)

* Accounts and auth (Auth.js or Clerk). Votes are currently not limited per user.
* Alembic migrations (tables are created on startup for now).
* Player pages and player data, posts and communities, predictions and Pundit Score.
* Debate Arena, LLM StatBot agent, moderation, load tests (Locust), monitoring.
