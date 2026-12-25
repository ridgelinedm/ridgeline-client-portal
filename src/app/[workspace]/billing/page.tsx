import { MetricTip } from "@/components/MetricTip";
import { notFound } from "next/navigation";
import { format, parseISO, subYears } from "date-fns";
import { Download, FileText, Receipt } from "lucide-react";
import { agencyScopedClient } from "@/lib/auth/admin";
import { resolveFilesAccess } from "@/lib/files";
import { formatMoney, invoiceState, type InvoiceState, type InvoiceStatus } from "@/lib/billing/parse";
import { todayIso } from "@/lib/billing/server";
import { BillingToolbar, InvoiceActions, PaymentActions, type AdminInvoice } from "./BillingAdmin";

export const dynamic = "force-dynamic";
export const metadata = { title: "Billing" };

type InvoiceRow = Omit<AdminInvoice, "has_pdf"> & { pdf_path: string | null };
type PaymentRow = { id: string; paid_on: string; amount_cents: number; method: string | null; reference: string; invoice_number: string | null };

const STATE_LABEL: Record<InvoiceState, string> = { paid: "Paid", open: "Open", partial: "Partly paid", overdue: "Overdue", void: "Void" };
const STATE_STYLE: Record<InvoiceState, string> = {
  paid: "bg-fern-50 text-fern",
  open: "bg-ash-100 text-oxford",
  partial: "bg-ash-100 text-oxford",
  overdue: "bg-rust-50 text-rust",
  void: "bg-zinc-100 text-zinc-600",
};

const day = (d: string | null) => (d ? format(parseISO(d), "MMM d, yyyy") : "");

