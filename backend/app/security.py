"""Passwords and sessions.

* Passwords are hashed with Argon2id (never stored in plain text).
* A signed JWT is kept in an httpOnly cookie, so page scripts can't read it.
"""

from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from fastapi import Depends, HTTPException, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from .config import Settings
from .deps import get_db
from .models import User

_hasher = PasswordHasher()
_ALGO = "HS256"


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerifyMismatchError, InvalidHashError):
        return False


# Used to keep login timing the same whether or not the user exists.
DUMMY_HASH = hash_password("timing-equaliser-not-a-real-password")


def create_token(user_id: int, settings: Settings) -> str:
    now = datetime.now(timezone.utc)
    payload = {"sub": str(user_id), "iat": now, "exp": now + timedelta(days=settings.session_days)}
    return jwt.encode(payload, settings.jwt_secret, algorithm=_ALGO)


def sign_purpose(data: dict, purpose: str, minutes: int, settings: Settings) -> str:
    """Short-lived signed token for one job (e.g. finishing a phone sign-up, OAuth state)."""
    now = datetime.now(timezone.utc)
    payload = {**data, "purpose": purpose, "iat": now, "exp": now + timedelta(minutes=minutes)}
    return jwt.encode(payload, settings.jwt_secret, algorithm=_ALGO)


def read_purpose(token: str, purpose: str, settings: Settings) -> dict | None:
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[_ALGO])
    except jwt.PyJWTError:
        return None
    return payload if payload.get("purpose") == purpose else None


def read_token(token: str, settings: Settings) -> int | None:
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[_ALGO])
        if "purpose" in payload:  # a purpose token must never work as a session
            return None
        return int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        return None


def set_session(response: Response, user_id: int, settings: Settings) -> None:
    response.set_cookie(
        settings.session_cookie,
        create_token(user_id, settings),
        max_age=settings.session_days * 86400,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )


def clear_session(response: Response, settings: Settings) -> None:
    response.delete_cookie(settings.session_cookie, path="/")


async def current_user_optional(request: Request, db: AsyncSession = Depends(get_db)) -> User | None:
    settings: Settings = request.app.state.settings
    token = request.cookies.get(settings.session_cookie)
    if not token:
        return None
    user_id = read_token(token, settings)
    return await db.get(User, user_id) if user_id else None


async def current_user(user: User | None = Depends(current_user_optional)) -> User:
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Log in to do that")
    return user