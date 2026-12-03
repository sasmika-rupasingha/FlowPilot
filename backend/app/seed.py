"""
Demo workspace: a three-person design and development studio with two clients.

    python -m app.seed            # adds the demo account if missing
    python -m app.seed --reset    # recreates it

Demo login: demo@flowpilot.demo / flowpilot-demo-2026
"""

import sys
from datetime import date, timedelta

from sqlalchemy import delete
from sqlalchemy.orm import Session

from . import models as m
from .db import configure, engine, get_db
from .security import hash_password

DEMO_EMAIL = "demo@flowpilot.demo"
DEMO_PASSWORD = "flowpilot-demo-2026"  # noqa: S105 - public demo account
UID, WS = "demo-owner", "demo-studio"


def seed(db: Session, reset: bool = False) -> None:
    if db.get(m.User, UID):
        if not reset:
            print("Demo account already exists. Use --reset to recreate it.")
            return
        for model in (m.Event, m.Invoice, m.TimeEntry, m.Rule, m.Task, m.Project, m.Client, m.Person):
            db.execute(delete(model).where(model.ws_id == WS))
        db.execute(delete(m.Workspace).where(m.Workspace.id == WS))
        db.execute(delete(m.AuthSession).where(m.AuthSession.user_id == UID))
        db.execute(delete(m.User).where(m.User.id == UID))
        db.commit()

    t = date.today()
    d = lambda n: (t + timedelta(days=n)).isoformat()  # noqa: E731

    db.add(
        m.User(
            id=UID, email=DEMO_EMAIL, password_hash=hash_password(DEMO_PASSWORD), name="Ishara Fernando", first="Ishara"
        )
    )
    db.flush()
    db.add(
        m.Workspace(
            id=WS, owner_id=UID, name="Lanka Pixel Studio", currency="LKR", invoice_prefix="LPS", next_invoice=7
        )
    )
    db.flush()
    db.add_all(
        [
            m.Person(
                id="p-ishara",
                ws_id=WS,
                name="Ishara Fernando",
                email=DEMO_EMAIL,
                role="Project lead",
                hourly_rate=6500,
                capacity=300,
                color="#3D6600",
            ),
            m.Person(
                id="p-kavindi",
                ws_id=WS,
                name="Kavindi Jayasuriya",
                email="kavindi@example.com",
                role="Designer",
                hourly_rate=5000,
                capacity=360,
                color="#B0532A",
            ),
            m.Person(
                id="p-ravindu",
                ws_id=WS,
                name="Ravindu Silva",
                email="ravindu@example.com",
                role="Developer",
                hourly_rate=5500,
                capacity=420,
                color="#2F5D8A",
            ),
            m.Client(
                id="c-tea",
                ws_id=WS,
                name="Ceylon Leaf Tea Co.",
                email="accounts@ceylonleaf.example",
                address="12 Temple Road\nKandy",
                hourly_rate=6000,
            ),
            m.Client(
                id="c-ride",
                ws_id=WS,
                name="GreenRide Mobility",
                email="finance@greenride.example",
                address="88 Galle Road\nColombo 03",
            ),
        ]
    )
    db.flush()
    db.add_all(
        [
            m.Project(id="pr-tea", ws_id=WS, client_id="c-tea", name="Tea shop website", color="#3D6600"),
            m.Project(id="pr-ride", ws_id=WS, client_id="c-ride", name="GreenRide driver app", color="#2F5D8A"),
            m.Project(id="pr-int", ws_id=WS, client_id=None, name="Studio internal", color="#8A6A12"),
        ]
    )
    db.flush()

    tasks = [
        # id, project, title, status, assignee, due offset, estimate, tags, priority
        ("t1", "pr-tea", "Product page layout", "doing", "p-kavindi", 1, 240, ["design", "client"], 1),
        ("t2", "pr-tea", "Checkout with PayHere sandbox", "todo", "p-ravindu", 4, 480, ["dev"], 1),
        ("t3", "pr-tea", "Photo shoot shot list", "review", "p-ishara", 0, 60, ["client"], 2),
        ("t4", "pr-tea", "Write About page copy", "todo", "p-ishara", 6, 120, ["content"], 3),
        ("t5", "pr-ride", "Trip history screen", "doing", "p-ravindu", 2, 360, ["dev"], 2),
        ("t6", "pr-ride", "Onboarding illustrations", "todo", "p-kavindi", 5, 300, ["design"], 2),
        ("t7", "pr-ride", "Fix crash on Android 10 login", "todo", "p-ravindu", -1, 90, ["bug", "dev"], 1),
        ("t8", "pr-ride", "Sprint demo with client", "todo", "p-ishara", 3, 60, ["client", "meeting"], 2),
        ("t9", "pr-int", "Update studio portfolio", "todo", "p-kavindi", None, 180, ["internal"], 3),
        ("t10", "pr-tea", "Logo refresh options", "done", "p-kavindi", -3, 240, ["design", "client"], 2),
        ("t11", "pr-ride", "Push notification service", "done", "p-ravindu", -5, 420, ["dev"], 2),
        ("t12", "pr-int", "Quarterly tax filing", "todo", "p-ishara", 9, 120, ["admin"], 2),
    ]
    for i, (tid, pid, title, status, who, due, est, tags, prio) in enumerate(tasks):
        db.add(
            m.Task(
                id=tid,
                ws_id=WS,
                project_id=pid,
                title=title,
                status=status,
                assignee_id=who,
                due=d(due) if due is not None else None,
                estimate=est,
                tags=tags,
                priority=prio,
                position=i,
            )
        )

    entries = [
        # task, project, person, days ago, minutes, note
        ("t10", "pr-tea", "p-kavindi", 9, 180, "Three logo directions"),
        ("t10", "pr-tea", "p-kavindi", 8, 120, "Refinements"),
        ("t3", "pr-tea", "p-ishara", 6, 45, "Shot list draft"),
        ("t1", "pr-tea", "p-kavindi", 3, 200, "Wireframes"),
        ("t1", "pr-tea", "p-kavindi", 1, 95, "Hi-fi mockup"),
        ("t2", "pr-tea", "p-ravindu", 2, 60, "Sandbox setup"),
        ("t11", "pr-ride", "p-ravindu", 10, 240, "FCM integration"),
        ("t11", "pr-ride", "p-ravindu", 7, 210, "Retry logic and tests"),
        ("t5", "pr-ride", "p-ravindu", 2, 150, "List + filters"),
        ("t8", "pr-ride", "p-ishara", 4, 30, "Agenda"),
        (None, "pr-int", "p-ishara", 5, 60, "Team planning"),
    ]
    for i, (task, pid, who, ago, mins, note) in enumerate(entries):
        db.add(
            m.TimeEntry(
                id=f"te{i}",
                ws_id=WS,
                task_id=task,
                project_id=pid,
                person_id=who,
                date=d(-ago),
                minutes=mins,
                note=note,
                billable=pid != "pr-int",
            )
        )

    db.add_all(
        [
            m.Rule(
                id="r1",
                ws_id=WS,
                name="Client work goes to review",
                enabled=True,
                trigger={"event": "moved", "status": "done", "tag": "client"},
                actions=[
                    {"type": "move", "status": "review"},
                    {"type": "notify", "message": "“{title}” is ready for client review."},
                ],
            ),
            m.Rule(
                id="r2",
                ws_id=WS,
                name="Bugs are urgent",
                enabled=True,
                trigger={"event": "created", "tag": "bug"},
                actions=[
                    {"type": "priority", "value": 1},
                    {"type": "assign", "personId": "p-ravindu"},
                    {"type": "due", "days": 1},
                ],
            ),
            m.Rule(
                id="r3",
                ws_id=WS,
                name="Chase overdue work",
                enabled=True,
                trigger={"event": "overdue"},
                actions=[{"type": "tag", "tag": "late"}, {"type": "notify", "message": "“{title}” is overdue."}],
            ),
        ]
    )
    db.add(
        m.Event(
            id="ev0",
            ws_id=WS,
            kind="activity",
            text="Welcome to FlowPilot. Try typing “Call Kamal fri 3pm #client ~30m” in the quick add bar.",
            read=False,
        )
    )
    db.commit()
    print(f"Demo account ready. Sign in as {DEMO_EMAIL} / {DEMO_PASSWORD}")


def main() -> None:
    configure()
    m.Base.metadata.create_all(engine())
    db = next(get_db())
    try:
        seed(db, reset="--reset" in sys.argv)
    finally:
        db.close()


if __name__ == "__main__":
    main()
