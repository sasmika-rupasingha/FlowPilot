"""Tables. Everything except users/sessions belongs to a workspace (ws_id) and every query filters by it."""

from datetime import UTC, datetime

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base


def utcnow() -> datetime:
    return datetime.now(UTC)


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(200))
    name: Mapped[str] = mapped_column(String(120))
    first: Mapped[str] = mapped_column(String(60))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class AuthSession(Base):
    __tablename__ = "auth_sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Workspace(Base):
    __tablename__ = "workspaces"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    currency: Mapped[str] = mapped_column(String(3), default="LKR")
    invoice_prefix: Mapped[str] = mapped_column(String(10), default="INV")
    next_invoice: Mapped[int] = mapped_column(Integer, default=1)


class InWorkspace:
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    ws_id: Mapped[str] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"), index=True)


class Person(InWorkspace, Base):
    """A team member who can be assigned work. (Not a login: the workspace owner manages the team.)"""

    __tablename__ = "people"
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(254), default="")
    role: Mapped[str] = mapped_column(String(60), default="")
    hourly_rate: Mapped[int] = mapped_column(Integer, default=0)  # whole currency units
    capacity: Mapped[int] = mapped_column(Integer, default=360)  # minutes of focused work per weekday
    color: Mapped[str] = mapped_column(String(20), default="#3D6600")


class Client(InWorkspace, Base):
    __tablename__ = "clients"
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(254), default="")
    address: Mapped[str] = mapped_column(Text, default="")
    hourly_rate: Mapped[int | None] = mapped_column(Integer, nullable=True)  # overrides people's rates when set


class Project(InWorkspace, Base):
    __tablename__ = "projects"
    client_id: Mapped[str | None] = mapped_column(ForeignKey("clients.id", ondelete="SET NULL"), nullable=True)
    name: Mapped[str] = mapped_column(String(120))
    color: Mapped[str] = mapped_column(String(20), default="#3D6600")


class Task(InWorkspace, Base):
    __tablename__ = "tasks"
    project_id: Mapped[str | None] = mapped_column(ForeignKey("projects.id", ondelete="SET NULL"), nullable=True)
    title: Mapped[str] = mapped_column(String(300))
    notes: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(10), default="todo")  # todo | doing | review | done
    priority: Mapped[int] = mapped_column(Integer, default=2)  # 1 high, 2 normal, 3 low
    assignee_id: Mapped[str | None] = mapped_column(ForeignKey("people.id", ondelete="SET NULL"), nullable=True)
    due: Mapped[str | None] = mapped_column(String(10), nullable=True)
    due_time: Mapped[str | None] = mapped_column(String(5), nullable=True)
    estimate: Mapped[int] = mapped_column(Integer, default=0)  # minutes
    tags: Mapped[list] = mapped_column(JSON, default=list)
    position: Mapped[float] = mapped_column(Float, default=0)
    overdue_fired: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class TimeEntry(InWorkspace, Base):
    __tablename__ = "time_entries"
    task_id: Mapped[str | None] = mapped_column(ForeignKey("tasks.id", ondelete="SET NULL"), nullable=True)
    project_id: Mapped[str | None] = mapped_column(ForeignKey("projects.id", ondelete="SET NULL"), nullable=True)
    person_id: Mapped[str | None] = mapped_column(ForeignKey("people.id", ondelete="SET NULL"), nullable=True)
    date: Mapped[str] = mapped_column(String(10), index=True)
    minutes: Mapped[int] = mapped_column(Integer)
    note: Mapped[str] = mapped_column(String(300), default="")
    billable: Mapped[bool] = mapped_column(Boolean, default=True)
    invoice_id: Mapped[str | None] = mapped_column(String(40), nullable=True)


class Rule(InWorkspace, Base):
    """When <trigger> (and conditions) then <actions>. See rules.py."""

    __tablename__ = "rules"
    name: Mapped[str] = mapped_column(String(120))
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    trigger: Mapped[dict] = mapped_column(JSON)
    actions: Mapped[list] = mapped_column(JSON)
    runs: Mapped[int] = mapped_column(Integer, default=0)


class Event(InWorkspace, Base):
    """Activity feed: changes, automation runs and notifications."""

    __tablename__ = "events"
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    kind: Mapped[str] = mapped_column(String(20))  # activity | automation | notify
    text: Mapped[str] = mapped_column(Text)
    task_id: Mapped[str | None] = mapped_column(String(40), nullable=True)
    read: Mapped[bool] = mapped_column(Boolean, default=False)


class Invoice(InWorkspace, Base):
    __tablename__ = "invoices"
    client_id: Mapped[str] = mapped_column(ForeignKey("clients.id", ondelete="CASCADE"))
    number: Mapped[str] = mapped_column(String(30))
    issued: Mapped[str] = mapped_column(String(10))
    due: Mapped[str] = mapped_column(String(10))
    period_from: Mapped[str] = mapped_column(String(10))
    period_to: Mapped[str] = mapped_column(String(10))
    lines: Mapped[list] = mapped_column(JSON)
    total: Mapped[int] = mapped_column(Integer)  # in cents
    currency: Mapped[str] = mapped_column(String(3))
    status: Mapped[str] = mapped_column(String(10), default="draft")  # draft | sent | paid
