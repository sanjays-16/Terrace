import hashlib
import hmac
import logging
import re
import secrets
from datetime import datetime, timedelta, timezone

import phonenumbers
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import RedirectResponse
from sqlalchemy import func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import Settings
from ..deps import get_db
from ..models import PhoneCode, User
from ..schemas import (
    LoginIn, PhoneCompleteIn, PhoneStartIn, PhoneStartOut, PhoneVerifyIn, PhoneVerifyOut, ProvidersOut,
    RegisterIn, UserOut,
)
from ..security import (
    DUMMY_HASH, clear_session, current_user, hash_password, read_purpose, set_session, sign_purpose, verify_password,
)
from ..services import google_oauth

router = APIRouter(prefix="/api/auth", tags=["auth"])
log = logging.getLogger("terrace.auth")

CODE_TTL = timedelta(minutes=10)
RESEND_AFTER = timedelta(seconds=30)
MAX_SENDS_PER_HOUR = 5
MAX_ATTEMPTS = 5
OAUTH_COOKIE = "terrace_oauth"


def _settings(request: Request) -> Settings:
    return request.app.state.settings


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(dt: datetime) -> datetime:
    # SQLite returns naive datetimes; Postgres returns aware ones.
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


async def _unique_username(db: AsyncSession, base: str) -> str:
    """Turn a name or email into a free username, e.g. 'Sanjay S' -> 'SanjayS' or 'SanjayS_482'."""
    clean = re.sub(r"[^A-Za-z0-9_]", "", base)[:18] or "fan"
    if len(clean) < 3:
        clean = (clean + "fan")[:18]
    candidate = clean
    for _ in range(20):
        taken = await db.scalar(select(User.id).where(func.lower(User.username) == candidate.lower()))
        if not taken:
            return candidate
        candidate = f"{clean}_{secrets.randbelow(9000) + 1000}"
    return f"fan_{secrets.token_hex(4)}"


# ---- providers ---------------------------------------------------------------

@router.get("/providers", response_model=ProvidersOut)
async def providers(request: Request):
    s = _settings(request)
    return ProvidersOut(google=bool(s.google_client_id and s.google_client_secret), phone=True,
                        phone_dev_mode=request.app.state.sms.dev_mode)


# ---- email + password ----------------------------------------------------------

@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
async def register(body: RegisterIn, request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    username, email = body.username.strip(), body.email.strip().lower()
    taken = await db.scalar(select(User).where(or_(func.lower(User.username) == username.lower(), User.email == email)))
    if taken:
        field = "username" if taken.username.lower() == username.lower() else "email"
        raise HTTPException(status.HTTP_409_CONFLICT, {"field": field, "message": f"That {field} is already taken"})

    user = User(username=username, email=email, password_hash=hash_password(body.password))
    db.add(user)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, {"field": "username", "message": "That username is already taken"})
    await db.refresh(user)
    set_session(response, user.id, _settings(request))
    return user


