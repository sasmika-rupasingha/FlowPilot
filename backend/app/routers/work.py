"""Board, tasks, team, clients, projects, time, invoices, workload, automations and the activity feed."""

from datetime import UTC, date, datetime, timedelta

from fastapi import APIRouter, Depends, Response
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from .. import models as m
from .. import rules as engine
from ..billing import Entry, invoice_lines, workload
from ..db import get_db
from ..deps import in_ws, workspace
from ..errors import ApiError
from ..schemas import ClientIn, Id, InvoiceIn, InvoiceStatusIn, MoveIn, PersonIn, ProjectIn, RuleIn, TaskIn, TimeIn
from ..security import new_id

router = APIRouter(tags=["work"])

STATUS_LABEL = {"todo": "To do", "doing": "Doing", "review": "Review", "done": "Done"}


def iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    return (dt if dt.tzinfo else dt.replace(tzinfo=UTC)).isoformat().replace("+00:00", "Z")


def today() -> date:
    return date.today()


# ---------- serialisers ----------


def task_json(t: m.Task) -> dict:
    return {
        "id": t.id,
        "title": t.title,
        "notes": t.notes,
        "status": t.status,
        "priority": t.priority,
        "projectId": t.project_id,
        "assigneeId": t.assignee_id,
        "due": t.due,
        "dueTime": t.due_time,
        "estimate": t.estimate,
        "tags": t.tags,
        "position": t.position,
        "createdAt": iso(t.created_at),
        "completedAt": iso(t.completed_at),
    }


def person_json(p: m.Person) -> dict:
    return {
        "id": p.id,
        "name": p.name,
        "email": p.email,
        "role": p.role,
        "hourlyRate": p.hourly_rate,
        "capacity": p.capacity,
        "color": p.color,
    }


def client_json(c: m.Client) -> dict:
    return {"id": c.id, "name": c.name, "email": c.email, "address": c.address, "hourlyRate": c.hourly_rate}


def project_json(p: m.Project) -> dict:
    return {"id": p.id, "name": p.name, "clientId": p.client_id, "color": p.color}


def rule_json(r: m.Rule, names: dict[str, str]) -> dict:
    return {
        "id": r.id,
        "name": r.name,
        "enabled": r.enabled,
        "trigger": r.trigger,
        "actions": r.actions,
        "runs": r.runs,
        "summary": engine.describe(r.trigger, r.actions, names),
    }


def event_json(e: m.Event) -> dict:
    return {"id": e.id, "at": iso(e.at), "kind": e.kind, "text": e.text, "taskId": e.task_id, "read": e.read}


def _names(db: Session, ws: m.Workspace) -> dict[str, str]:
    people = {p.id: p.name.split()[0] for p in db.scalars(select(m.Person).where(m.Person.ws_id == ws.id))}
    projects = {p.id: p.name for p in db.scalars(select(m.Project).where(m.Project.ws_id == ws.id))}
    return {**people, **projects}


def log(db: Session, ws: m.Workspace, text: str, kind: str = "activity", task_id: str | None = None) -> None:
    db.add(m.Event(id=new_id(), ws_id=ws.id, kind=kind, text=text, task_id=task_id, read=kind == "activity"))


# ---------- automations ----------


def _as_dict(t: m.Task) -> dict:
    return {
        "title": t.title,
        "project_id": t.project_id,
        "tags": list(t.tags or []),
        "priority": t.priority,
        "status": t.status,
    }


def run_rules(db: Session, ws: m.Workspace, event: str, task: m.Task, to_status: str | None = None) -> list[str]:
    rules = db.scalars(
        select(m.Rule).where(m.Rule.ws_id == ws.id, m.Rule.enabled.is_(True)).order_by(m.Rule.name)
    ).all()
    out = engine.run(
        [{"name": r.name, "enabled": r.enabled, "trigger": r.trigger, "actions": r.actions} for r in rules],
        event,
        _as_dict(task),
        today(),
        to_status,
    )
    for field, value in out.changes.items():
        if field == "assignee_id" and value and not db.get(m.Person, value):
            continue  # the person was removed since the rule was written
        setattr(task, field, value)
    if "status" in out.changes:
        task.completed_at = datetime.now(UTC) if task.status == "done" else None
    for name in out.fired:
        rule = next(r for r in rules if r.name == name)
        rule.runs += 1
        log(db, ws, f"Automation “{name}” ran on “{task.title}”.", "automation", task.id)
    for text in out.notices:
        log(db, ws, text, "notify", task.id)
    return out.fired


