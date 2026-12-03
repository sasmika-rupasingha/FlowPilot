from datetime import UTC, datetime

from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import models as m
from .db import get_db
from .errors import ApiError, not_found
from .security import SESSION_COOKIE, csrf_ok, token_hash

UNSAFE = {"POST", "PUT", "PATCH", "DELETE"}


def current_user(request: Request, db: Session = Depends(get_db)) -> m.User:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise ApiError(401, "unauthenticated", "Please sign in.")
    sess = db.get(m.AuthSession, token_hash(token))
    expires = (
        sess.expires_at if sess and sess.expires_at.tzinfo else (sess.expires_at.replace(tzinfo=UTC) if sess else None)
    )
    if not sess or expires < datetime.now(UTC):
        raise ApiError(401, "unauthenticated", "Your session has ended. Please sign in again.")
    user = db.get(m.User, sess.user_id)
    if not user:
        raise ApiError(401, "unauthenticated", "Please sign in.")
    if request.method in UNSAFE and not csrf_ok(request):
        raise ApiError(403, "csrf", "This request could not be verified. Refresh the page and try again.")
    return user


def workspace(user: m.User = Depends(current_user), db: Session = Depends(get_db)) -> m.Workspace:
    ws = db.scalar(select(m.Workspace).where(m.Workspace.owner_id == user.id))
    if not ws:
        raise ApiError(404, "no_workspace", "No workspace found for this account.")
    return ws


def in_ws(db: Session, model, id_: str | None, ws: m.Workspace, what: str):
    """Fetch a row only if it is in this workspace. Other workspaces' ids look exactly like missing ones."""
    row = db.get(model, id_) if id_ else None
    if not row or row.ws_id != ws.id:
        raise not_found(what)
    return row
