import { useMemo, useState, type CSSProperties, type DragEvent, type FormEvent } from "react";
import type { Status, Task } from "../api/types";
import { ErrorSummary, Field, FormFooter, Icon, Panel, Segmented, useFormSubmit, type FormErrors } from "../ui";
import { api } from "../api/client";
import { useApp } from "../state";
import { parseTask } from "../lib/parse";
import { dueLabel, isOverdue, minutes } from "../lib/format";
import { Empty } from "../components/art";

export const COLUMNS: { id: Status; label: string }[] = [
  { id: "todo", label: "To do" },
  { id: "doing", label: "Doing" },
  { id: "review", label: "Review" },
  { id: "done", label: "Done" },
];

const PRIORITY = { 1: "High", 2: "Normal", 3: "Low" } as const;

function QuickAdd() {
  const { board, run, toast } = useApp();
  const [text, setText] = useState("");
  const parsed = useMemo(() => parseTask(text, { people: board.people, projects: board.projects }), [text, board.people, board.projects]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!parsed.title.trim()) return;
    const created = await run(() =>
      api<Task>("POST", "/tasks", {
        title: parsed.title,
        due: parsed.due,
        dueTime: parsed.dueTime,
        tags: parsed.tags,
        estimate: parsed.estimate,
        priority: parsed.priority,
        assigneeId: parsed.assigneeId,
        projectId: parsed.projectId,
      }),
    );
    if (created) {
      setText("");
      toast(created.automations?.length ? `Added. Automation: ${created.automations.join(", ")}.` : `Added “${created.title}”.`);
    }
  };

  return (
    <form className="quickadd" onSubmit={submit}>
      <label htmlFor="quickadd" className="sr-only">
        Add a task
      </label>
      <Icon name="plus" size={20} />
      <input
        id="quickadd"
        className="quickadd__input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Add a task… try “Send proposal fri 3pm #client ~1h @kav”"
        autoComplete="off"
        aria-describedby="quickadd-help"
      />
      <button type="submit" className="btn btn--primary btn--sm" disabled={!parsed.title.trim()}>
        Add
      </button>
      <p id="quickadd-help" className="quickadd__preview" aria-live="polite">
        {text.trim() ? (
          <>
            <strong>{parsed.title || "…"}</strong>
            {parsed.found.map((f, i) => (
              <span key={i} className={`chip chip--${f.kind}`}>
                {f.kind === "date" ? dueLabel(parsed.due!) : f.text}
              </span>
            ))}
          </>
        ) : (
          <span className="muted">Dates (fri, tomorrow, 5 dec), times (3pm), #tags, ~estimates, @people, +projects and !high are understood.</span>
        )}
      </p>
    </form>
  );
}

