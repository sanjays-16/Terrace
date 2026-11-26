from collections.abc import AsyncIterator

from fastapi import Request, WebSocket
from sqlalchemy.ext.asyncio import AsyncSession

from .realtime import Broadcaster
from .services.translation import Translator


async def get_db(request: Request) -> AsyncIterator[AsyncSession]:
    async with request.app.state.db.sessionmaker() as s:
        yield s


def get_bus(request: Request) -> Broadcaster:
    return request.app.state.bus


def get_translator(request: Request) -> Translator:
    return request.app.state.translator


def ws_state(ws: WebSocket):
    return ws.app.state
