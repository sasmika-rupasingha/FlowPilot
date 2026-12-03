"""
Automation rules: "when <trigger> [and conditions] then <actions>".

Triggers
  {"event": "created"}                         a task is created
  {"event": "moved", "status": "done"}         a task moves into a column
  {"event": "overdue"}                         a task passes its due date while not done
Optional conditions on any trigger
  "projectId": "..."   "tag": "client"   "priority": 1

Actions (applied in order)
  {"type": "assign", "personId": "..."}       {"type": "tag", "tag": "..."}
  {"type": "due", "days": 2}                   {"type": "move", "status": "review"}
  {"type": "priority", "value": 1}             {"type": "estimate", "minutes": 60}
  {"type": "notify", "message": "..."}          adds a notification to the feed ({title} is replaced)

Rules run once per event and their own changes never trigger other rules, so they can't loop.
Everything here works on plain dicts so it can be tested without a database.
"""

from dataclasses import dataclass, field
from datetime import date, timedelta

STATUSES = ("todo", "doing", "review", "done")
TRIGGERS = ("created", "moved", "overdue")
ACTIONS = ("assign", "tag", "due", "move", "priority", "estimate", "notify")


@dataclass
class Outcome:
    changes: dict = field(default_factory=dict)
    notices: list[str] = field(default_factory=list)
    fired: list[str] = field(default_factory=list)  # rule names


def matches(trigger: dict, event: str, task: dict, to_status: str | None = None) -> bool:
    if trigger.get("event") != event:
        return False
    if event == "moved" and trigger.get("status") and trigger["status"] != to_status:
        return False
    if trigger.get("projectId") and trigger["projectId"] != task.get("project_id"):
        return False
    if trigger.get("tag") and trigger["tag"] not in (task.get("tags") or []):
        return False
    if trigger.get("priority") and trigger["priority"] != task.get("priority"):
        return False
    return True


def apply_actions(actions: list[dict], task: dict, today: date) -> tuple[dict, list[str]]:
    """Returns (field changes, notification texts). Does not modify `task`."""
    changes: dict = {}
    notices: list[str] = []
    current = {**task}
    for a in actions:
        t = a.get("type")
        if t == "assign" and a.get("personId"):
            changes["assignee_id"] = a["personId"]
        elif t == "tag" and a.get("tag"):
            tags = list(current.get("tags") or [])
            if a["tag"] not in tags:
                tags.append(a["tag"])
            changes["tags"] = tags
        elif t == "due" and isinstance(a.get("days"), int):
            changes["due"] = (today + timedelta(days=a["days"])).isoformat()
        elif t == "move" and a.get("status") in STATUSES:
            changes["status"] = a["status"]
        elif t == "priority" and a.get("value") in (1, 2, 3):
            changes["priority"] = a["value"]
        elif t == "estimate" and isinstance(a.get("minutes"), int):
            changes["estimate"] = max(0, a["minutes"])
        elif t == "notify" and a.get("message"):
            notices.append(str(a["message"]).replace("{title}", str(current.get("title", ""))))
        current.update(changes)
    return changes, notices


def run(rules: list[dict], event: str, task: dict, today: date, to_status: str | None = None) -> Outcome:
    """rules: [{"name", "enabled", "trigger", "actions"}]. Later rules see earlier rules' changes."""
    out = Outcome()
    current = {**task}
    for r in rules:
        if not r.get("enabled", True) or not matches(r["trigger"], event, current, to_status):
            continue
        changes, notices = apply_actions(r["actions"], current, today)
        current.update(changes)
        out.changes.update(changes)
        out.notices.extend(notices)
        out.fired.append(r["name"])
    return out


def describe(trigger: dict, actions: list[dict], names: dict[str, str]) -> str:
    """Plain-English summary for the UI, e.g. 'When a task moves to Done, notify "…"'."""
    label = {"todo": "To do", "doing": "Doing", "review": "Review", "done": "Done"}
    ev = trigger.get("event")
    when = {
        "created": "When a task is created",
        "moved": f"When a task moves to {label.get(trigger.get('status', ''), 'any column')}",
        "overdue": "When a task becomes overdue",
    }.get(ev, "When something happens")
    if trigger.get("tag"):
        when += f" with #{trigger['tag']}"
    if trigger.get("projectId"):
        when += f" in {names.get(trigger['projectId'], 'a project')}"
    parts = []
    for a in actions:
        t = a.get("type")
        if t == "assign":
            parts.append(f"assign {names.get(a.get('personId', ''), 'someone')}")
        elif t == "tag":
            parts.append(f"add #{a.get('tag')}")
        elif t == "due":
            parts.append(f"set due in {a.get('days')} day{'s' if a.get('days') != 1 else ''}")
        elif t == "move":
            parts.append(f"move to {label.get(a.get('status', ''), '?')}")
        elif t == "priority":
            parts.append(
                {1: "make it high priority", 2: "make it normal priority", 3: "make it low priority"}.get(
                    a.get("value"), "set priority"
                )
            )
        elif t == "estimate":
            parts.append(f"estimate {a.get('minutes')} min")
        elif t == "notify":
            # The message often has its own quotes and full stop (“{title}” is overdue.), so it isn't quoted again.
            message = str(a.get("message", "")).strip().rstrip(".")
            parts.append(f"notify the team: {message.replace('{title}', 'task name')}")
    return f"{when}, " + (", then ".join(parts) if parts else "do nothing") + "."