# ---------- board & tasks ----------


@router.get("/board")
def board(ws: m.Workspace = Depends(workspace), db: Session = Depends(get_db)) -> dict:
    q = lambda model: select(model).where(model.ws_id == ws.id)  # noqa: E731
    unread = (
        db.scalar(select(func.count()).select_from(m.Event).where(m.Event.ws_id == ws.id, m.Event.read.is_(False))) or 0
    )
    return {
        "tasks": [task_json(t) for t in db.scalars(q(m.Task).order_by(m.Task.position))],
        "projects": [project_json(p) for p in db.scalars(q(m.Project).order_by(m.Project.name))],
        "people": [person_json(p) for p in db.scalars(q(m.Person).order_by(m.Person.name))],
        "clients": [client_json(c) for c in db.scalars(q(m.Client).order_by(m.Client.name))],
        "unread": unread,
    }


def _check_refs(db: Session, ws: m.Workspace, body: TaskIn) -> None:
    if body.project_id:
        in_ws(db, m.Project, body.project_id, ws, "Project")
    if body.assignee_id:
        in_ws(db, m.Person, body.assignee_id, ws, "Person")


@router.post("/tasks", status_code=201)
def create_task(body: TaskIn, ws: m.Workspace = Depends(workspace), db: Session = Depends(get_db)) -> dict:
    _check_refs(db, ws, body)
    top = db.scalar(select(func.min(m.Task.position)).where(m.Task.ws_id == ws.id, m.Task.status == body.status)) or 0
    t = m.Task(id=new_id(), ws_id=ws.id, position=top - 1, **body.model_dump())
    db.add(t)
    db.flush()
    fired = run_rules(db, ws, "created", t)
    log(db, ws, f"Added “{t.title}”.", task_id=t.id)
    db.commit()
    return {**task_json(t), "automations": fired}


@router.put("/tasks/{task_id}")
def edit_task(task_id: Id, body: TaskIn, ws: m.Workspace = Depends(workspace), db: Session = Depends(get_db)) -> dict:
    t = in_ws(db, m.Task, task_id, ws, "Task")
    _check_refs(db, ws, body)
    before = t.status
    for k, v in body.model_dump().items():
        setattr(t, k, v)
    if t.due and t.due >= today().isoformat():
        t.overdue_fired = False
    fired = []
    if t.status != before:
        t.completed_at = datetime.now(UTC) if t.status == "done" else None
        fired = run_rules(db, ws, "moved", t, t.status)
    db.commit()
    return {**task_json(t), "automations": fired}


@router.post("/tasks/{task_id}/move")
def move_task(task_id: Id, body: MoveIn, ws: m.Workspace = Depends(workspace), db: Session = Depends(get_db)) -> dict:
    t = in_ws(db, m.Task, task_id, ws, "Task")
    before = t.status
    t.status, t.position = body.status, body.position
    fired = []
    if before != body.status:
        t.completed_at = datetime.now(UTC) if body.status == "done" else None
        log(db, ws, f"Moved “{t.title}” to {STATUS_LABEL[body.status]}.", task_id=t.id)
        fired = run_rules(db, ws, "moved", t, body.status)
    db.commit()
    return {**task_json(t), "automations": fired}


@router.delete("/tasks/{task_id}", status_code=204)
def delete_task(task_id: Id, ws: m.Workspace = Depends(workspace), db: Session = Depends(get_db)) -> Response:
    t = in_ws(db, m.Task, task_id, ws, "Task")
    log(db, ws, f"Deleted “{t.title}”.")
    db.delete(t)
    db.commit()
    return Response(status_code=204)


