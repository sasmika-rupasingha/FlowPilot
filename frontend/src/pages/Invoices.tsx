import { useState } from "react";
import type { Invoice } from "../api/types";
import { ErrorSummary, Field, FormFooter, Icon, PageHeader, Panel, Skeleton, useFormSubmit, type FormErrors } from "../ui";
import { api } from "../api/client";
import { useApp, useData } from "../state";
import { addDays, minutes, parseDate, toISODate } from "../lib/format";
import { Empty } from "../components/art";

const fmt = (s: string) => parseDate(s).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

function NewInvoice({ onClose, onCreated }: { onClose: () => void; onCreated: (i: Invoice) => void }) {
  const { board, run } = useApp();
  const today = toISODate(new Date());
  const [f, setF] = useState({ clientId: board.clients[0]?.id ?? "", from: addDays(today, -30), to: today, dueDays: 14 });
  const { errors, saving, submit, formRef } = useFormSubmit(
    () => {
      const e: FormErrors = {};
      if (!f.clientId) e.clientId = "Choose a client.";
      if (f.to < f.from) e.to = "The end is before the start.";
      return e;
    },
    async () => {
      const inv = await run(() => api<Invoice>("POST", "/invoices", { clientId: f.clientId, periodFrom: f.from, periodTo: f.to, dueDays: f.dueDays }));
      if (inv) onCreated(inv);
    },
  );
  return (
    <Panel open onClose={onClose} eyebrow="Invoices" title="Invoice tracked time" footer={<FormFooter formId="inv-form" saving={saving} label="Create invoice" onCancel={onClose} />}>
      <form id="inv-form" ref={formRef} onSubmit={submit} noValidate className="form">
        <ErrorSummary errors={errors} />
        <Field label="Client" error={errors.clientId}>
          {(p) => (
            <select {...p} className="input" value={f.clientId} onChange={(e) => setF({ ...f, clientId: e.target.value })}>
              {board.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <div className="form__row">
          <Field label="From">{(p) => <input {...p} type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />}</Field>
          <Field label="To" error={errors.to}>
            {(p) => <input {...p} type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />}
          </Field>
        </div>
        <Field label="Payment due after (days)">
          {(p) => <input {...p} type="number" min={0} max={120} className="input" value={f.dueDays} onChange={(e) => setF({ ...f, dueDays: Number(e.target.value) || 0 })} />}
        </Field>
        <p className="microcopy">
          <Icon name="info" size={16} /> Uses unbilled, billable time on this client's projects. Each line is rounded up to 15 minutes and priced at the client's rate, or each person's rate when the client has none.
        </p>
      </form>
    </Panel>
  );
}

function InvoiceView({ inv }: { inv: Invoice }) {
  const { me, money, run } = useApp();
  return (
    <article className="invoice" aria-label={`Invoice ${inv.number}`}>
      <header className="invoice__head">
        <div>
          <p className="eyebrow">Invoice</p>
          <h2 className="h2">{inv.number}</h2>
          <p className="muted">
            Issued {fmt(inv.issued)} · Due {fmt(inv.due)}
          </p>
        </div>
        <div className="invoice__from">
          <strong>{me.workspace?.name}</strong>
          <span>{me.email}</span>
        </div>
      </header>
      <div className="invoice__to">
        <p className="eyebrow">Bill to</p>
        <strong>{inv.client?.name}</strong>
        <span className="invoice__addr">{inv.client?.address}</span>
        <span>{inv.client?.email}</span>
      </div>
      <p className="muted">
        Work from {fmt(inv.periodFrom)} to {fmt(inv.periodTo)}
      </p>
      <table className="invoice__lines">
        <thead>
          <tr>
            <th scope="col">Work</th>
            <th scope="col">Time</th>
            <th scope="col">Rate / h</th>
            <th scope="col">Amount</th>
          </tr>
        </thead>
        <tbody>
          {inv.lines.map((l, i) => (
            <tr key={i}>
              <td>
                <strong>{l.task}</strong>
                <small>{l.project}</small>
              </td>
              <td>{minutes(l.minutes)}</td>
              <td>{money(l.rate * 100)}</td>
              <td>{money(l.amount)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={3}>
              Total
            </th>
            <td>{money(inv.total)}</td>
          </tr>
        </tfoot>
      </table>
      <div className="invoice__actions no-print">
        <button type="button" className="btn btn--primary" onClick={() => window.print()}>
          <Icon name="note" size={18} /> Print or save as PDF
        </button>
        {inv.status !== "paid" && (
          <button type="button" className="btn btn--quiet" onClick={() => run(() => api("PUT", `/invoices/${inv.id}/status`, { status: inv.status === "draft" ? "sent" : "paid" }), "Invoice updated.")}>
            Mark as {inv.status === "draft" ? "sent" : "paid"}
          </button>
        )}
      </div>
    </article>
  );
}

export function InvoicesPage() {
  const { board, money, run, askConfirm } = useApp();
  const { data, loading } = useData<Invoice[]>("/invoices");
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = data?.find((i) => i.id === openId) ?? null;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Billing"
        title="Invoices"
        intro="Turn tracked time into an invoice in two clicks. Time on an invoice is locked until the invoice is deleted."
        cta={
          <button type="button" className="btn btn--primary phead__cta" onClick={() => setCreating(true)} disabled={!board.clients.length}>
            <Icon name="plus" size={18} /> New invoice
          </button>
        }
      />
      {loading && !data ? (
        <Skeleton label="Loading invoices" />
      ) : !data?.length ? (
        <Empty title="No invoices yet">Log billable time on a client's project, then create an invoice.</Empty>
      ) : (
        <div className="invgrid">
          <ul className="invlist no-print">
            {data.map((i) => (
              <li key={i.id}>
                <button type="button" className={`invrow ${openId === i.id ? "is-on" : ""}`} onClick={() => setOpenId(i.id)}>
                  <span>
                    <strong>{i.number}</strong>
                    <small>{i.client?.name}</small>
                  </span>
                  <span className={`status status--${i.status}`}>{i.status}</span>
                  <span className="invrow__total">{money(i.total)}</span>
                </button>
              </li>
            ))}
          </ul>
          {open ? (
            <div>
              <InvoiceView inv={open} />
              {open.status !== "paid" && (
                <button
                  type="button"
                  className="btn btn--text btn--danger no-print"
                  onClick={() =>
                    askConfirm({
                      title: `Delete ${open.number}?`,
                      body: "Its time entries become unbilled again.",
                      confirmLabel: "Delete invoice",
                      danger: true,
                      onConfirm: () => run(() => api("DELETE", `/invoices/${open.id}`), "Invoice deleted.").then(() => setOpenId(null)),
                    })
                  }
                >
                  <Icon name="trash" size={16} /> Delete invoice
                </button>
              )}
            </div>
          ) : (
            <p className="muted">Choose an invoice to see it.</p>
          )}
        </div>
      )}
      {creating && (
        <NewInvoice
          onClose={() => setCreating(false)}
          onCreated={(i) => {
            setCreating(false);
            setOpenId(i.id);
          }}
        />
      )}
    </div>
  );
}
