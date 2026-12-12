"""Redis-backed primitives shared by every process: rate limits, locks, budgets, pub/sub."""

import json
import logging
import time
from contextlib import contextmanager
from typing import Iterator

import redis

from app.config import settings

log = logging.getLogger(__name__)

r = redis.Redis.from_url(settings.redis_url, decode_responses=True)


def rate_limit(bucket: str, per_minute: int, max_wait_s: float = 180, cost: int = 1) -> None:
    """Block until `cost` units fit in a fixed one-minute window shared by all workers.
    A single request larger than the whole window is admitted alone in a fresh window."""
    deadline = time.monotonic() + max_wait_s
    cost = max(1, min(cost, per_minute))
    while True:
        window = int(time.time() // 60)
        key = f"rl:{bucket}:{window}"
        used = r.incrby(key, cost)
        if used == cost:
            r.expire(key, 90)
        if used <= per_minute:
            return
        r.decrby(key, cost)
        if time.monotonic() > deadline:
            raise TimeoutError(f"rate limit wait exceeded for {bucket}")
        time.sleep(max(0.2, 60 - time.time() % 60))


@contextmanager
def redis_lock(name: str, ttl_s: int = 600, blocking: bool = False, wait_s: float | None = None) -> Iterator[bool]:
    """Distributed lock with a TTL (a crashed holder can never wedge it forever).
    Yields True if acquired. Non-blocking by default; `wait_s` bounds a blocking wait."""
    lock = r.lock(f"lock:{name}", timeout=ttl_s)
    acquired = lock.acquire(blocking=blocking or wait_s is not None, blocking_timeout=wait_s)
    try:
        yield acquired
    finally:
        if acquired:
            try:
                lock.release()
            except redis.exceptions.LockError:
                pass


class BudgetExceeded(RuntimeError):
    pass


OLOSTEP_SPENT_KEY = "olostep:credits_spent"


def olostep_reserve(credits: int) -> None:
    """Reserve credits against the hard budget before a call; raises if it would overflow."""
    spent = r.incrby(OLOSTEP_SPENT_KEY, credits)
    if spent > settings.olostep_credit_budget:
        r.decrby(OLOSTEP_SPENT_KEY, credits)
        raise BudgetExceeded(
            f"Olostep credit budget reached ({spent - credits}/{settings.olostep_credit_budget})"
        )


def olostep_adjust(delta: int) -> None:
    if delta:
        r.incrby(OLOSTEP_SPENT_KEY, delta)


def olostep_spent() -> int:
    return int(r.get(OLOSTEP_SPENT_KEY) or 0)


def publish(channel: str, payload: dict) -> None:
    try:
        r.publish(channel, json.dumps(payload, default=str))
    except redis.RedisError:
        log.warning("publish failed on %s", channel, exc_info=True)


def cache_get(key: str):
    raw = r.get(f"cache:{key}")
    return json.loads(raw) if raw else None


def cache_set(key: str, value, ttl_s: int) -> None:
    r.set(f"cache:{key}", json.dumps(value, default=str), ex=ttl_s)