@router.post("/automations/check-overdue")
def check_overdue(ws: m.Workspace = Depends(workspace), db: Session = Depends(get_db)) -> dict:
    """Fires "overdue" rules once per task. Called when the board opens (and could be a scheduled job)."""
    # Claim the tasks in one UPDATE so two requests at the same moment (two tabs, a double
    # page load) can't both fire the rules: the second waits for the first's row locks, then
    # sees overdue_fired = true and claims nothing.
    claimed = db.scalars(
        update(m.Task)
        .where(
            m.Task.ws_id == ws.id,
            m.Task.status != "done",
            m.Task.due < today().isoformat(),
            m.Task.overdue_fired.is_(False),
        )
        .values(overdue_fired=True)
        .returning(m.Task.id)
        .execution_options(synchronize_session=False)
    ).all()
    late = db.scalars(select(m.Task).where(m.Task.id.in_(claimed))).all() if claimed else []
    fired = 0
    for t in late:
        fired += len(run_rules(db, ws, "overdue", t))
    db.commit()
    return {"checked": len(late), "fired": fired}


# ---------- people, clients, projects ----------


def _crud(model, body_cls, to_json, what: str, name: str):
    """Create / update / delete routes for a simple workspace-owned table."""

    @router.post(f"/{name}", status_code=201, name=f"create_{name}")
    def create(body: body_cls, ws: m.Workspace = Depends(workspace), db: Session = Depends(get_db)) -> dict:  # type: ignore[valid-type]
        if getattr(body, "client_id", None):
            in_ws(db, m.Client, body.client_id, ws, "Client")
        row = model(id=new_id(), ws_id=ws.id, **body.model_dump())
        db.add(row)
        log(db, ws, f"Added {what.lower()} {row.name}.")
        db.commit()
        return to_json(row)

    @router.put(f"/{name}/{{row_id}}", name=f"update_{name}")
    def update_(
        row_id: Id, body: body_cls, ws: m.Workspace = Depends(workspace), db: Session = Depends(get_db)
    ) -> dict:  # type: ignore[valid-type]
        row = in_ws(db, model, row_id, ws, what)
        if getattr(body, "client_id", None):
            in_ws(db, m.Client, body.client_id, ws, "Client")
        for k, v in body.model_dump().items():
            setattr(row, k, v)
        db.commit()
        return to_json(row)

    @router.delete(f"/{name}/{{row_id}}", status_code=204, name=f"delete_{name}")
    def delete_(row_id: Id, ws: m.Workspace = Depends(workspace), db: Session = Depends(get_db)) -> Response:
        row = in_ws(db, model, row_id, ws, what)
        log(db, ws, f"Removed {what.lower()} {row.name}.")
        db.delete(row)
        db.commit()
        return Response(status_code=204)


_crud(m.Person, PersonIn, person_json, "Team member", "people")
_crud(m.Client, ClientIn, client_json, "Client", "clients")
_crud(m.Project, ProjectIn, project_json, "Project", "projects")


# ---------- time ----------


def time_json(e: m.TimeEntry) -> dict:
    return {
        "id": e.id,
        "taskId": e.task_id,
        "projectId": e.project_id,
        "personId": e.person_id,
        "date": e.date,
        "minutes": e.minutes,
        "note": e.note,
        "billable": e.billable,
        "invoiceId": e.invoice_id,
    }


@router.get("/time")
def list_time(start: str, end: str, ws: m.Workspace = Depends(workspace), db: Session = Depends(get_db)) -> list[dict]:
    rows = db.scalars(
        select(m.TimeEntry)
        .where(m.TimeEntry.ws_id == ws.id, m.TimeEntry.date >= start, m.TimeEntry.date <= end)
        .order_by(m.TimeEntry.date)
    )
    return [time_json(e) for e in rows]


@router.post("/time", status_code=201)
def add_time(body: TimeIn, ws: m.Workspace = Depends(workspace), db: Session = Depends(get_db)) -> dict:
    project_id = body.project_id
    if body.task_id:
        task = in_ws(db, m.Task, body.task_id, ws, "Task")
        project_id = project_id or task.project_id
    if project_id:
        in_ws(db, m.Project, project_id, ws, "Project")
    if body.person_id:
        in_ws(db, m.Person, body.person_id, ws, "Person")
    e = m.TimeEntry(
        id=new_id(),
        ws_id=ws.id,
        task_id=body.task_id,
        project_id=project_id,
        person_id=body.person_id,
        date=body.date,
        minutes=body.minutes,
        note=body.note,
        billable=body.billable,
    )
    db.add(e)
    db.commit()
    return time_json(e)


