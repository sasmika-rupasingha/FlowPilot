import { useState, type FormEvent } from "react";
import type { TimeEntry } from "../api/types";
import { Icon, PageHeader, Skeleton } from "../ui";
import { api } from "../api/client";
import { useApp, useData } from "../state";
import { addDays, minutes, parseDate, toISODate, weekStart } from "../lib/format";
import { Empty } from "../components/art";

export function TimePage() {
  const { board, run, askConfirm } = useApp();
  const [start, setStart] = useState(() => weekStart(toISODate(new Date())));
  const end = addDays(start, 6);
  const { data, loading } = useData<TimeEntry[]>(`/time?start=${start}&end=${end}`);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const [f, setF] = useState({ taskId: "", personId: board.people[0]?.id ?? "", date: toISODate(new Date()), hours: "", note: "", billable: true });

  const task = (id: string | null) => board.tasks.find((t) => t.id === id);
  const project = (id: string | null) => board.projects.find((p) => p.id === id);
  const person = (id: string | null) => board.people.find((p) => p.id === id);
  const entries = data ?? [];
  const total = entries.reduce((s, e) => s + e.minutes, 0);
  const billable = entries.filter((e) => e.billable).reduce((s, e) => s + e.minutes, 0);

  const add = (e: FormEvent) => {
    e.preventDefault();
    const mins = Math.round(parseFloat(f.hours) * 60);
    if (!mins || mins < 1) return;
    run(
      () => api("POST", "/time", { taskId: f.taskId || null, personId: f.personId || null, date: f.date, minutes: mins, note: f.note.trim(), billable: f.billable }),
      `${minutes(mins)} logged.`,
    ).then(() => setF((x) => ({ ...x, hours: "", note: "" })));
  };

  return (
    <div className="page">
      <PageHeader eyebrow="Timesheet" title="Time" intro="Log time against tasks. Billable time for a client's projects goes onto their next invoice." />

      <form className="timeadd band" onSubmit={add}>
        <label className="field">
          <span className="field__label">Task</span>
          <select className="input" value={f.taskId} onChange={(e) => setF({ ...f, taskId: e.target.value })}>
            <option value="">No task (general)</option>
            {board.projects.map((p) => (
              <optgroup key={p.id} label={p.name}>
                {board.tasks
                  .filter((t) => t.projectId === p.id)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field__label">Who</span>
          <select className="input" value={f.personId} onChange={(e) => setF({ ...f, personId: e.target.value })}>
            {board.people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field__label">Date</span>
          <input type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
        </label>
        <label className="field timeadd__hours">
          <span className="field__label">Hours</span>
          <input className="input" inputMode="decimal" placeholder="1.5" value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} />
        </label>
        <label className="field timeadd__note">
          <span className="field__label">Note</span>
          <input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="What you did" />
        </label>
        <label className="timeadd__bill">
          <input type="checkbox" checked={f.billable} onChange={(e) => setF({ ...f, billable: e.target.checked })} /> Billable
        </label>
        <button type="submit" className="btn btn--primary" disabled={!parseFloat(f.hours)}>
          <Icon name="plus" size={18} /> Log time
        </button>
      </form>

      <div className="toolbar">
        <button type="button" className="icon-btn" aria-label="Previous week" onClick={() => setStart(addDays(start, -7))}>
          <Icon name="left" />
        </button>
        <h2 className="h3">
          {parseDate(start).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – {parseDate(end).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
        </h2>
        <button type="button" className="icon-btn" aria-label="Next week" onClick={() => setStart(addDays(start, 7))}>
          <Icon name="right" />
        </button>
        <p className="muted toolbar__end">
          {minutes(total)} total · {minutes(billable)} billable
        </p>
      </div>

      {loading && !data ? (
        <Skeleton label="Loading timesheet" />
      ) : entries.length === 0 ? (
        <Empty title="No time this week">Log time above, or from a task on the board.</Empty>
      ) : (
        <div className="sheet">
          {days.map((day) => {
            const list = entries.filter((e) => e.date === day);
            return (
              <section key={day} className="sheet__day" aria-label={parseDate(day).toLocaleDateString("en-GB", { weekday: "long" })}>
                <h3 className="sheet__h">
                  <span>{parseDate(day).toLocaleDateString("en-GB", { weekday: "short", day: "numeric" })}</span>
                  <small>{minutes(list.reduce((s, e) => s + e.minutes, 0))}</small>
                </h3>
                <ul>
                  {list.map((e) => (
                    <li key={e.id} className="sheet__entry" style={{ borderColor: project(e.projectId)?.color }}>
                      <strong>{minutes(e.minutes)}</strong>
                      <span>{task(e.taskId)?.title ?? (e.note || "General work")}</span>
                      <small>
                        {project(e.projectId)?.name ?? "No project"} · {person(e.personId)?.name.split(" ")[0] ?? "—"}
                        {!e.billable && " · not billable"}
                        {e.invoiceId && " · invoiced"}
                      </small>
                      {!e.invoiceId && (
                        <button
                          type="button"
                          className="icon-btn icon-btn--sm icon-btn--danger"
                          aria-label="Delete entry"
                          onClick={() => askConfirm({ title: "Delete this time entry?", body: `${minutes(e.minutes)} on ${day}.`, confirmLabel: "Delete", danger: true, onConfirm: () => run(() => api("DELETE", `/time/${e.id}`)) })}
                        >
                          <Icon name="trash" size={14} />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