@router.post("/login", response_model=UserOut)
async def login(body: LoginIn, request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    ident = body.login.strip().lower()
    user = await db.scalar(select(User).where(or_(func.lower(User.username) == ident, User.email == ident)))
    # Always run a hash check so response time doesn't reveal whether the account exists.
    ok = verify_password(user.password_hash if user and user.password_hash else DUMMY_HASH, body.password)
    if not user or not user.password_hash or not ok:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong username/email or password")
    set_session(response, user.id, _settings(request))
    return user


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(request: Request, response: Response):
    clear_session(response, _settings(request))


@router.get("/me", response_model=UserOut)
async def me(user: User = Depends(current_user)):
    return user


# ---- phone (SMS code) ----------------------------------------------------------

def normalise_phone(raw: str) -> str:
    try:
        num = phonenumbers.parse(raw.strip(), None)  # needs the +country code
    except phonenumbers.NumberParseException:
        num = None
    if not num or not phonenumbers.is_valid_number(num):
        raise HTTPException(422, {"field": "phone", "message": "Enter a valid number with country code, e.g. +49 151 1234567"})
    return phonenumbers.format_number(num, phonenumbers.PhoneNumberFormat.E164)


def _code_hash(phone: str, code: str, settings: Settings) -> str:
    return hmac.new(settings.jwt_secret.encode(), f"{phone}:{code}".encode(), hashlib.sha256).hexdigest()


@router.post("/phone/start", response_model=PhoneStartOut)
async def phone_start(body: PhoneStartIn, request: Request, db: AsyncSession = Depends(get_db)):
    """Send a 6-digit code. Works for both sign-up and log-in."""
    phone = normalise_phone(body.phone)
    now = _now()
    recent = list(await db.scalars(select(PhoneCode).where(PhoneCode.phone == phone,
                                                          PhoneCode.created_at > now - timedelta(hours=1))
                                   .order_by(PhoneCode.created_at.desc())))
    if recent:
        wait = (_aware(recent[0].created_at) + RESEND_AFTER - now).total_seconds()
        if wait > 0:
            raise HTTPException(429, {"message": "Please wait before requesting another code", "retry_after": int(wait) + 1})
    if len(recent) >= MAX_SENDS_PER_HOUR:
        raise HTTPException(429, {"message": "Too many codes requested. Try again in an hour.", "retry_after": 3600})

    code = f"{secrets.randbelow(10**6):06d}"
    await db.execute(update(PhoneCode).where(PhoneCode.phone == phone, PhoneCode.used.is_(False)).values(used=True))
    db.add(PhoneCode(phone=phone, code_hash=_code_hash(phone, code, _settings(request)), expires_at=now + CODE_TTL))
    await db.commit()

    sms = request.app.state.sms
    try:
        await sms.send(phone, f"{code} is your Terrace code. It expires in 10 minutes.")
    except Exception as exc:
        log.exception("SMS send failed")
        raise HTTPException(502, "Couldn't send the SMS. Try again.") from exc
    return PhoneStartOut(phone=phone, expires_in=int(CODE_TTL.total_seconds()), resend_in=int(RESEND_AFTER.total_seconds()),
                         dev_code=code if sms.dev_mode else None)


@router.post("/phone/verify", response_model=PhoneVerifyOut)
async def phone_verify(body: PhoneVerifyIn, request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    settings = _settings(request)
    phone = normalise_phone(body.phone)
    row = await db.scalar(select(PhoneCode).where(PhoneCode.phone == phone, PhoneCode.used.is_(False))
                          .order_by(PhoneCode.created_at.desc()))
    if not row or _aware(row.expires_at) < _now():
        raise HTTPException(400, {"code": "expired", "message": "This code has expired. Request a new one."})
    if row.attempts >= MAX_ATTEMPTS:
        raise HTTPException(429, {"code": "locked", "message": "Too many wrong codes. Request a new one."})
    if not hmac.compare_digest(row.code_hash, _code_hash(phone, body.code, settings)):
        row.attempts += 1
        await db.commit()
        raise HTTPException(400, {"code": "wrong", "message": "Wrong code", "attempts_left": MAX_ATTEMPTS - row.attempts})

    row.used = True
    await db.commit()

    user = await db.scalar(select(User).where(User.phone == phone))
    if user:
        set_session(response, user.id, settings)
        return PhoneVerifyOut(status="logged_in", user=UserOut.model_validate(user))
    return PhoneVerifyOut(
        status="needs_username",
        signup_token=sign_purpose({"phone": phone}, "phone_signup", 15, settings),
        suggested_username=await _unique_username(db, f"fan_{secrets.randbelow(9000) + 1000}"),
    )


@router.post("/phone/complete", response_model=UserOut, status_code=status.HTTP_201_CREATED)
async def phone_complete(body: PhoneCompleteIn, request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    settings = _settings(request)
    claims = read_purpose(body.signup_token, "phone_signup", settings)
    if not claims:
        raise HTTPException(400, {"code": "expired", "message": "Sign-up expired. Start again."})
    phone = claims["phone"]

    existing = await db.scalar(select(User).where(User.phone == phone))
    if existing:  # finished in another tab
        set_session(response, existing.id, settings)
        return existing
    if await db.scalar(select(User.id).where(func.lower(User.username) == body.username.lower())):
        raise HTTPException(409, {"field": "username", "message": "That username is already taken"})

    user = User(username=body.username, phone=phone)
    db.add(user)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, {"field": "username", "message": "That username is already taken"})
    await db.refresh(user)
    set_session(response, user.id, settings)
    return user


# ---- Google -----------------------------------------------------------------

def _safe_next(next_path: str | None) -> str:
    return next_path if next_path and next_path.startswith("/") and not next_path.startswith("//") else "/"


def _frontend(settings: Settings, locale: str | None, path: str) -> str:
    prefix = f"/{locale}" if locale and locale != settings.default_locale and locale in settings.supported_locales else ""
    return settings.frontend_url.rstrip("/") + (prefix + path if path != "/" or not prefix else prefix)


@router.get("/google/start")
async def google_start(request: Request, next: str | None = None, locale: str | None = None):
    s = _settings(request)
    if not (s.google_client_id and s.google_client_secret):
        raise HTTPException(503, "Google sign-in isn't configured (set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET)")
    state = secrets.token_urlsafe(24)
    verifier, challenge = google_oauth.new_pkce()
    redirect_uri = s.public_api_url.rstrip("/") + "/api/auth/google/callback"
    resp = RedirectResponse(google_oauth.authorize_url(s.google_client_id, redirect_uri, state, challenge), status_code=302)
    resp.set_cookie(
        OAUTH_COOKIE,
        sign_purpose({"state": state, "verifier": verifier, "next": _safe_next(next), "locale": locale}, "google_oauth", 10, s),
        max_age=600, httponly=True, secure=s.cookie_secure, samesite="lax", path="/api/auth/google",
    )
    return resp


@router.get("/google/callback")
async def google_callback(request: Request, code: str | None = None, state: str | None = None,
                          error: str | None = None, db: AsyncSession = Depends(get_db)):
    s = _settings(request)
    flow = read_purpose(request.cookies.get(OAUTH_COOKIE, ""), "google_oauth", s)
    locale = flow.get("locale") if flow else None

    def fail(reason: str) -> RedirectResponse:
        log.info("Google sign-in failed: %s", reason)
        r = RedirectResponse(_frontend(s, locale, "/login") + "?error=google", status_code=302)
        r.delete_cookie(OAUTH_COOKIE, path="/api/auth/google")
        return r

    if error or not code:
        return fail(error or "no code")
    if not flow or not state or not hmac.compare_digest(flow["state"], state):
        return fail("state mismatch")
    try:
        profile = await google_oauth.fetch_profile(code, flow["verifier"], s.google_client_id or "", s.google_client_secret or "",
                                                   s.public_api_url.rstrip("/") + "/api/auth/google/callback")
    except Exception:
        log.exception("Google token exchange failed")
        return fail("token exchange")

    email = profile.email.lower() if profile.email and profile.email_verified else None
    user = await db.scalar(select(User).where(User.google_sub == profile.sub))
    if not user and email:
        # Same verified email as an existing account: link Google to it.
        user = await db.scalar(select(User).where(User.email == email))
        if user:
            user.google_sub = profile.sub
    if not user:
        base = profile.name or (email.split("@")[0] if email else "fan")
        user = User(username=await _unique_username(db, base), email=email, google_sub=profile.sub)
        db.add(user)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        return fail("account conflict")
    await db.refresh(user)

    resp = RedirectResponse(_frontend(s, locale, flow["next"]), status_code=302)
    resp.delete_cookie(OAUTH_COOKIE, path="/api/auth/google")
    set_session(resp, user.id, s)
    return resp