@router.delete("/time/{entry_id}", status_code=204)
def delete_time(entry_id: Id, ws: m.Workspace = Depends(workspace), db: Session = Depends(get_db)) -> Response:
    e = in_ws(db, m.TimeEntry, entry_id, ws, "Time entry")
    if e.invoice_id:
        raise ApiError(409, "invoiced", "This time is on an invoice. Delete the invoice first.")
    db.delete(e)
    db.commit()
    return Response(status_code=204)


# ---------- invoices ----------


def invoice_json(i: m.Invoice, client: m.Client | None) -> dict:
    return {
        "id": i.id,
        "number": i.number,
        "clientId": i.client_id,
        "client": client_json(client) if client else None,
        "issued": i.issued,
        "due": i.due,
        "periodFrom": i.period_from,
        "periodTo": i.period_to,
        "lines": i.lines,
        "total": i.total,
        "currency": i.currency,
        "status": i.status,
    }


@router.get("/invoices")
def list_invoices(ws: m.Workspace = Depends(workspace), db: Session = Depends(get_db)) -> list[dict]:
    clients = {c.id: c for c in db.scalars(select(m.Client).where(m.Client.ws_id == ws.id))}
    rows = db.scalars(
        select(m.Invoice).where(m.Invoice.ws_id == ws.id).order_by(m.Invoice.issued.desc(), m.Invoice.number.desc())
    )
    return [invoice_json(i, clients.get(i.client_id)) for i in rows]


@router.post("/invoices", status_code=201)
def create_invoice(body: InvoiceIn, ws: m.Workspace = Depends(workspace), db: Session = Depends(get_db)) -> dict:
    # Lock the workspace row until commit. Two requests at once would otherwise read the same
    # next invoice number and the same unbilled time, billing the client twice. The second
    # request now waits here, then sees the updated number and the time already billed.
    db.refresh(ws, with_for_update=True)
    client = in_ws(db, m.Client, body.client_id, ws, "Client")
    projects = {
        p.id: p for p in db.scalars(select(m.Project).where(m.Project.ws_id == ws.id, m.Project.client_id == client.id))
    }
    if not projects:
        raise ApiError(422, "no_projects", f"{client.name} has no projects yet.")
    entries = db.scalars(
        select(m.TimeEntry).where(
            m.TimeEntry.ws_id == ws.id,
            m.TimeEntry.project_id.in_(projects.keys()),
            m.TimeEntry.billable.is_(True),
            m.TimeEntry.invoice_id.is_(None),
            m.TimeEntry.date >= body.period_from,
            m.TimeEntry.date <= body.period_to,
        )
    ).all()
    if not entries:
        raise ApiError(422, "nothing_to_bill", "No unbilled time for this client in that period.")
    people = {p.id: p for p in db.scalars(select(m.Person).where(m.Person.ws_id == ws.id))}
    tasks = {t.id: t for t in db.scalars(select(m.Task).where(m.Task.ws_id == ws.id))}
    lines, total = invoice_lines(
        [
            Entry(
                project=projects[e.project_id].name,
                task=tasks[e.task_id].title if e.task_id in tasks else (e.note or "General work"),
                minutes=e.minutes,
                person_rate=people[e.person_id].hourly_rate if e.person_id in people else 0,
            )
            for e in entries
        ],
        client.hourly_rate,
    )
    issued = today()
    inv = m.Invoice(
        id=new_id(),
        ws_id=ws.id,
        client_id=client.id,
        number=f"{ws.invoice_prefix}-{issued.year}-{ws.next_invoice:04d}",
        issued=issued.isoformat(),
        due=(issued + timedelta(days=body.due_days)).isoformat(),
        period_from=body.period_from,
        period_to=body.period_to,
        lines=lines,
        total=total,
        currency=ws.currency,
    )
    ws.next_invoice += 1
    db.add(inv)
    for e in entries:
        e.invoice_id = inv.id
    log(db, ws, f"Created invoice {inv.number} for {client.name}.")
    db.commit()
    return invoice_json(inv, client)


@router.put("/invoices/{invoice_id}/status")
def invoice_status(
    invoice_id: Id, body: InvoiceStatusIn, ws: m.Workspace = Depends(workspace), db: Session = Depends(get_db)
) -> dict:
    inv = in_ws(db, m.Invoice, invoice_id, ws, "Invoice")
    inv.status = body.status
    db.commit()
    return invoice_json(inv, db.get(m.Client, inv.client_id))


