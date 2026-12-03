from datetime import date, timedelta

from .conftest import csrf, login

TODAY = date.today()


def test_requires_login(client):
    assert client.get("/api/v1/board").status_code == 401


def test_board(client):
    login(client)
    b = client.get("/api/v1/board").json()
    assert len(b["tasks"]) == 12 and len(b["people"]) == 3


def test_created_rule_runs(client):
    login(client)
    r = client.post("/api/v1/tasks", json={"title": "Login button misaligned", "tags": ["bug"]}, headers=csrf(client))
    assert r.status_code == 201, r.text
    t = r.json()
    assert t["automations"] == ["Bugs are urgent"]
    assert t["priority"] == 1 and t["assigneeId"] == "p-ravindu" and t["due"] == (TODAY + timedelta(days=1)).isoformat()


def test_moving_client_work_to_done_goes_to_review(client):
    login(client)
    r = client.post("/api/v1/tasks/t1/move", json={"status": "done", "position": 0}, headers=csrf(client))
    assert r.json()["status"] == "review"
    events = client.get("/api/v1/events").json()
    assert any("ready for client review" in e["text"] for e in events)


def test_overdue_rules_fire_once(client):
    login(client)
    first = client.post("/api/v1/automations/check-overdue", headers=csrf(client)).json()
    assert first["checked"] == 1 and first["fired"] == 1
    again = client.post("/api/v1/automations/check-overdue", headers=csrf(client)).json()
    assert again["checked"] == 0
    task = next(t for t in client.get("/api/v1/board").json()["tasks"] if t["id"] == "t7")
    assert "late" in task["tags"]


def test_invoice_marks_time_billed(client):
    login(client)
    body = {"clientId": "c-tea", "periodFrom": (TODAY - timedelta(days=30)).isoformat(), "periodTo": TODAY.isoformat()}
    r = client.post("/api/v1/invoices", json=body, headers=csrf(client))
    assert r.status_code == 201, r.text
    inv = r.json()
    assert inv["number"].startswith("LPS-") and inv["total"] > 0
    again = client.post("/api/v1/invoices", json=body, headers=csrf(client))
    assert again.status_code == 422  # nothing left to bill


def test_workload(client):
    login(client)
    w = client.get("/api/v1/workload").json()
    assert len(w["days"]) == 14 and {p["name"] for p in w["people"]} >= {"Ravindu Silva"}


def test_rule_validation(client):
    login(client)
    bad = {"name": "x", "trigger": {"event": "created"}, "actions": [{"type": "assign"}]}
    assert client.post("/api/v1/rules", json=bad, headers=csrf(client)).status_code == 422


def test_other_workspace_is_invisible(client):
    client.post(
        "/api/v1/auth/register",
        json={"name": "Someone Else", "email": "else@example.com", "password": "else-password-1"},
    )
    assert (
        client.post("/api/v1/tasks/t1/move", json={"status": "done", "position": 0}, headers=csrf(client)).status_code
        == 404
    )
    assert client.get("/api/v1/board").json()["tasks"] == []
