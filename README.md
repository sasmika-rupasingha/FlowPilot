# FlowPilot

**Work that runs itself.** A task board for small studios and freelancers: type tasks the way you'd say them, let rules do the busywork, see who is overloaded before deadlines slip, and turn tracked time into an invoice in two clicks.

> Screenshots: add `docs/screenshots/*.png` after the first run.

## Features

- **Plain-English quick add.** `Call Kamal fri 3pm #client ~30m @ravindu +tea !high` becomes a task due Friday 15:00, tagged, estimated, assigned and filed under the project, with a live preview of what was understood. Dates (`tomorrow`, `next week`, `in 3 days`, `5 dec`, `15/1`), times, `#tags`, `~estimates`, `@people`, `+projects` and `!priority`.
- **Board.** To do / Doing / Review / Done with drag and drop, plus arrow buttons so it works with a keyboard and on phones.
- **Automations.** "When a task moves to Done with #client, move it to Review and notify the team." Triggers: created, moved, overdue; actions: assign, tag, due date, move, priority, estimate, notify. Rules can't trigger each other, so they never loop. Each rule shows a plain-English summary and how often it ran.
- **Time to invoice.** Log time per task; create an invoice for a client and period. Lines are grouped by task, rounded up to 15 minutes and priced at the client's or each person's rate; billed time is locked. Print or save as PDF.
- **Workload heatmap.** Estimates spread over the weekdays until each due date, compared with each person's daily capacity, two weeks ahead.
- **Activity feed** with automation runs and notifications.

## Stack

| Part | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, shared UI kit (`frontend/src/ui`) |
| Backend | FastAPI, SQLAlchemy 2, PostgreSQL 16, Alembic |
| Tests | Vitest (date/text parser), pytest (rules engine, invoicing, workload, API) |
| Infra | Docker Compose, GitHub Actions, Dependabot |

## Run it (Windows, PowerShell)

Needs Node 22+, Python 3.12+ and Docker Desktop.

```powershell
cd D:\01_Projects\Web\FlowPilot
copy .env.example .env
docker compose up -d --build                     # PostgreSQL + API on http://localhost:8002
docker compose exec api python -m app.seed       # demo studio

cd frontend
npm install
npm run dev                                       # http://localhost:5175
```

**Demo login:** press "Open the demo studio" (`demo@flowpilot.demo` / `flowpilot-demo-2026`).

| Command | Where | What it does |
|---|---|---|
| `npm test` / `npm run build` | `frontend` | Parser tests / type check and production build |
| `pip install -e ".[dev]"` then `pytest -q` | `backend` | Logic and API tests (SQLite, no Docker needed) |
| `ruff check .` | `backend` | Lint |

## Security

- argon2id passwords; httpOnly SameSite=Strict session cookies stored as SHA-256; CSRF token on every change; rate-limited sign-in.
- Every row belongs to a workspace and every lookup checks it; another workspace's ids return 404. Rules can only reference people and projects in the same workspace.
- Input validated with pydantic (tags, colours, dates, rule shapes); generic errors for users, details in server logs.
- Security headers, explicit CORS allowlist, and production refuses to start with unsafe settings.