@router.delete("/invoices/{invoice_id}", status_code=204)
def delete_invoice(invoice_id: Id, ws: m.Workspace = Depends(workspace), db: Session = Depends(get_db)) -> Response:
    inv = in_ws(db, m.Invoice, invoice_id, ws, "Invoice")
    if inv.status == "paid":
        raise ApiError(409, "paid", "Paid invoices can't be deleted.")
    db.execute(
        update(m.TimeEntry).where(m.TimeEntry.ws_id == ws.id, m.TimeEntry.invoice_id == inv.id).values(invoice_id=None)
    )
    db.delete(inv)
    db.commit()
    return Response(status_code=204)


# ---------- workload ----------


@router.get("/workload")
def team_workload(days: int = 14, ws: m.Workspace = Depends(workspace), db: Session = Depends(get_db)) -> dict:
    people = [
        {"id": p.id, "name": p.name, "capacity": p.capacity, "color": p.color}
        for p in db.scalars(select(m.Person).where(m.Person.ws_id == ws.id).order_by(m.Person.name))
    ]
    tasks = [
        {"assignee_id": t.assignee_id, "due": t.due, "estimate": t.estimate}
        for t in db.scalars(select(m.Task).where(m.Task.ws_id == ws.id, m.Task.status != "done"))
    ]
    return workload(tasks, people, today(), max(7, min(days, 42)))


# ---------- rules ----------


@router.get("/rules")
def list_rules(ws: m.Workspace = Depends(workspace), db: Session = Depends(get_db)) -> list[dict]:
    names = _names(db, ws)
    return [rule_json(r, names) for r in db.scalars(select(m.Rule).where(m.Rule.ws_id == ws.id).order_by(m.Rule.name))]


def _rule_data(db: Session, ws: m.Workspace, body: RuleIn) -> tuple[dict, list[dict]]:
    trigger = body.trigger.model_dump(by_alias=True, exclude_none=True)
    actions = [a.model_dump(by_alias=True, exclude_none=True) for a in body.actions]
    if body.trigger.project_id:
        in_ws(db, m.Project, body.trigger.project_id, ws, "Project")
    for a in body.actions:
        if a.person_id:
            in_ws(db, m.Person, a.person_id, ws, "Person")
    return trigger, actions


@router.post("/rules", status_code=201)
def create_rule(body: RuleIn, ws: m.Workspace = Depends(workspace), db: Session = Depends(get_db)) -> dict:
    trigger, actions = _rule_data(db, ws, body)
    r = m.Rule(id=new_id(), ws_id=ws.id, name=body.name, enabled=body.enabled, trigger=trigger, actions=actions)
    db.add(r)
    db.commit()
    return rule_json(r, _names(db, ws))


@router.put("/rules/{rule_id}")
def update_rule(rule_id: Id, body: RuleIn, ws: m.Workspace = Depends(workspace), db: Session = Depends(get_db)) -> dict:
    r = in_ws(db, m.Rule, rule_id, ws, "Rule")
    r.trigger, r.actions = _rule_data(db, ws, body)
    r.name, r.enabled = body.name, body.enabled
    db.commit()
    return rule_json(r, _names(db, ws))


@router.delete("/rules/{rule_id}", status_code=204)
def delete_rule(rule_id: Id, ws: m.Workspace = Depends(workspace), db: Session = Depends(get_db)) -> Response:
    db.delete(in_ws(db, m.Rule, rule_id, ws, "Rule"))
    db.commit()
    return Response(status_code=204)


# ---------- feed ----------


@router.get("/events")
def events(ws: m.Workspace = Depends(workspace), db: Session = Depends(get_db)) -> list[dict]:
    return [
        event_json(e)
        for e in db.scalars(select(m.Event).where(m.Event.ws_id == ws.id).order_by(m.Event.at.desc()).limit(100))
    ]


@router.post("/events/read", status_code=204)
def read_events(ws: m.Workspace = Depends(workspace), db: Session = Depends(get_db)) -> Response:
    db.execute(update(m.Event).where(m.Event.ws_id == ws.id).values(read=True))
    db.commit()
    return Response(status_code=204)