function TaskPanel({ task, onClose }: { task: Task; onClose: () => void }) {
  const { board, run, askConfirm, toast } = useApp();
  const [d, setD] = useState({ ...task, tagText: task.tags.join(" ") });
  const set = <K extends keyof typeof d>(k: K, v: (typeof d)[K]) => setD((p) => ({ ...p, [k]: v }));
  const [logMin, setLogMin] = useState("");

  const { errors, saving, submit, formRef } = useFormSubmit(
    () => {
      const e: FormErrors = {};
      if (!d.title.trim()) e.title = "Give the task a title.";
      if (d.tagText.split(/\s+/).some((t) => t && !/^#?[\w-]{1,30}$/.test(t))) e.tags = "Tags are single words (letters, numbers, - and _).";
      return e;
    },
    async () => {
      const res = await run(
        () =>
          api<Task>("PUT", `/tasks/${task.id}`, {
            title: d.title.trim(),
            notes: d.notes,
            status: d.status,
            priority: d.priority,
            projectId: d.projectId || null,
            assigneeId: d.assigneeId || null,
            due: d.due || null,
            dueTime: d.dueTime || null,
            estimate: d.estimate,
            tags: d.tagText.split(/\s+/).filter(Boolean).map((t) => t.replace(/^#/, "")),
          }),
        "Task saved.",
      );
      if (res?.automations?.length) toast(`Automation: ${res.automations.join(", ")}.`);
      if (res) onClose();
    },
  );

  const logTime = () => {
    const mins = Math.round(Number(logMin) * (logMin.includes(".") || Number(logMin) <= 12 ? 60 : 1));
    if (!mins || mins < 1) return;
    run(() => api("POST", "/time", { taskId: task.id, personId: d.assigneeId || null, date: new Date().toISOString().slice(0, 10), minutes: mins }), `${minutes(mins)} logged.`).then(() => setLogMin(""));
  };

  return (
    <Panel open onClose={onClose} eyebrow="Task" title={task.title} footer={<FormFooter formId="task-form" saving={saving} label="Save task" onCancel={onClose} />}>
      <form id="task-form" ref={formRef} onSubmit={submit} noValidate className="form">
        <ErrorSummary errors={errors} />
        <Field label="Title" error={errors.title}>
          {(p) => <input {...p} className="input" value={d.title} onChange={(e) => set("title", e.target.value)} />}
        </Field>
        <Segmented<Status> legend="Column" name="status" value={d.status} onChange={(v) => set("status", v)} options={COLUMNS.map((c) => ({ value: c.id, label: c.label }))} />
        <div className="form__row">
          <Field label="Project" optional>
            {(p) => (
              <select {...p} className="input" value={d.projectId ?? ""} onChange={(e) => set("projectId", e.target.value || null)}>
                <option value="">No project</option>
                {board.projects.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Assignee" optional>
            {(p) => (
              <select {...p} className="input" value={d.assigneeId ?? ""} onChange={(e) => set("assigneeId", e.target.value || null)}>
                <option value="">Unassigned</option>
                {board.people.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <div className="form__row">
          <Field label="Due date" optional>
            {(p) => <input {...p} type="date" className="input" value={d.due ?? ""} onChange={(e) => set("due", e.target.value || null)} />}
          </Field>
          <Field label="Time" optional>
            {(p) => <input {...p} type="time" className="input" value={d.dueTime ?? ""} onChange={(e) => set("dueTime", e.target.value || null)} />}
          </Field>
        </div>
        <div className="form__row">
          <Field label="Estimate (minutes)">
            {(p) => <input {...p} type="number" min={0} step={15} className="input" value={d.estimate} onChange={(e) => set("estimate", Math.max(0, Number(e.target.value) || 0))} />}
          </Field>
          <Field label="Priority">
            {(p) => (
              <select {...p} className="input" value={d.priority} onChange={(e) => set("priority", Number(e.target.value) as 1 | 2 | 3)}>
                {([1, 2, 3] as const).map((n) => (
                  <option key={n} value={n}>
                    {PRIORITY[n]}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <Field label="Tags" optional hint="Separate with spaces, e.g. client design" error={errors.tags}>
          {(p) => <input {...p} className="input" value={d.tagText} onChange={(e) => set("tagText", e.target.value)} />}
        </Field>
        <Field label="Notes" optional>
          {(p) => <textarea {...p} className="input" rows={4} value={d.notes} onChange={(e) => set("notes", e.target.value)} />}
        </Field>
      </form>
      <hr className="rule" />
      <div className="logtime">
        <label htmlFor="logtime" className="field__label">
          Log time on this task
        </label>
        <div className="toolbar">
          <input id="logtime" className="input input--sm" inputMode="decimal" placeholder="e.g. 1.5 (hours) or 45 (minutes)" value={logMin} onChange={(e) => setLogMin(e.target.value)} />
          <button type="button" className="btn btn--quiet btn--sm" onClick={logTime}>
            <Icon name="timer" size={16} /> Log
          </button>
        </div>
      </div>
      <button
        type="button"
        className="btn btn--text btn--danger"
        onClick={() =>
          askConfirm({
            title: `Delete “${task.title}”?`,
            body: "Logged time stays, without a task.",
            confirmLabel: "Delete task",
            danger: true,
            onConfirm: () => run(() => api("DELETE", `/tasks/${task.id}`), "Task deleted.").then(onClose),
          })
        }
      >
        <Icon name="trash" size={16} /> Delete task
      </button>
    </Panel>
  );
}

export function BoardPage() {
  const { board, setTasks, run, toast } = useApp();
  const [editing, setEditing] = useState<Task | null>(null);
  const [filter, setFilter] = useState({ person: "", project: "", q: "" });
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<Status | null>(null);

  const person = (id: string | null) => board.people.find((p) => p.id === id);
  const project = (id: string | null) => board.projects.find((p) => p.id === id);
  const shown = board.tasks.filter(
    (t) =>
      (!filter.person || t.assigneeId === filter.person) &&
      (!filter.project || t.projectId === filter.project) &&
      (!filter.q || `${t.title} ${t.tags.join(" ")}`.toLowerCase().includes(filter.q.toLowerCase())),
  );

  const move = async (task: Task, status: Status, before?: Task) => {
    const col = board.tasks.filter((t) => t.status === status && t.id !== task.id).sort((a, b) => a.position - b.position);
    const idx = before ? col.findIndex((t) => t.id === before.id) : col.length;
    const prev = col[idx - 1]?.position ?? (col[0]?.position ?? 0) - 1;
    const next = col[idx]?.position ?? prev + 2;
    const position = (prev + next) / 2;
    // Instant feedback, then save; the server answer (with automations) replaces it.
    setTasks((ts) => ts.map((t) => (t.id === task.id ? { ...t, status, position } : t)));
    const res = await run(() => api<Task>("POST", `/tasks/${task.id}/move`, { status, position }));
    if (res?.automations?.length) toast(`Automation: ${res.automations.join(", ")}.`);
  };

  const onDrop = (e: DragEvent, status: Status, before?: Task) => {
    e.preventDefault();
    e.stopPropagation();
    setOver(null);
    const task = board.tasks.find((t) => t.id === (dragId ?? e.dataTransfer.getData("text/plain")));
    if (task && (task.status !== status || before)) move(task, status, before);
    setDragId(null);
  };

  return (
    <div className="page page--board">
      <header className="phead phead--compact">
        <div>
          <p className="eyebrow">{board.tasks.filter((t) => t.status !== "done").length} open tasks</p>
          <h1 className="h1">Board</h1>
        </div>
      </header>
      <QuickAdd />
      <div className="toolbar toolbar--wrap">
        <label className="search search--sm">
          <Icon name="search" size={18} />
          <span className="sr-only">Search tasks</span>
          <input type="search" value={filter.q} onChange={(e) => setFilter((f) => ({ ...f, q: e.target.value }))} placeholder="Search" />
        </label>
        <label className="selectwrap">
          <span className="sr-only">Filter by person</span>
          <select className="input input--sm" value={filter.person} onChange={(e) => setFilter((f) => ({ ...f, person: e.target.value }))}>
            <option value="">Everyone</option>
            {board.people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="selectwrap">
          <span className="sr-only">Filter by project</span>
          <select className="input input--sm" value={filter.project} onChange={(e) => setFilter((f) => ({ ...f, project: e.target.value }))}>
            <option value="">All projects</option>
            {board.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {board.tasks.length === 0 ? (
        <Empty title="Your board is empty">Type your first task in the bar above, the way you'd say it.</Empty>
      ) : (
        <div className="kanban">
          {COLUMNS.map((col, ci) => {
            const items = shown.filter((t) => t.status === col.id).sort((a, b) => a.position - b.position);
            return (
              <section
                key={col.id}
                className={`col col--${col.id} ${over === col.id ? "is-over" : ""}`}
                aria-labelledby={`col-${col.id}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOver(col.id);
                }}
                onDragLeave={() => setOver(null)}
                onDrop={(e) => onDrop(e, col.id)}
              >
                <h2 id={`col-${col.id}`} className="col__h">
                  {col.label} <span className="count">{items.length}</span>
                </h2>
                <ul className="col__list">
                  {items.map((t) => {
                    const who = person(t.assigneeId);
                    const proj = project(t.projectId);
                    const late = isOverdue(t);
                    return (
                      <li
                        key={t.id}
                        className={`tcard ${dragId === t.id ? "is-dragging" : ""} tcard--p${t.priority}`}
                        draggable
                        onDragStart={(e) => {
                          setDragId(t.id);
                          e.dataTransfer.setData("text/plain", t.id);
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        onDragEnd={() => setDragId(null)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => onDrop(e, col.id, t)}
                        style={{ "--project": proj?.color ?? "var(--line-strong)" } as CSSProperties}
                      >
                        <button type="button" className="tcard__open" onClick={() => setEditing(t)}>
                          {proj && <span className="tcard__project">{proj.name}</span>}
                          <span className="tcard__title">{t.title}</span>
                        </button>
                        <div className="tcard__meta">
                          {t.due && (
                            <span className={`tcard__due ${late ? "is-late" : ""}`}>
                              <Icon name="calendar" size={14} />
                              {dueLabel(t.due)}
                              {t.dueTime && ` ${t.dueTime}`}
                            </span>
                          )}
                          {t.estimate > 0 && (
                            <span>
                              <Icon name="timer" size={14} />
                              {minutes(t.estimate)}
                            </span>
                          )}
                          {t.tags.map((tag) => (
                            <span key={tag} className="tag">
                              #{tag}
                            </span>
                          ))}
                          {who && (
                            <span className="tcard__who" title={who.name} style={{ "--tone": who.color } as CSSProperties}>
                              {who.name
                                .split(" ")
                                .map((w) => w[0])
                                .slice(0, 2)
                                .join("")}
                            </span>
                          )}
                        </div>
                        <div className="tcard__move" aria-label={`Move ${t.title}`}>
                          {ci > 0 && (
                            <button type="button" className="icon-btn icon-btn--sm" onClick={() => move(t, COLUMNS[ci - 1].id)} aria-label={`Move to ${COLUMNS[ci - 1].label}`}>
                              <Icon name="left" size={14} />
                            </button>
                          )}
                          {ci < COLUMNS.length - 1 && (
                            <button type="button" className="icon-btn icon-btn--sm" onClick={() => move(t, COLUMNS[ci + 1].id)} aria-label={`Move to ${COLUMNS[ci + 1].label}`}>
                              <Icon name="right" size={14} />
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      {editing && <TaskPanel task={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
