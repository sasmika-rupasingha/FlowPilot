from datetime import date

from app.billing import Entry, invoice_lines, workload
from app.rules import describe, run

TODAY = date(2026, 11, 30)  # Monday


def test_rule_matches_trigger_and_conditions():
    rules = [
        {
            "name": "r",
            "trigger": {"event": "moved", "status": "done", "tag": "client"},
            "actions": [{"type": "move", "status": "review"}],
        }
    ]
    task = {"title": "Logo", "tags": ["client"], "priority": 2}
    assert run(rules, "moved", task, TODAY, "done").changes == {"status": "review"}
    assert run(rules, "moved", task, TODAY, "doing").changes == {}
    assert run(rules, "moved", {**task, "tags": []}, TODAY, "done").fired == []


def test_actions_and_notifications():
    rules = [
        {
            "name": "a",
            "trigger": {"event": "created"},
            "actions": [
                {"type": "tag", "tag": "late"},
                {"type": "due", "days": 2},
                {"type": "notify", "message": "{title} added"},
            ],
        },
        {
            "name": "off",
            "enabled": False,
            "trigger": {"event": "created"},
            "actions": [{"type": "priority", "value": 1}],
        },
    ]
    out = run(rules, "created", {"title": "Fix bug", "tags": ["dev"]}, TODAY)
    assert out.changes == {"tags": ["dev", "late"], "due": "2026-12-02"}
    assert out.notices == ["Fix bug added"]
    assert out.fired == ["a"]


def test_later_rules_see_earlier_changes():
    rules = [
        {"name": "1", "trigger": {"event": "created"}, "actions": [{"type": "tag", "tag": "client"}]},
        {"name": "2", "trigger": {"event": "created", "tag": "client"}, "actions": [{"type": "priority", "value": 1}]},
    ]
    assert run(rules, "created", {"title": "x", "tags": []}, TODAY).changes["priority"] == 1


def test_describe_reads_naturally():
    text = describe(
        {"event": "moved", "status": "done", "tag": "client"},
        [{"type": "move", "status": "review"}, {"type": "assign", "personId": "p1"}],
        {"p1": "Kavindi"},
    )
    assert text == "When a task moves to Done with #client, move to Review, then assign Kavindi."


def test_describe_does_not_double_quote_messages():
    text = describe({"event": "overdue"}, [{"type": "notify", "message": "“{title}” is overdue."}], {})
    assert text == "When a task becomes overdue, notify the team: “task name” is overdue."


def test_invoice_rounds_up_and_uses_client_rate():
    entries = [Entry("Site", "Logo", 50, 5000), Entry("Site", "Logo", 20, 5000), Entry("Site", "Copy", 10, 4000)]
    lines, total = invoice_lines(entries, client_rate=6000)
    assert [(ln["task"], ln["minutes"], ln["rate"]) for ln in lines] == [("Copy", 15, 6000), ("Logo", 75, 6000)]
    assert total == (15 * 6000 * 100 // 60) + (75 * 6000 * 100 // 60)


def test_invoice_uses_person_rate_without_client_rate():
    lines, total = invoice_lines([Entry("App", "API", 60, 5500)], client_rate=None)
    assert lines[0]["amount"] == 550_000 and total == 550_000


def test_workload_spreads_over_weekdays():
    people = [{"id": "a", "name": "A", "capacity": 360}]
    tasks = [
        {"assignee_id": "a", "due": "2026-12-02", "estimate": 300},  # Mon-Wed: 100 a day
        {"assignee_id": "a", "due": "2026-11-20", "estimate": 60},  # overdue: all today
        {"assignee_id": "a", "due": None, "estimate": 90},  # unscheduled
    ]
    w = workload(tasks, people, TODAY, days=7)
    load = w["people"][0]["load"]
    assert load["2026-11-30"] == 160 and load["2026-12-01"] == 100 and load["2026-12-02"] == 100
    assert load["2026-12-03"] == 0
    assert w["people"][0]["unscheduled"] == 90
