"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FilePlus2, FileUp, Paperclip, Pencil, Plus, Table, Trash2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  TEMPLATE_CSV,
  formatMoney,
  importSpreadsheet,
  matchPdfToInvoice,
  parseMoney,
  type ImportResult,
  type InvoiceStatus,
} from "@/lib/billing/parse";

// Agency-only controls on the client's Billing page. Clients never get this
// component; every route it calls also checks for an agency admin.

export type AdminInvoice = {
  id: string;
  number: string;
  issued_on: string;
  due_on: string | null;
  amount_cents: number;
  balance_cents: number;
  status: InvoiceStatus;
  paid_on: string | null;
  memo: string | null;
  has_pdf: boolean;
};

const input = "w-full rounded-lg border border-ash bg-white px-3 py-2 text-sm outline-none focus:border-oxford focus:ring-2 focus:ring-oxford/10";
const primary = "flex items-center justify-center gap-1.5 rounded-lg bg-rust px-3 py-2 text-sm font-semibold text-white hover:bg-rust-700 disabled:opacity-50";
const secondary = "flex items-center justify-center gap-1.5 rounded-lg border border-ash bg-white px-3 py-2 text-sm text-oxford hover:border-oxford disabled:opacity-50";
const iconBtn = "rounded-md p-1.5 text-zinc-500 hover:bg-ash-100 hover:text-oxford disabled:opacity-50";

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json;
}

async function uploadPdf(slug: string, invoiceId: string, file: File) {
  const start = await call(`/api/${slug}/billing/upload-url`, "POST", { invoice_id: invoiceId, size: file.size });
  const { error } = await createClient()
    .storage.from("billing")
    .uploadToSignedUrl(start.path, start.token, file, { contentType: "application/pdf" });
  if (error) throw new Error(error.message);
  await call(`/api/${slug}/billing/invoices/${invoiceId}/pdf`, "POST", { path: start.path, name: file.name });
}

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-oxford/40 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`max-h-[90vh] w-full overflow-y-auto rounded-2xl bg-white p-6 shadow-xl ${wide ? "max-w-3xl" : "max-w-lg"}`}>
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-oxford">{title}</h3>
          <button type="button" aria-label="Close" className={iconBtn} onClick={onClose}>
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const dollars = (cents: number | null | undefined) => (cents === null || cents === undefined ? "" : (cents / 100).toFixed(2));

// ─── Add or edit an invoice ────────────────────────────────────────────────
function InvoiceForm({ slug, invoice, onDone }: { slug: string; invoice?: AdminInvoice; onDone: () => void }) {
  const router = useRouter();
  const [status, setStatus] = useState<InvoiceStatus>(invoice?.status ?? "open");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const amount = parseMoney(String(f.get("amount")));
    const balanceRaw = String(f.get("balance") ?? "").trim();
    const balance = status === "open" ? (balanceRaw ? parseMoney(balanceRaw) : amount) : 0;
    if (amount === null || amount < 0) return setError("Enter the amount, like 1500.00.");
    if (balance === null || balance < 0) return setError("Enter the open balance, like 500.00, or leave it blank if nothing is paid.");
    const body = {
      number: String(f.get("number")),
      issued_on: String(f.get("issued_on")),
      due_on: String(f.get("due_on") || "") || null,
      amount_cents: amount,
      balance_cents: balance,
      status,
      paid_on: String(f.get("paid_on") || "") || null,
      memo: String(f.get("memo") || "") || null,
    };
    setBusy(true);
    setError(null);
    try {
      const id = invoice
        ? (await call(`/api/${slug}/billing/invoices/${invoice.id}`, "PATCH", body), invoice.id)
        : (await call(`/api/${slug}/billing/invoices`, "POST", body)).id;
      const file = fileRef.current?.files?.[0];
      if (file) await uploadPdf(slug, id, file);
      onDone();
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
      <label>
        <span className="font-medium">Invoice number</span>
        <input name="number" required defaultValue={invoice?.number} className={`${input} mt-1`} placeholder="1043" />
      </label>
      <label>
        <span className="font-medium">Amount</span>
        <input name="amount" required inputMode="decimal" defaultValue={dollars(invoice?.amount_cents)} className={`${input} mt-1`} placeholder="1500.00" />
      </label>
      <label>
        <span className="font-medium">Invoice date</span>
        <input name="issued_on" type="date" required defaultValue={invoice?.issued_on} className={`${input} mt-1`} />
      </label>
      <label>
        <span className="font-medium">Due date (optional)</span>
        <input name="due_on" type="date" defaultValue={invoice?.due_on ?? ""} className={`${input} mt-1`} />
      </label>
      <label>
        <span className="font-medium">Status</span>
        <select value={status} onChange={(e) => setStatus(e.target.value as InvoiceStatus)} className={`${input} mt-1`}>
          <option value="open">Open</option>
          <option value="paid">Paid</option>
          <option value="void">Void</option>
        </select>
      </label>
      {status === "open" && (
        <label>
          <span className="font-medium">Open balance (optional)</span>
          <input name="balance" inputMode="decimal" defaultValue={invoice?.status === "open" ? dollars(invoice.balance_cents) : ""} className={`${input} mt-1`} placeholder="Blank means nothing paid yet" />
        </label>
      )}
      {status === "paid" && (
        <label>
          <span className="font-medium">Paid on (optional)</span>
          <input name="paid_on" type="date" defaultValue={invoice?.paid_on ?? ""} className={`${input} mt-1`} />
        </label>
      )}
      <label className="sm:col-span-2">
        <span className="font-medium">Description (optional)</span>
        <input name="memo" defaultValue={invoice?.memo ?? ""} className={`${input} mt-1`} placeholder="December SEO retainer" />
      </label>
      <label className="sm:col-span-2">
        <span className="font-medium">{invoice?.has_pdf ? "Replace the PDF (optional)" : "PDF (optional)"}</span>
        <input ref={fileRef} type="file" accept="application/pdf,.pdf" className="mt-1 block w-full text-sm" />
      </label>
      {error && <p className="text-rust sm:col-span-2">{error}</p>}
      <div className="flex justify-end gap-2 sm:col-span-2">
        <button type="button" className={secondary} onClick={onDone}>
          Cancel
        </button>
        <button type="submit" disabled={busy} className={primary}>
          {busy ? "Saving…" : invoice ? "Save changes" : "Add invoice"}
        </button>
      </div>
    </form>
  );
}

