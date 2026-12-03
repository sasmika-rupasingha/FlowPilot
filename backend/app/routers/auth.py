from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from .. import models as m
from ..config import get_settings
from ..db import get_db
from ..deps import current_user, workspace
from ..errors import ApiError
from ..schemas import LoginIn, RegisterIn, WorkspaceIn
from ..security import (
    SESSION_COOKIE,
    clear_auth_cookies,
    hash_password,
    limiter,
    new_id,
    new_token,
    session_expiry,
    set_auth_cookies,
    set_csrf_cookie,
    token_hash,
    verify_password,
)

router = APIRouter(tags=["auth"])


def _limit(request: Request, action: str) -> None:
    ip = request.client.host if request.client else "unknown"
    if not limiter.allow(f"{action}:{ip}", get_settings().auth_rate_limit_per_minute):
        raise ApiError(429, "rate_limited", "Too many attempts. Please wait a minute and try again.")


def _me(db: Session, user: m.User) -> dict:
    ws = db.scalar(select(m.Workspace).where(m.Workspace.owner_id == user.id))
    return {
        "id": user.id,
        "name": user.name,
        "first": user.first,
        "email": user.email,
        "workspace": {"id": ws.id, "name": ws.name, "currency": ws.currency, "invoicePrefix": ws.invoice_prefix}
        if ws
        else None,
    }


def _start(db: Session, response: Response, user: m.User) -> None:
    token = new_token()
    db.add(m.AuthSession(token_hash=token_hash(token), user_id=user.id, expires_at=session_expiry()))
    db.commit()
    set_auth_cookies(response, token)


@router.post("/auth/register", status_code=201)
def register(body: RegisterIn, request: Request, response: Response, db: Session = Depends(get_db)) -> dict:
    _limit(request, "register")
    email = body.email.lower()
    if db.scalar(select(func.count()).select_from(m.User).where(m.User.email == email)):
        raise ApiError(409, "email_taken", "An account with this email already exists. Try signing in.")
    first = body.name.split()[0]
    user = m.User(id=new_id(), email=email, password_hash=hash_password(body.password), name=body.name, first=first)
    db.add(user)
    db.flush()
    ws = m.Workspace(id=new_id(), owner_id=user.id, name=body.workspace or f"{first}'s studio")
    db.add(ws)
    db.flush()
    # You are the first team member, so tasks can be assigned straight away.
    db.add(m.Person(id=new_id(), ws_id=ws.id, name=body.name, email=email, role="Owner"))
    db.add(
        m.Rule(
            id=new_id(),
            ws_id=ws.id,
            name="Done means review first",
            enabled=False,
            trigger={"event": "moved", "status": "done", "tag": "client"},
            actions=[
                {"type": "move", "status": "review"},
                {"type": "notify", "message": "“{title}” is ready for a client review."},
            ],
        )
    )
    _start(db, response, user)
    return _me(db, user)


@router.post("/auth/login")
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)) -> dict:
    _limit(request, "login")
    user = db.scalar(select(m.User).where(m.User.email == body.email.lower()))
    if not verify_password(user.password_hash if user else None, body.password) or not user:
        raise ApiError(401, "bad_credentials", "That email and password don't match.")
    _start(db, response, user)
    return _me(db, user)


@router.post("/auth/logout", status_code=204)
def logout(
    request: Request, response: Response, db: Session = Depends(get_db), _: m.User = Depends(current_user)
) -> Response:
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        db.execute(delete(m.AuthSession).where(m.AuthSession.token_hash == token_hash(token)))
        db.commit()
    response.status_code = 204
    clear_auth_cookies(response)
    return response


@router.get("/auth/me")
def me(user: m.User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    return _me(db, user)


@router.get("/auth/csrf", status_code=204)
def csrf(response: Response) -> Response:
    set_csrf_cookie(response)
    response.status_code = 204
    return response


@router.put("/workspace")
def save_workspace(
    body: WorkspaceIn,
    user: m.User = Depends(current_user),
    ws: m.Workspace = Depends(workspace),
    db: Session = Depends(get_db),
) -> dict:
    ws.name, ws.currency, ws.invoice_prefix = body.name, body.currency, body.invoice_prefix
    db.commit()
    return _me(db, user)
