from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints, field_validator, model_validator
from pydantic.alias_generators import to_camel

Id = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,40}$")]
Date = Annotated[str, StringConstraints(pattern=r"^\d{4}-\d{2}-\d{2}$")]
Time = Annotated[str, StringConstraints(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")]
Color = Annotated[str, StringConstraints(pattern=r"^#[0-9A-Fa-f]{6}$")]
Tag = Annotated[str, StringConstraints(pattern=r"^[\w-]{1,30}$")]
Status = Literal["todo", "doing", "review", "done"]


class Camel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, str_strip_whitespace=True)


class RegisterIn(Camel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(min_length=10, max_length=200)
    workspace: str = Field(default="", max_length=120)


class LoginIn(Camel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)


class WorkspaceIn(Camel):
    name: str = Field(min_length=1, max_length=120)
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    invoice_prefix: str = Field(pattern=r"^[A-Z0-9-]{1,10}$")


class PersonIn(Camel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr | Literal[""] = ""
    role: str = Field(default="", max_length=60)
    hourly_rate: int = Field(default=0, ge=0, le=1_000_000)
    capacity: int = Field(default=360, ge=0, le=720)
    color: Color = "#3D6600"


class ClientIn(Camel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr | Literal[""] = ""
    address: str = Field(default="", max_length=500)
    hourly_rate: int | None = Field(default=None, ge=0, le=1_000_000)


class ProjectIn(Camel):
    name: str = Field(min_length=1, max_length=120)
    client_id: Id | None = None
    color: Color = "#3D6600"


class TaskIn(Camel):
    title: str = Field(min_length=1, max_length=300)
    notes: str = Field(default="", max_length=5000)
    status: Status = "todo"
    priority: Literal[1, 2, 3] = 2
    project_id: Id | None = None
    assignee_id: Id | None = None
    due: Date | None = None
    due_time: Time | None = None
    estimate: int = Field(default=0, ge=0, le=10_000)
    tags: list[Tag] = Field(default_factory=list, max_length=10)

    @field_validator("tags")
    @classmethod
    def unique_tags(cls, v: list[str]) -> list[str]:
        return list(dict.fromkeys(t.lower() for t in v))


class MoveIn(Camel):
    status: Status
    position: float = Field(ge=-1e9, le=1e9)


class TimeIn(Camel):
    task_id: Id | None = None
    project_id: Id | None = None
    person_id: Id | None = None
    date: Date
    minutes: int = Field(ge=1, le=24 * 60)
    note: str = Field(default="", max_length=300)
    billable: bool = True


class Trigger(Camel):
    event: Literal["created", "moved", "overdue"]
    status: Status | None = None
    project_id: Id | None = None
    tag: Tag | None = None
    priority: Literal[1, 2, 3] | None = None


class Action(Camel):
    type: Literal["assign", "tag", "due", "move", "priority", "estimate", "notify"]
    person_id: Id | None = None
    tag: Tag | None = None
    days: int | None = Field(default=None, ge=0, le=365)
    status: Status | None = None
    value: Literal[1, 2, 3] | None = None
    minutes: int | None = Field(default=None, ge=0, le=10_000)
    message: str | None = Field(default=None, max_length=200)

    @model_validator(mode="after")
    def has_argument(self) -> "Action":
        need = {
            "assign": "person_id",
            "tag": "tag",
            "due": "days",
            "move": "status",
            "priority": "value",
            "estimate": "minutes",
            "notify": "message",
        }[self.type]
        if getattr(self, need) in (None, ""):
            raise ValueError(f"The '{self.type}' action needs {need}.")
        return self


class RuleIn(Camel):
    name: str = Field(min_length=1, max_length=120)
    enabled: bool = True
    trigger: Trigger
    actions: list[Action] = Field(min_length=1, max_length=6)


class InvoiceIn(Camel):
    client_id: Id
    period_from: Date
    period_to: Date
    due_days: int = Field(default=14, ge=0, le=120)

    @model_validator(mode="after")
    def order(self) -> "InvoiceIn":
        if self.period_to < self.period_from:
            raise ValueError("The end of the period is before the start.")
        return self


class InvoiceStatusIn(Camel):
    status: Literal["draft", "sent", "paid"]
