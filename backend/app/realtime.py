"""Pub/sub for live updates.

One poller publishes match updates once; every connected fan receives them through
their WebSocket. With REDIS_URL set, updates fan out across several API servers.
"""

import asyncio
import json
from collections import defaultdict
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any


class Broadcaster:
    async def publish(self, channel: str, message: dict[str, Any]) -> None: ...

    def subscribe(self, channel: str) -> Any: ...

    async def close(self) -> None: ...

    # Local count of open subscriptions per channel (used to decide which
    # matches deserve a detailed, more expensive data fetch).
    def __init__(self) -> None:
        self.local_subscribers: dict[str, int] = defaultdict(int)

    def watched(self, prefix: str) -> set[str]:
        return {c[len(prefix):] for c, n in self.local_subscribers.items() if n > 0 and c.startswith(prefix)}


class InMemoryBroadcaster(Broadcaster):
    def __init__(self) -> None:
        super().__init__()
        self._queues: dict[str, set[asyncio.Queue]] = defaultdict(set)

    async def publish(self, channel: str, message: dict[str, Any]) -> None:
        for q in list(self._queues.get(channel, ())):
            if q.full():  # slow consumer: drop the oldest message instead of blocking everyone
                q.get_nowait()
            q.put_nowait(message)

    @asynccontextmanager
    async def subscribe(self, channel: str) -> AsyncIterator[AsyncIterator[dict[str, Any]]]:
        q: asyncio.Queue = asyncio.Queue(maxsize=200)
        self._queues[channel].add(q)
        self.local_subscribers[channel] += 1

        async def gen() -> AsyncIterator[dict[str, Any]]:
            while True:
                yield await q.get()

        try:
            yield gen()
        finally:
            self._queues[channel].discard(q)
            self.local_subscribers[channel] -= 1


class RedisBroadcaster(Broadcaster):
    def __init__(self, url: str) -> None:
        super().__init__()
        import redis.asyncio as redis

        self._redis = redis.from_url(url, decode_responses=True)

    async def publish(self, channel: str, message: dict[str, Any]) -> None:
        await self._redis.publish(channel, json.dumps(message, default=str))

    @asynccontextmanager
    async def subscribe(self, channel: str) -> AsyncIterator[AsyncIterator[dict[str, Any]]]:
        pubsub = self._redis.pubsub()
        await pubsub.subscribe(channel)
        self.local_subscribers[channel] += 1

        async def gen() -> AsyncIterator[dict[str, Any]]:
            async for msg in pubsub.listen():
                if msg.get("type") == "message":
                    yield json.loads(msg["data"])

        try:
            yield gen()
        finally:
            self.local_subscribers[channel] -= 1
            await pubsub.unsubscribe(channel)
            await pubsub.aclose()

    async def close(self) -> None:
        await self._redis.aclose()


def make_broadcaster(redis_url: str | None) -> Broadcaster:
    return RedisBroadcaster(redis_url) if redis_url else InMemoryBroadcaster()