// ─── Add a payment ─────────────────────────────────────────────────────────
function PaymentForm({ slug, numbers, onDone }: { slug: string; numbers: string[]; onDone: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const amount = parseMoney(String(f.get("amount")));
    if (!amount || amount <= 0) return setError("Enter the amount, like 1500.00.");
    setBusy(true);
    setError(null);
    try {
      await call(`/api/${slug}/billing/payments`, "POST", {
        paid_on: String(f.get("paid_on")),
        amount_cents: amount,
        method: String(f.get("method") || "") || null,
        reference: String(f.get("reference") || ""),
        invoice_number: String(f.get("invoice_number") || "") || null,
      });
      onDone();
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
      <label>
        <span className="font-medium">Date</span>
        <input name="paid_on" type="date" required className={`${input} mt-1`} />
      </label>
      <label>
        <span className="font-medium">Amount</span>
        <input name="amount" required inputMode="decimal" className={`${input} mt-1`} placeholder="1500.00" />
      </label>
      <label>
        <span className="font-medium">Method (optional)</span>
        <input name="method" className={`${input} mt-1`} placeholder="ACH, card, or check" />
      </label>
      <label>
        <span className="font-medium">Reference (optional)</span>
        <input name="reference" className={`${input} mt-1`} placeholder="Check number or transaction ID" />
      </label>
      <label className="sm:col-span-2">
        <span className="font-medium">For invoice (optional)</span>
        <select name="invoice_number" className={`${input} mt-1`} defaultValue="">
          <option value="">Not tied to one invoice</option>
          {numbers.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <p className="text-xs text-zinc-500 sm:col-span-2">Adding a payment doesn’t change an invoice’s status. Edit the invoice to mark it paid.</p>
      {error && <p className="text-rust sm:col-span-2">{error}</p>}
      <div className="flex justify-end gap-2 sm:col-span-2">
        <button type="button" className={secondary} onClick={onDone}>
          Cancel
        </button>
        <button type="submit" disabled={busy} className={primary}>
          {busy ? "Saving…" : "Add payment"}
        </button>
      </div>
    </form>
  );
}

// ─── Import a spreadsheet ──────────────────────────────────────────────────
function ImportForm({ slug, onDone }: { slug: string; onDone: () => void }) {
  const router = useRouter();
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setMessage(null);
    if (!file) return setResult(null);
    if (!/\.csv$/i.test(file.name)) {
      setResult(null);
      return setMessage("Save the spreadsheet as CSV first (in Excel or Google Sheets: File, then Save as or Download, then CSV).");
    }
    setResult(importSpreadsheet(await file.text()));
  }

  async function run() {
    if (!result) return;
    setBusy(true);
    setMessage(null);
    try {
      const r = await call(`/api/${slug}/billing/import`, "POST", { invoices: result.invoices, payments: result.payments });
      setMessage(`Imported ${r.invoices} invoice${r.invoices === 1 ? "" : "s"} and ${r.payments} new payment${r.payments === 1 ? "" : "s"}.`);
      setResult(null);
      router.refresh();
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const templateHref = `data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE_CSV)}`;

  return (
    <div className="mt-4 text-sm">
      <p className="text-zinc-600">
        Upload a CSV of invoices, payments, or both. A QuickBooks report exported to a spreadsheet works (Transaction List by Customer, or an
        invoice list), as does{" "}
        <a href={templateHref} download="billing-template.csv" className="font-medium text-rust underline">
          this template
        </a>
        . Invoices already here are updated by number, and payments already here aren’t added twice.
      </p>
      <input type="file" accept=".csv,text/csv" onChange={onFile} className="mt-3 block w-full text-sm" aria-label="Spreadsheet (CSV)" />
      {result && (
        <div className="mt-4 rounded-xl border border-ash/60 bg-paper p-4">
          <p className="font-medium text-oxford">
            Found {result.invoices.length} invoice{result.invoices.length === 1 ? "" : "s"} and {result.payments.length} payment
            {result.payments.length === 1 ? "" : "s"}.
          </p>
          {result.invoices.length > 0 && (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-zinc-500">
                  <tr>
                    <th className="py-1 pr-3 font-medium">Number</th>
                    <th className="py-1 pr-3 font-medium">Date</th>
                    <th className="py-1 pr-3 font-medium">Due</th>
                    <th className="py-1 pr-3 text-right font-medium">Amount</th>
                    <th className="py-1 pr-3 text-right font-medium">Open</th>
                    <th className="py-1 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {result.invoices.slice(0, 8).map((i) => (
                    <tr key={i.number} className="border-t border-ash/40">
                      <td className="py-1 pr-3">{i.number}</td>
                      <td className="py-1 pr-3">{i.issued_on}</td>
                      <td className="py-1 pr-3">{i.due_on ?? ""}</td>
                      <td className="py-1 pr-3 text-right">{formatMoney(i.amount_cents)}</td>
                      <td className="py-1 pr-3 text-right">{formatMoney(i.balance_cents)}</td>
                      <td className="py-1 capitalize">{i.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {result.invoices.length > 8 && <p className="mt-1 text-xs text-zinc-500">…and {result.invoices.length - 8} more.</p>}
            </div>
          )}
          {result.skipped.length > 0 && (
            <details className="mt-2 text-xs text-zinc-600">
              <summary className="cursor-pointer">{result.skipped.length} row{result.skipped.length === 1 ? "" : "s"} skipped</summary>
              <ul className="mt-1 list-disc pl-5">
                {result.skipped.slice(0, 30).map((s, i) => (
                  <li key={i}>
                    Row {s.row}: {s.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
      {message && <p className="mt-3 text-oxford">{message}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" className={secondary} onClick={onDone}>
          Close
        </button>
        <button type="button" disabled={busy || !result || result.invoices.length + result.payments.length === 0} className={primary} onClick={run}>
          {busy ? "Importing…" : "Import"}
        </button>
      </div>
    </div>
  );
}

// ─── Upload many PDFs, matched to invoices by number ───────────────────────
function PdfBatch({ slug, invoices, onDone }: { slug: string; invoices: AdminInvoice[]; onDone: () => void }) {
  const router = useRouter();
  const [files, setFiles] = useState<{ file: File; number: string | null; state: "ready" | "done" | "error"; note?: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const byNumber = new Map(invoices.map((i) => [i.number, i]));
  const numbers = invoices.map((i) => i.number);

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = [...(e.target.files ?? [])].filter((f) => /\.pdf$/i.test(f.name));
    setFiles(picked.map((file) => ({ file, number: matchPdfToInvoice(file.name, numbers), state: "ready" as const })));
  }

  async function run() {
    setBusy(true);
    const next = [...files];
    for (let k = 0; k < next.length; k++) {
      const f = next[k];
      const inv = f.number ? byNumber.get(f.number) : undefined;
      if (!inv || f.state === "done") continue;
      try {
        await uploadPdf(slug, inv.id, f.file);
        next[k] = { ...f, state: "done" };
      } catch (err) {
        next[k] = { ...f, state: "error", note: (err as Error).message };
      }
      setFiles([...next]);
    }
    setBusy(false);
    router.refresh();
  }

  const matched = files.filter((f) => f.number).length;
  return (
    <div className="mt-4 text-sm">
      <p className="text-zinc-600">
        Choose invoice PDFs. Each is matched to an invoice by the number in its file name (for example “Invoice_1043.pdf” goes with invoice 1043).
        A PDF replaces the one an invoice already has.
      </p>
      <input type="file" accept="application/pdf,.pdf" multiple onChange={onPick} className="mt-3 block w-full text-sm" aria-label="Invoice PDFs" />
      {files.length > 0 && (
        <ul className="mt-3 divide-y divide-ash/40 rounded-xl border border-ash/60">
          {files.map((f, i) => (
            <li key={i} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
              <span className="min-w-0 truncate">{f.file.name}</span>
              <span className={`shrink-0 ${f.state === "error" || !f.number ? "text-rust" : "text-zinc-600"}`}>
                {!f.number ? "No matching invoice" : f.state === "done" ? `Attached to ${f.number}` : f.state === "error" ? f.note : `Invoice ${f.number}${byNumber.get(f.number)?.has_pdf ? " (replaces PDF)" : ""}`}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" className={secondary} onClick={onDone}>
          Close
        </button>
        <button type="button" disabled={busy || matched === 0} className={primary} onClick={run}>
          {busy ? "Uploading…" : `Attach ${matched} PDF${matched === 1 ? "" : "s"}`}
        </button>
      </div>
    </div>
  );
}

// ─── Toolbar and row actions ───────────────────────────────────────────────
export function BillingToolbar({ slug, invoices }: { slug: string; invoices: AdminInvoice[] }) {
  const [open, setOpen] = useState<null | "invoice" | "payment" | "import" | "pdfs">(null);
  const close = () => setOpen(null);
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className={primary} onClick={() => setOpen("invoice")}>
        <FilePlus2 className="h-4 w-4" strokeWidth={1.75} /> Add invoice
      </button>
      <button type="button" className={secondary} onClick={() => setOpen("payment")}>
        <Plus className="h-4 w-4" strokeWidth={1.75} /> Add payment
      </button>
      <button type="button" className={secondary} onClick={() => setOpen("import")}>
        <Table className="h-4 w-4" strokeWidth={1.75} /> Import spreadsheet
      </button>
      <button type="button" className={secondary} onClick={() => setOpen("pdfs")} disabled={invoices.length === 0}>
        <FileUp className="h-4 w-4" strokeWidth={1.75} /> Upload PDFs
      </button>
      {open === "invoice" && (
        <Modal title="Add an invoice" onClose={close}>
          <InvoiceForm slug={slug} onDone={close} />
        </Modal>
      )}
      {open === "payment" && (
        <Modal title="Add a payment" onClose={close}>
          <PaymentForm slug={slug} numbers={invoices.map((i) => i.number)} onDone={close} />
        </Modal>
      )}
      {open === "import" && (
        <Modal title="Import a spreadsheet" onClose={close} wide>
          <ImportForm slug={slug} onDone={close} />
        </Modal>
      )}
      {open === "pdfs" && (
        <Modal title="Upload invoice PDFs" onClose={close}>
          <PdfBatch slug={slug} invoices={invoices} onDone={close} />
        </Modal>
      )}
    </div>
  );
}

export function InvoiceActions({ slug, invoice }: { slug: string; invoice: AdminInvoice }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function remove() {
    if (!window.confirm(`Delete invoice ${invoice.number}${invoice.has_pdf ? " and its PDF" : ""} from the archive?`)) return;
    setBusy(true);
    try {
      await call(`/api/${slug}/billing/invoices/${invoice.id}`, "DELETE");
      router.refresh();
    } catch (err) {
      window.alert((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function attach(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      await uploadPdf(slug, invoice.id, file);
      router.refresh();
    } catch (err) {
      window.alert((err as Error).message);
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  }

  return (
    <span className="inline-flex items-center gap-0.5">
      <button type="button" className={iconBtn} disabled={busy} onClick={() => fileRef.current?.click()} aria-label={`${invoice.has_pdf ? "Replace" : "Attach"} the PDF for invoice ${invoice.number}`} title={invoice.has_pdf ? "Replace PDF" : "Attach PDF"}>
        <Paperclip className="h-4 w-4" />
      </button>
      <input ref={fileRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={attach} />
      <button type="button" className={iconBtn} disabled={busy} onClick={() => setEditing(true)} aria-label={`Edit invoice ${invoice.number}`} title="Edit">
        <Pencil className="h-4 w-4" />
      </button>
      <button type="button" className={iconBtn} disabled={busy} onClick={remove} aria-label={`Delete invoice ${invoice.number}`} title="Delete">
        <Trash2 className="h-4 w-4" />
      </button>
      {editing && (
        <Modal title={`Edit invoice ${invoice.number}`} onClose={() => setEditing(false)}>
          <InvoiceForm slug={slug} invoice={invoice} onDone={() => setEditing(false)} />
        </Modal>
      )}
    </span>
  );
}

export function PaymentActions({ slug, id, label }: { slug: string; id: string; label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function remove() {
    if (!window.confirm(`Delete the payment ${label}?`)) return;
    setBusy(true);
    try {
      await call(`/api/${slug}/billing/payments/${id}`, "DELETE");
      router.refresh();
    } catch (err) {
      window.alert((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <button type="button" className={iconBtn} disabled={busy} onClick={remove} aria-label={`Delete the payment ${label}`} title="Delete">
      <Trash2 className="h-4 w-4" />
    </button>
  );
}
