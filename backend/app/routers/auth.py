from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_db
from ..models import User
from ..schemas import LoginIn, RegisterIn, UserOut
from ..security import DUMMY_HASH, clear_session, current_user, hash_password, set_session, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])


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
    except IntegrityError:  # two sign-ups raced for the same name
        await db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, {"field": "username", "message": "That username is already taken"})
    await db.refresh(user)
    set_session(response, user.id, request.app.state.settings)
    return user


@router.post("/login", response_model=UserOut)
async def login(body: LoginIn, request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    ident = body.login.strip().lower()
    user = await db.scalar(select(User).where(or_(func.lower(User.username) == ident, User.email == ident)))
    # Always run a hash check so response time doesn't reveal whether the account exists.
    ok = verify_password(user.password_hash if user else DUMMY_HASH, body.password)
    if not user or not ok:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong username/email or password")
    set_session(response, user.id, request.app.state.settings)
    return user


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(request: Request, response: Response):
    clear_session(response, request.app.state.settings)


@router.get("/me", response_model=UserOut)
async def me(user: User = Depends(current_user)):
    return user