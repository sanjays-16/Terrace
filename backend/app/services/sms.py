"""Sending SMS codes.

console -> prints the code in the backend terminal (development only, costs nothing)
twilio  -> real SMS through Twilio's Messages API
"""

import logging

import httpx

from ..config import Settings

log = logging.getLogger("terrace.sms")


class SmsSender:
    name = "console"
    dev_mode = True

    async def send(self, phone: str, text: str) -> None:
        log.warning("DEV SMS to %s: %s", phone, text)

    async def close(self) -> None:
        return None


class TwilioSender(SmsSender):
    name = "twilio"
    dev_mode = False

    def __init__(self, sid: str, token: str, from_number: str) -> None:
        self._from = from_number
        self._client = httpx.AsyncClient(base_url=f"https://api.twilio.com/2010-04-01/Accounts/{sid}",
                                         auth=(sid, token), timeout=10)

    async def send(self, phone: str, text: str) -> None:
        r = await self._client.post("/Messages.json", data={"To": phone, "From": self._from, "Body": text})
        r.raise_for_status()

    async def close(self) -> None:
        await self._client.aclose()


def make_sms_sender(settings: Settings) -> SmsSender:
    if settings.sms_provider == "twilio":
        if not (settings.twilio_account_sid and settings.twilio_auth_token and settings.twilio_from_number):
            raise ValueError("SMS_PROVIDER=twilio needs TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER")
        return TwilioSender(settings.twilio_account_sid, settings.twilio_auth_token, settings.twilio_from_number)
    return SmsSender()