export default async function BillingPage(props: { params: Promise<{ workspace: string }> }) {
  const { workspace: slug } = await props.params;
  const access = await resolveFilesAccess(slug);
  if (!access) notFound();
  // Clients read through RLS (their workspace only); agency admins read all.
  const db = await agencyScopedClient();
  const [{ data: inv }, { data: pay }] = await Promise.all([
    db
      .from("billing_invoices")
      .select("id, number, issued_on, due_on, amount_cents, balance_cents, status, paid_on, memo, pdf_path")
      .eq("workspace_id", access.workspace.id)
      .order("issued_on", { ascending: false })
      .order("number", { ascending: false }),
    db
      .from("billing_payments")
      .select("id, paid_on, amount_cents, method, reference, invoice_number")
      .eq("workspace_id", access.workspace.id)
      .order("paid_on", { ascending: false }),
  ]);
  const invoices = ((inv ?? []) as InvoiceRow[]).map((r) => ({
    ...r,
    amount_cents: Number(r.amount_cents),
    balance_cents: Number(r.balance_cents),
    status: r.status as InvoiceStatus,
  }));
  const payments = ((pay ?? []) as PaymentRow[]).map((p) => ({ ...p, amount_cents: Number(p.amount_cents) }));

  const today = todayIso();
  const yearAgo = format(subYears(parseISO(today), 1), "yyyy-MM-dd");
  const states = new Map(invoices.map((i) => [i.id, invoiceState(i, today)]));
  const openTotal = invoices.filter((i) => i.status === "open").reduce((s, i) => s + i.balance_cents, 0);
  const overdue = invoices.filter((i) => states.get(i.id) === "overdue");
  const overdueTotal = overdue.reduce((s, i) => s + i.balance_cents, 0);
  const paidYear = payments.length
    ? payments.filter((p) => p.paid_on > yearAgo).reduce((s, p) => s + p.amount_cents, 0)
    : invoices.filter((i) => i.status === "paid" && (i.paid_on ?? i.issued_on) > yearAgo).reduce((s, i) => s + i.amount_cents, 0);
  const adminInvoices: AdminInvoice[] = invoices.map(({ pdf_path, ...r }) => ({ ...r, has_pdf: Boolean(pdf_path) }));

  const card = "rounded-2xl border border-ash/60 bg-white p-5";
  const tableCard = "relative mt-6 overflow-x-auto rounded-2xl border border-ash/60 bg-white";
  const th = "px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-zinc-500";
  const td = "px-3 py-2.5 align-middle";
  const empty = invoices.length === 0 && payments.length === 0;

  return (
    <main className="mx-auto w-full min-w-0 max-w-6xl px-6 py-10">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Billing</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {access.isAdmin
              ? `Invoices and payments for ${access.workspace.name}. ${access.workspace.name} sees everything on this page except the editing controls.`
              : "Your invoices and payments, with a copy of each invoice."}
          </p>
        </div>
        {access.isAdmin && <BillingToolbar slug={slug} invoices={adminInvoices} />}
      </header>

      {empty ? (
        <div className={`${card} mt-8 flex flex-col items-center py-12 text-center`}>
          <Receipt className="h-8 w-8 text-zinc-500" strokeWidth={1.5} aria-hidden />
          <p className="mt-3 text-sm text-zinc-600">
            {access.isAdmin
              ? "No invoices yet. Add one, or import a spreadsheet exported from QuickBooks."
              : "Your invoices and payments will appear here."}
          </p>
        </div>
      ) : (
        <>
          <section className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label="Summary">
            <div className={card}>
              <p className="text-xs font-medium uppercase tracking-wide text-zinc-500"><MetricTip term="openBalance">Open balance</MetricTip></p>
              <p className="mt-1 text-2xl font-semibold text-oxford">{formatMoney(openTotal)}</p>
            </div>
            <div className={card}>
              <p className="text-xs font-medium uppercase tracking-wide text-zinc-500"><MetricTip term="overdue">Overdue</MetricTip></p>
              <p className={`mt-1 text-2xl font-semibold ${overdue.length ? "text-rust" : "text-oxford"}`}>{formatMoney(overdueTotal)}</p>
              <p className="text-xs text-zinc-500">
                {overdue.length} invoice{overdue.length === 1 ? "" : "s"}
              </p>
            </div>
            <div className={card}>
              <p className="text-xs font-medium uppercase tracking-wide text-zinc-500"><MetricTip term="paidYear">Paid in the last 12 months</MetricTip></p>
              <p className="mt-1 text-2xl font-semibold text-oxford">{formatMoney(paidYear)}</p>
            </div>
          </section>

          <section className={tableCard}>
            <h2 className="px-5 pt-5 text-base font-semibold text-oxford">Invoices</h2>
            {invoices.length === 0 ? (
              <p className="px-5 py-6 text-sm text-zinc-500">No invoices yet.</p>
            ) : (
              <table className="mt-3 w-full min-w-[720px] text-sm">
                <thead className="border-b border-ash/60">
                  <tr>
                    <th className={th}>Invoice</th>
                    <th className={th}>Date</th>
                    <th className={th}>Due</th>
                    <th className={`${th} text-right`}><MetricTip term="amount">Amount</MetricTip></th>
                    <th className={`${th} text-right`}><MetricTip term="balance">Balance</MetricTip></th>
                    <th className={th}>Status</th>
                    <th className={th}>
                      <span className="sr-only">PDF</span>
                    </th>
                    {access.isAdmin && (
                      <th className={th}>
                        <span className="sr-only">Actions</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-ash/40">
                  {adminInvoices.map((i) => {
                    const st = states.get(i.id)!;
                    return (
                      <tr key={i.id}>
                        <td className={td}>
                          <span className="font-medium text-oxford">{i.number}</span>
                          {i.memo && <span className="block max-w-[16rem] truncate text-xs text-zinc-500">{i.memo}</span>}
                        </td>
                        <td className={`${td} whitespace-nowrap`}>{day(i.issued_on)}</td>
                        <td className={`${td} whitespace-nowrap`}>{day(i.due_on)}</td>
                        <td className={`${td} text-right tabular-nums`}>{formatMoney(i.amount_cents)}</td>
                        <td className={`${td} text-right tabular-nums`}>{i.status === "open" ? formatMoney(i.balance_cents) : "—"}</td>
                        <td className={td}>
                          <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${STATE_STYLE[st]}`}>{STATE_LABEL[st]}</span>
                          {st === "paid" && i.paid_on && <span className="ml-1.5 whitespace-nowrap text-xs text-zinc-500">{day(i.paid_on)}</span>}
                        </td>
                        <td className={`${td} whitespace-nowrap`}>
                          {i.has_pdf && (
                            <span className="inline-flex items-center gap-1">
                              <a href={`/api/${slug}/billing/invoices/${i.id}/pdf`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-rust hover:bg-rust-50" aria-label={`Open the PDF of invoice ${i.number}`}>
                                <FileText className="h-4 w-4" strokeWidth={1.75} /> View
                              </a>
                              <a href={`/api/${slug}/billing/invoices/${i.id}/pdf?download=1`} className="rounded-md p-1 text-zinc-500 hover:bg-ash-100 hover:text-oxford" aria-label={`Download the PDF of invoice ${i.number}`} title="Download">
                                <Download className="h-4 w-4" strokeWidth={1.75} />
                              </a>
                            </span>
                          )}
                        </td>
                        {access.isAdmin && (
                          <td className={`${td} text-right`}>
                            <InvoiceActions slug={slug} invoice={i} />
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>

          <section className={tableCard}>
            <h2 className="px-5 pt-5 text-base font-semibold text-oxford">Payments</h2>
            {payments.length === 0 ? (
              <p className="px-5 py-6 text-sm text-zinc-500">No payments recorded yet.</p>
            ) : (
              <table className="mt-3 w-full min-w-[560px] text-sm">
                <thead className="border-b border-ash/60">
                  <tr>
                    <th className={th}>Date</th>
                    <th className={`${th} text-right`}>Amount</th>
                    <th className={th}>Method</th>
                    <th className={th}>Reference</th>
                    <th className={th}>For invoice</th>
                    {access.isAdmin && (
                      <th className={th}>
                        <span className="sr-only">Actions</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-ash/40">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className={`${td} whitespace-nowrap`}>{day(p.paid_on)}</td>
                      <td className={`${td} text-right tabular-nums`}>{formatMoney(p.amount_cents)}</td>
                      <td className={td}>{p.method ?? ""}</td>
                      <td className={td}>{p.reference}</td>
                      <td className={td}>{p.invoice_number ?? ""}</td>
                      {access.isAdmin && (
                        <td className={`${td} text-right`}>
                          <PaymentActions slug={slug} id={p.id} label={`of ${formatMoney(p.amount_cents)} on ${day(p.paid_on)}`} />
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          <p className="mt-4 text-xs text-zinc-500">Questions about an invoice? Reply to the invoice email, or get in touch with Ridgeline.</p>
        </>
      )}
    </main>
  );
}
