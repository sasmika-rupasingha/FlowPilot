import { useState } from "react";
import type { Action, Rule, Status, Trigger } from "../api/types";
import { ErrorSummary, Field, FormFooter, Icon, PageHeader, Panel, Skeleton, Switch, useFormSubmit, type FormErrors } from "../ui";
import { api } from "../api/client";
import { useApp, useData } from "../state";
import { Empty } from "../components/art";
import { COLUMNS } from "./Board";

const ACTION_LABEL: Record<Action["type"], string> = {
  assign: "Assign to",
  tag: "Add tag",
  due: "Set due date in (days)",
  move: "Move to column",
  priority: "Set priority",
  estimate: "Set estimate (minutes)",
  notify: "Send a notification",
};

const TEMPLATES: { name: string; trigger: Trigger; actions: Action[] }[] = [
  { name: "Client work goes to review", trigger: { event: "moved", status: "done", tag: "client" }, actions: [{ type: "move", status: "review" }, { type: "notify", message: "“{title}” is ready for client review." }] },
  { name: "Bugs are urgent", trigger: { event: "created", tag: "bug" }, actions: [{ type: "priority", value: 1 }, { type: "due", days: 1 }] },
  { name: "Chase overdue work", trigger: { event: "overdue" }, actions: [{ type: "tag", tag: "late" }, { type: "notify", message: "“{title}” is overdue." }] },
];

