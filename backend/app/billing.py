"""Turning time entries into invoice lines, and the team workload heatmap. Pure functions."""

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta


@dataclass
class Entry:
    project: str
    task: str
    minutes: int
    person_rate: int  # per hour, whole currency units


def invoice_lines(entries: list[Entry], client_rate: int | None, round_to: int = 15) -> tuple[list[dict], int]:
    """
    Group by project + task, round each line up to `round_to` minutes, price it at the client's rate
    (or each person's rate when the client has none). Returns (lines, total in cents).
    """
    groups: dict[tuple[str, str, int], int] = defaultdict(int)
    for e in entries:
        rate = client_rate if client_rate is not None else e.person_rate
        groups[(e.project, e.task, rate)] += e.minutes
    lines, total = [], 0
    for (project, task, rate), mins in sorted(groups.items()):
        billed = -(-mins // round_to) * round_to if round_to else mins  # ceil to the next block
        amount = round(billed * rate * 100 / 60)  # cents
        lines.append(
            {
                "project": project,
                "task": task,
                "minutes": billed,
                "hours": round(billed / 60, 2),
                "rate": rate,
                "amount": amount,
            }
        )
        total += amount
    return lines, total


def workdays(start: date, end: date) -> list[date]:
    days, d = [], start
    while d <= end:
        if d.weekday() < 5:
            days.append(d)
        d += timedelta(days=1)
    return days


def workload(tasks: list[dict], people: list[dict], today: date, days: int = 14) -> dict:
    """
    tasks: open tasks with assignee_id, due (YYYY-MM-DD or None), estimate (minutes).
    Each task's estimate is spread evenly over the weekdays from today to its due date;
    overdue tasks land on today; tasks without a due date are listed as unscheduled.
    Returns {"days": [...], "people": [{id, name, capacity, load: {date: minutes}, unscheduled}]}.
    """
    horizon = [today + timedelta(days=i) for i in range(days)]
    load = {p["id"]: defaultdict(int) for p in people}
    unscheduled = defaultdict(int)
    for t in tasks:
        pid, est = t.get("assignee_id"), int(t.get("estimate") or 0)
        if pid not in load or est <= 0:
            continue
        if not t.get("due"):
            unscheduled[pid] += est
            continue
        due = date.fromisoformat(t["due"])
        span = workdays(today, due) if due >= today else [today]
        if not span:  # due on a weekend with no weekday before it: put it on the due day
            span = [due]
        share, extra = divmod(est, len(span))
        for i, d in enumerate(span):
            load[pid][d.isoformat()] += share + (1 if i < extra else 0)
    return {
        "days": [d.isoformat() for d in horizon],
        "people": [
            {
                "id": p["id"],
                "name": p["name"],
                "color": p.get("color", "#3D6600"),
                "capacity": p["capacity"],
                "load": {d.isoformat(): load[p["id"]].get(d.isoformat(), 0) for d in horizon},
                "unscheduled": unscheduled[p["id"]],
            }
            for p in people
        ],
    }
