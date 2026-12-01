"""Google sign-in (OAuth 2.0 authorization code flow with PKCE).

Docs: https://developers.google.com/identity/protocols/oauth2/web-server
"""

import base64
import hashlib
import secrets
from dataclasses import dataclass
from urllib.parse import urlencode

import httpx

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"


@dataclass
class GoogleProfile:
    sub: str
    email: str | None
    email_verified: bool
    name: str | None


def new_pkce() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return verifier, challenge


def authorize_url(client_id: str, redirect_uri: str, state: str, challenge: str) -> str:
    return AUTH_URL + "?" + urlencode({
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
        "prompt": "select_account",
    })


async def fetch_profile(code: str, verifier: str, client_id: str, client_secret: str, redirect_uri: str) -> GoogleProfile:
    """Swap the one-time code for tokens, then read the user's profile."""
    async with httpx.AsyncClient(timeout=10) as client:
        tok = await client.post(TOKEN_URL, data={
            "code": code, "client_id": client_id, "client_secret": client_secret,
            "redirect_uri": redirect_uri, "grant_type": "authorization_code", "code_verifier": verifier,
        })
        tok.raise_for_status()
        access = tok.json()["access_token"]
        info = await client.get(USERINFO_URL, headers={"Authorization": f"Bearer {access}"})
        info.raise_for_status()
        data = info.json()
    return GoogleProfile(sub=str(data["sub"]), email=data.get("email"),
                         email_verified=bool(data.get("email_verified")), name=data.get("name"))
