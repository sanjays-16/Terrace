import asyncio
import contextlib
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse

from .config import DEV_JWT_SECRET, Settings, get_settings
from .db import Database
from .providers import make_provider
from .realtime import make_broadcaster
from .routers import auth, debates, forum, history, matches, tactics, translate
from .seed import seed, seed_communities
from .services import ingestion
from .services.sms import make_sms_sender
from .services.translation import make_translator

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("terrace")


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if settings.jwt_secret == DEV_JWT_SECRET:
            log.warning("JWT_SECRET is the development default. Set a long random value before deploying.")
        app.state.settings = settings
        app.state.db = Database(settings.database_url)
        app.state.bus = make_broadcaster(settings.redis_url)
        app.state.provider = make_provider(settings)
        app.state.translator = make_translator(settings)
        app.state.sms = make_sms_sender(settings)
        if settings.auto_migrate:
            await app.state.db.migrate()
        await seed(app.state.db.sessionmaker)
        await seed_communities(app.state.db.sessionmaker)

        # Fill the DB once before serving so the first page load isn't empty.
        with contextlib.suppress(Exception):
            await ingestion.poll_once(app.state.provider, app.state.db.sessionmaker, app.state.bus)

        tasks: list[asyncio.Task] = []
        if settings.ingestion_enabled:
            provider, sm, bus = app.state.provider, app.state.db.sessionmaker, app.state.bus
            interval = max(settings.poll_seconds, getattr(provider, "min_poll_seconds", 0))
            tasks.append(asyncio.create_task(ingestion.run_forever(provider, sm, bus, interval)))
            tasks.append(asyncio.create_task(ingestion.run_fixtures_forever(
                provider, sm, bus, settings.fixture_days, settings.fixture_sync_minutes)))
        try:
            yield
        finally:
            for task in tasks:
                task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await task
            await app.state.provider.close()
            await app.state.translator.close()
            await app.state.sms.close()
            await app.state.bus.close()
            await app.state.db.dispose()

    app = FastAPI(title=settings.app_name, version="0.1.0", lifespan=lifespan)
    app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins, allow_credentials=True,
                       allow_methods=["*"], allow_headers=["*"])

    @app.get("/api/health", tags=["meta"])
    async def health():
        return {"status": "ok", "provider": app.state.provider.name,
                "realtime": "redis" if settings.redis_url else "in-memory"}

    @app.get("/", include_in_schema=False)
    async def root():
        return RedirectResponse("/docs")

    app.include_router(auth.router)
    app.include_router(matches.router)
    app.include_router(debates.router)
    app.include_router(tactics.router)
    app.include_router(history.router)
    app.include_router(forum.router)
    app.include_router(translate.router)
    return app


app = create_app()