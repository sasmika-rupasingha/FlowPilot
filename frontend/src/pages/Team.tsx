import { useState, type CSSProperties } from "react";
import type { Client, Me, Person, Project } from "../api/types";
import { ErrorSummary, Field, FormFooter, Icon, PageHeader, Panel, useFormSubmit, EMAIL_RE, type FormErrors } from "../ui";
import { api } from "../api/client";
import { useApp } from "../state";

type Kind = "people" | "clients" | "projects";
type Editing = { kind: Kind; row?: Person | Client | Project } | null;

const COLORS = ["#3D6600", "#2F5D8A", "#B0532A", "#8A6A12", "#6B4FB3", "#1F6F78"];

function EditPanel({ kind, row, onClose }: { kind: Kind; row?: Person | Client | Project; onClose: () => void }) {
  const { board, run } = useApp();
  const [f, setF] = useState<Record<string, string>>(() => {
    const r = (row ?? {}) as Record<string, unknown>;
    return {
      name: String(r.name ?? ""),
      email: String(r.email ?? ""),
      role: String(r.role ?? ""),
      hourlyRate: r.hourlyRate === null || r.hourlyRate === undefined ? "" : String(r.hourlyRate),
      capacity: String(r.capacity ?? 360),
      address: String(r.address ?? ""),
      clientId: String(r.clientId ?? ""),
      color: String(r.color ?? COLORS[(board[kind].length || 0) % COLORS.length]),
    };
  });
  const set = (k: string, v: string) => setF((p) => ({ ...p, [k]: v }));
  const title = { people: "team member", clients: "client", projects: "project" }[kind];

  const { errors, saving, submit, formRef } = useFormSubmit(
    () => {
      const e: FormErrors = {};
      if (!f.name.trim()) e.name = "Add a name.";
      if (f.email && !EMAIL_RE.test(f.email)) e.email = "Enter a valid email or leave it empty.";
      if (f.hourlyRate && !/^\d+$/.test(f.hourlyRate)) e.hourlyRate = "Whole numbers only.";
      return e;
    },
    async () => {
      const body =
        kind === "people"
          ? { name: f.name.trim(), email: f.email.trim(), role: f.role.trim(), hourlyRate: Number(f.hourlyRate || 0), capacity: Number(f.capacity || 0), color: f.color }
          : kind === "clients"
            ? { name: f.name.trim(), email: f.email.trim(), address: f.address, hourlyRate: f.hourlyRate === "" ? null : Number(f.hourlyRate) }
            : { name: f.name.trim(), clientId: f.clientId || null, color: f.color };
      await run(() => (row ? api("PUT", `/${kind}/${row.id}`, body) : api("POST", `/${kind}`, body)), row ? "Saved." : `${f.name.trim()} added.`);
      onClose();
    },
  );

  return (
    <Panel open onClose={onClose} eyebrow="Team & clients" title={row ? `Edit ${title}` : `Add a ${title}`} footer={<FormFooter formId="edit-form" saving={saving} label="Save" onCancel={onClose} />}>
      <form id="edit-form" ref={formRef} onSubmit={submit} noValidate className="form">
        <ErrorSummary errors={errors} />
        <Field label="Name" error={errors.name}>
          {(p) => <input {...p} className="input" value={f.name} onChange={(e) => set("name", e.target.value)} />}
        </Field>
        {kind !== "projects" && (
          <Field label="Email" optional error={errors.email}>
            {(p) => <input {...p} type="email" className="input" value={f.email} onChange={(e) => set("email", e.target.value)} />}
          </Field>
        )}
        {kind === "people" && (
          <>
            <Field label="Role" optional>
              {(p) => <input {...p} className="input" value={f.role} onChange={(e) => set("role", e.target.value)} placeholder="e.g. Designer" />}
            </Field>
            <div className="form__row">
              <Field label="Hourly rate" error={errors.hourlyRate}>
                {(p) => <input {...p} inputMode="numeric" className="input" value={f.hourlyRate} onChange={(e) => set("hourlyRate", e.target.value)} />}
              </Field>
              <Field label="Capacity (minutes per weekday)">
                {(p) => <input {...p} type="number" min={0} max={720} step={30} className="input" value={f.capacity} onChange={(e) => set("capacity", e.target.value)} />}
              </Field>
            </div>
          </>
        )}
        {kind === "clients" && (
          <>
            <Field label="Hourly rate" optional hint="When set, invoices use this rate instead of each person's." error={errors.hourlyRate}>
              {(p) => <input {...p} inputMode="numeric" className="input" value={f.hourlyRate} onChange={(e) => set("hourlyRate", e.target.value)} />}
            </Field>
            <Field label="Billing address" optional>
              {(p) => <textarea {...p} rows={3} className="input" value={f.address} onChange={(e) => set("address", e.target.value)} />}
            </Field>
          </>
        )}
        {kind === "projects" && (
          <Field label="Client" optional>
            {(p) => (
              <select {...p} className="input" value={f.clientId} onChange={(e) => set("clientId", e.target.value)}>
                <option value="">Internal (no client)</option>
                {board.clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        {kind !== "clients" && (
          <fieldset className="swatches">
            <legend className="field__label">Colour</legend>
            {COLORS.map((c) => (
              <label key={c} className={`swatch ${f.color === c ? "is-on" : ""}`} style={{ "--swatch": c } as CSSProperties}>
                <input type="radio" name="color" value={c} checked={f.color === c} onChange={() => set("color", c)} />
                <span className="sr-only">{c}</span>
              </label>
            ))}
          </fieldset>
        )}
      </form>
    </Panel>
  );
}

function WorkspaceForm() {
  const { me, setMe, run } = useApp();
  const [f, setF] = useState({ name: me.workspace?.name ?? "", currency: me.workspace?.currency ?? "LKR", invoicePrefix: me.workspace?.invoicePrefix ?? "INV" });
  return (
    <form
      className="form form--inline"
      onSubmit={async (e) => {
        e.preventDefault();
        const res = await run(() => api<Me>("PUT", "/workspace", { ...f, currency: f.currency.toUpperCase(), invoicePrefix: f.invoicePrefix.toUpperCase() }), "Workspace saved.");
        if (res) setMe(res);
      }}
    >
      <div className="form__row">
        <Field label="Workspace name">{(p) => <input {...p} className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
        <Field label="Currency (3 letters)">{(p) => <input {...p} className="input" maxLength={3} value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })} />}</Field>
        <Field label="Invoice prefix">{(p) => <input {...p} className="input" maxLength={10} value={f.invoicePrefix} onChange={(e) => setF({ ...f, invoicePrefix: e.target.value })} />}</Field>
      </div>
      <div className="form__actions">
        <button type="submit" className="btn btn--primary">
          <Icon name="check" size={18} /> Save workspace
        </button>
      </div>
    </form>
  );
}

export function TeamPage() {
  const { board, money, run, askConfirm, signOut } = useApp();
  const [editing, setEditing] = useState<Editing>(null);

  const remove = (kind: Kind, row: { id: string; name: string }) =>
    askConfirm({ title: `Remove ${row.name}?`, body: "Tasks and time keep their history but lose this link.", confirmLabel: "Remove", danger: true, onConfirm: () => run(() => api("DELETE", `/${kind}/${row.id}`), `${row.name} removed.`) });

  const section = (kind: Kind, title: string, rows: { id: string; name: string }[], detail: (r: never) => string) => (
    <section className="setrow" aria-labelledby={`h-${kind}`}>
      <div className="setrow__label">
        <h2 id={`h-${kind}`} className="h3">
          {title} <span className="count">{rows.length}</span>
        </h2>
        <button type="button" className="btn btn--quiet btn--sm" onClick={() => setEditing({ kind })}>
          <Icon name="plus" size={16} /> Add
        </button>
      </div>
      <ul className="rows">
        {rows.map((r) => (
          <li key={r.id} className="row" style={{ "--tone": (r as { color?: string }).color ?? "var(--line-strong)" } as CSSProperties}>
            <span className="row__dot" />
            <span className="row__main">
              <strong>{r.name}</strong>
              <small>{detail(r as never)}</small>
            </span>
            <button type="button" className="icon-btn" aria-label={`Edit ${r.name}`} onClick={() => setEditing({ kind, row: r as Person })}>
              <Icon name="edit" />
            </button>
            <button type="button" className="icon-btn icon-btn--danger" aria-label={`Remove ${r.name}`} onClick={() => remove(kind, r)}>
              <Icon name="trash" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <div className="page">
      <PageHeader eyebrow="Settings" title="Team & clients" intro="Who does the work, who pays for it, and the projects in between." />
      <div className="settings">
        {section("people", "Team", board.people, (p: Person) => [p.role, `${money(p.hourlyRate * 100)}/h`, `${Math.round(p.capacity / 60)}h a day`].filter(Boolean).join(" · "))}
        {section("clients", "Clients", board.clients, (c: Client) => [c.email, c.hourlyRate !== null ? `${money(c.hourlyRate * 100)}/h` : "people's rates"].filter(Boolean).join(" · "))}
        {section("projects", "Projects", board.projects, (p: Project) => board.clients.find((c) => c.id === p.clientId)?.name ?? "Internal")}
        <section className="setrow" aria-labelledby="h-ws">
          <div className="setrow__label">
            <h2 id="h-ws" className="h3">
              Workspace
            </h2>
          </div>
          <div className="stack">
            <WorkspaceForm />
            <button type="button" className="btn btn--quiet" onClick={signOut}>
              Sign out
            </button>
          </div>
        </section>
      </div>
      {editing && <EditPanel kind={editing.kind} row={editing.row} onClose={() => setEditing(null)} />}
    </div>
  );
}