function RuleForm({ rule, onClose }: { rule?: Rule; onClose: () => void }) {
  const { board, run } = useApp();
  const [name, setName] = useState(rule?.name ?? "");
  const [trigger, setTrigger] = useState<Trigger>(rule?.trigger ?? { event: "created" });
  const [actions, setActions] = useState<Action[]>(rule?.actions ?? [{ type: "notify", message: "" }]);

  const setAction = (i: number, a: Action) => setActions((xs) => xs.map((x, j) => (j === i ? a : x)));
  const { errors, saving, submit, formRef } = useFormSubmit(
    () => {
      const e: FormErrors = {};
      if (!name.trim()) e.name = "Name the rule.";
      if (!actions.length) e.actions = "Add at least one action.";
      actions.forEach((a, i) => {
        const missing =
          (a.type === "assign" && !a.personId) ||
          (a.type === "tag" && !a.tag) ||
          (a.type === "notify" && !a.message?.trim()) ||
          (a.type === "move" && !a.status) ||
          (a.type === "due" && a.days === undefined) ||
          (a.type === "estimate" && a.minutes === undefined);
        if (missing) e[`a${i}`] = `Action ${i + 1} needs a value.`;
      });
      return e;
    },
    async () => {
      const body = { name: name.trim(), enabled: rule?.enabled ?? true, trigger, actions };
      await run(() => (rule ? api("PUT", `/rules/${rule.id}`, body) : api("POST", "/rules", body)), rule ? "Rule saved." : "Rule added.");
      onClose();
    },
  );

  const blank = (type: Action["type"]): Action =>
    ({ assign: { type, personId: board.people[0]?.id }, tag: { type, tag: "" }, due: { type, days: 1 }, move: { type, status: "review" }, priority: { type, value: 1 }, estimate: { type, minutes: 60 }, notify: { type, message: "" } })[type] as Action;

  return (
    <Panel open onClose={onClose} eyebrow="Automations" title={rule ? "Edit rule" : "New rule"} footer={<FormFooter formId="rule-form" saving={saving} label="Save rule" onCancel={onClose} />}>
      <form id="rule-form" ref={formRef} onSubmit={submit} noValidate className="form">
        <ErrorSummary errors={errors} />
        <Field label="Name" error={errors.name}>
          {(p) => <input {...p} className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Bugs are urgent" />}
        </Field>

        <fieldset className="rulebox">
          <legend className="field__label">When</legend>
          <select className="input" aria-label="Trigger" value={trigger.event} onChange={(e) => setTrigger({ event: e.target.value as Trigger["event"] })}>
            <option value="created">a task is created</option>
            <option value="moved">a task moves to a column</option>
            <option value="overdue">a task becomes overdue</option>
          </select>
          {trigger.event === "moved" && (
            <select className="input" aria-label="Column" value={trigger.status ?? ""} onChange={(e) => setTrigger({ ...trigger, status: (e.target.value || undefined) as Status | undefined })}>
              <option value="">any column</option>
              {COLUMNS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          )}
          <div className="form__row">
            <label className="field">
              <span className="field__label">Only with tag (optional)</span>
              <input className="input" value={trigger.tag ?? ""} onChange={(e) => setTrigger({ ...trigger, tag: e.target.value.replace(/^#/, "") || undefined })} placeholder="client" />
            </label>
            <label className="field">
              <span className="field__label">Only in project (optional)</span>
              <select className="input" value={trigger.projectId ?? ""} onChange={(e) => setTrigger({ ...trigger, projectId: e.target.value || undefined })}>
                <option value="">Any project</option>
                {board.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </fieldset>

        <fieldset className="rulebox">
          <legend className="field__label">Then</legend>
          <ol className="actions">
            {actions.map((a, i) => (
              <li key={i} className={`action ${errors[`a${i}`] ? "has-error" : ""}`}>
                <select className="input" aria-label={`Action ${i + 1}`} value={a.type} onChange={(e) => setAction(i, blank(e.target.value as Action["type"]))}>
                  {Object.entries(ACTION_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                {a.type === "assign" && (
                  <select className="input" aria-label="Person" value={a.personId ?? ""} onChange={(e) => setAction(i, { ...a, personId: e.target.value })}>
                    {board.people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                )}
                {a.type === "tag" && <input className="input" aria-label="Tag" value={a.tag ?? ""} onChange={(e) => setAction(i, { ...a, tag: e.target.value.replace(/^#/, "") })} placeholder="late" />}
                {a.type === "due" && <input className="input" type="number" min={0} aria-label="Days" value={a.days ?? 0} onChange={(e) => setAction(i, { ...a, days: Number(e.target.value) })} />}
                {a.type === "estimate" && <input className="input" type="number" min={0} step={15} aria-label="Minutes" value={a.minutes ?? 0} onChange={(e) => setAction(i, { ...a, minutes: Number(e.target.value) })} />}
                {a.type === "move" && (
                  <select className="input" aria-label="Column" value={a.status} onChange={(e) => setAction(i, { ...a, status: e.target.value as Status })}>
                    {COLUMNS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                )}
                {a.type === "priority" && (
                  <select className="input" aria-label="Priority" value={a.value} onChange={(e) => setAction(i, { ...a, value: Number(e.target.value) as 1 | 2 | 3 })}>
                    <option value={1}>High</option>
                    <option value={2}>Normal</option>
                    <option value={3}>Low</option>
                  </select>
                )}
                {a.type === "notify" && <input className="input" aria-label="Message" value={a.message ?? ""} onChange={(e) => setAction(i, { ...a, message: e.target.value })} placeholder="“{title}” needs a look" />}
                <button type="button" className="icon-btn icon-btn--sm" aria-label={`Remove action ${i + 1}`} onClick={() => setActions((xs) => xs.filter((_, j) => j !== i))}>
                  <Icon name="x" size={14} />
                </button>
              </li>
            ))}
          </ol>
          {actions.length < 6 && (
            <button type="button" className="btn btn--quiet btn--sm" onClick={() => setActions((xs) => [...xs, blank("tag")])}>
              <Icon name="plus" size={16} /> Add action
            </button>
          )}
          <p className="microcopy">
            <Icon name="info" size={16} /> Use {"{title}"} in a message for the task's title. Rules don't trigger each other, so they can't loop.
          </p>
        </fieldset>
      </form>
    </Panel>
  );
}

export function AutomationsPage() {
  const { run, askConfirm } = useApp();
  const { data, loading } = useData<Rule[]>("/rules");
  const [editing, setEditing] = useState<Rule | "new" | null>(null);

  const toggle = (r: Rule, enabled: boolean) => run(() => api("PUT", `/rules/${r.id}`, { name: r.name, enabled, trigger: r.trigger, actions: r.actions }), enabled ? "Rule turned on." : "Rule paused.");
  const fromTemplate = (t: (typeof TEMPLATES)[number]) => run(() => api("POST", "/rules", { ...t, enabled: true }), `“${t.name}” added.`);

  return (
    <div className="page">
      <PageHeader
        eyebrow="Automations"
        title="Rules that do the busywork"
        intro="When something happens to a task, FlowPilot can assign it, tag it, move it, set a date or notify the team."
        cta={
          <button type="button" className="btn btn--primary phead__cta" onClick={() => setEditing("new")}>
            <Icon name="plus" size={18} /> New rule
          </button>
        }
      />
      {loading && !data ? (
        <Skeleton label="Loading rules" />
      ) : !data?.length ? (
        <Empty title="No rules yet">Start from a template below, or write your own.</Empty>
      ) : (
        <ul className="rules">
          {data.map((r) => (
            <li key={r.id} className={`rule ${r.enabled ? "" : "is-off"}`}>
              <Icon name="bolt" size={20} />
              <div className="rule__main">
                <strong>{r.name}</strong>
                <p>{r.summary}</p>
                <small className="muted">
                  Ran {r.runs} time{r.runs === 1 ? "" : "s"}
                </small>
              </div>
              <Switch checked={r.enabled} onChange={(v) => toggle(r, v)} label={`${r.name} on`} />
              <button type="button" className="icon-btn" aria-label={`Edit ${r.name}`} onClick={() => setEditing(r)}>
                <Icon name="edit" />
              </button>
              <button
                type="button"
                className="icon-btn icon-btn--danger"
                aria-label={`Delete ${r.name}`}
                onClick={() => askConfirm({ title: `Delete “${r.name}”?`, body: r.summary, confirmLabel: "Delete rule", danger: true, onConfirm: () => run(() => api("DELETE", `/rules/${r.id}`), "Rule deleted.") })}
              >
                <Icon name="trash" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <section className="templates" aria-labelledby="tpl-h">
        <h2 id="tpl-h" className="h3">
          Templates
        </h2>
        <div className="templates__row">
          {TEMPLATES.filter((t) => !data?.some((r) => r.name === t.name)).map((t) => (
            <button key={t.name} type="button" className="template" onClick={() => fromTemplate(t)}>
              <Icon name="spark" size={18} />
              <strong>{t.name}</strong>
              <span className="muted">Add</span>
            </button>
          ))}
        </div>
      </section>
      {editing && <RuleForm rule={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
