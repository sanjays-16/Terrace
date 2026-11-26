from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_db, get_translator
from ..schemas import TranslateIn, TranslateOut
from ..services.translation import Translator, translate_cached

router = APIRouter(prefix="/api", tags=["i18n"])


@router.get("/locales")
async def locales(request: Request):
    s = request.app.state.settings
    return {"default": s.default_locale, "supported": s.supported_locales,
            "comment_translation": request.app.state.translator.name}


@router.post("/translate", response_model=TranslateOut)
async def translate(body: TranslateIn, request: Request, db: AsyncSession = Depends(get_db),
                    translator: Translator = Depends(get_translator)):
    if body.target not in request.app.state.settings.supported_locales:
        raise HTTPException(422, f"Unsupported target language: {body.target}")
    try:
        text, cached = await translate_cached(db, translator, body.text, body.target, body.source)
    except Exception as exc:  # provider down or quota hit: tell the client, don't 500 silently
        raise HTTPException(502, "Translation service unavailable") from exc
    return TranslateOut(translated=text, target=body.target, provider=translator.name, cached=cached)
