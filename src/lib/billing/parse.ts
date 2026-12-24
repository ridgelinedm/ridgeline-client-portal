// Pure helpers for the billing archive (no I/O; tested in parse.test.ts):
// money and date parsing, invoice state, spreadsheet import, and matching
// uploaded PDF names to invoice numbers.

export type InvoiceStatus = "open" | "paid" | "void";
export type InvoiceState = "paid" | "open" | "partial" | "overdue" | "void";

export type InvoiceInput = {
  number: string;
  issued_on: string; // yyyy-MM-dd
  due_on: string | null;
  amount_cents: number;
  balance_cents: number;
  status: InvoiceStatus;
  paid_on: string | null;
  memo: string | null;
};

export type PaymentInput = {
  paid_on: string;
  amount_cents: number;
  method: string | null;
  reference: string;
  invoice_number: string | null;
};

// "$1,234.56", "1234.5", "(100.00)", "-100" → cents. Null when not a number.
export function parseMoney(raw: string | undefined | null): number | null {
  if (raw === undefined || raw === null) return null;
  let s = String(raw).trim();
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/[$,\s]|USD/gi, "");
  if (s.startsWith("-")) {
    negative = !negative;
    s = s.slice(1);
  }
  if (!/^\d+(\.\d{1,2})?$|^\.\d{1,2}$/.test(s)) return null;
  const cents = Math.round(parseFloat(s) * 100);
  return negative ? -cents : cents;
}

// "12/03/2026", "12/3/26", "2026-12-03" → "2026-12-03". Null when not a date.
export function parseDate(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  let y: number, m: number, d: number;
  let match = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (match) {
    [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else if ((match = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/))) {
    [m, d, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (y < 100) y += 2000;
  } else {
    return null;
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function formatMoney(cents: number) {
  return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
}

// What a client sees: paid, void, overdue (open past its due date), partial
// (open with something paid), or open.
export function invoiceState(
  inv: { status: InvoiceStatus; amount_cents: number; balance_cents: number; due_on: string | null },
  today: string,
): InvoiceState {
  if (inv.status === "void") return "void";
  if (inv.status === "paid" || inv.balance_cents === 0) return "paid";
  if (inv.due_on && inv.due_on < today) return "overdue";
  if (inv.balance_cents < inv.amount_cents) return "partial";
  return "open";
}

// ─── CSV ───────────────────────────────────────────────────────────────────

// RFC 4180-ish: quoted fields, doubled quotes, commas and newlines in quotes.
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");

// Column names accepted for each field, normalized (QuickBooks report
// exports and the hub's own template).
const ALIASES: Record<string, string[]> = {
  type: ["type", "transactiontype", "txntype"],
  number: ["number", "num", "no", "invoicenumber", "invoiceno", "invoice", "refno", "ref"],
  date: ["date", "invoicedate", "txndate", "transactiondate", "paymentdate", "issued", "issuedon"],
  due: ["duedate", "due", "dueon"],
  amount: ["amount", "total", "totalamount", "invoiceamount", "amountusd"],
  balance: ["openbalance", "balance", "balancedue", "amountdue", "open"],
  status: ["status", "invoicestatus"],
  paid: ["paidon", "paiddate", "datepaid"],
  memo: ["memo", "memodescription", "description", "message"],
  method: ["method", "paymentmethod"],
  reference: ["reference", "referenceno", "checkno", "checknumber", "transactionid"],
  applied: ["appliedto", "forinvoice", "invoicepaid", "appliedtoinvoice"],
};

export type ImportResult = {
  invoices: InvoiceInput[];
  payments: PaymentInput[];
  skipped: { row: number; reason: string }[];
  columns: string[]; // which fields were recognized
};

// Reads a spreadsheet of invoices and/or payments. With a type column
// (QuickBooks "Transaction List" style), Invoice rows become invoices and
// Payment rows payments; other types are skipped. Without one, every row is
// an invoice. The header row is the first row that names a date column.
export function importSpreadsheet(text: string): ImportResult {
  const rows = parseCsv(text);
  const out: ImportResult = { invoices: [], payments: [], skipped: [], columns: [] };
  const headerIdx = rows.findIndex((r) => r.some((h) => ALIASES.date.includes(norm(h))));
  if (headerIdx < 0) {
    out.skipped.push({ row: 1, reason: "No header row with a Date column was found" });
    return out;
  }
  const header = rows[headerIdx].map(norm);
  const col: Record<string, number> = {};
  for (const [field, names] of Object.entries(ALIASES)) {
    const i = header.findIndex((h) => names.includes(h));
    if (i >= 0) col[field] = i;
  }
  out.columns = Object.keys(col);
  const get = (r: string[], f: string) => (col[f] === undefined ? "" : (r[col[f]] ?? "").trim());

  rows.slice(headerIdx + 1).forEach((r, k) => {
    const line = headerIdx + k + 2;
    const type = norm(get(r, "type"));
    const date = parseDate(get(r, "date"));
    const amountRaw = parseMoney(get(r, "amount"));
    // Report totals and section labels have no date: skip them quietly.
    if (!date) {
      if (get(r, "number")) out.skipped.push({ row: line, reason: "No valid date" });
      return;
    }
    if (amountRaw === null) {
      out.skipped.push({ row: line, reason: "No valid amount" });
      return;
    }
    const isPayment = type.includes("payment");
    const isInvoice = col.type === undefined || type === "invoice";
    if (isPayment) {
      const cents = Math.abs(amountRaw);
      if (cents === 0) {
        out.skipped.push({ row: line, reason: "Payment of $0" });
        return;
      }
      out.payments.push({
        paid_on: date,
        amount_cents: cents,
        method: get(r, "method") || null,
        reference: get(r, "reference") || (col.type !== undefined ? get(r, "number") : ""),
        invoice_number: get(r, "applied") || null,
      });
      return;
    }
    if (!isInvoice) {
      out.skipped.push({ row: line, reason: `Not an invoice or payment (${get(r, "type")})` });
      return;
    }
    const number = get(r, "number");
    if (!number) {
      out.skipped.push({ row: line, reason: "No invoice number" });
      return;
    }
    const amount = Math.abs(amountRaw);
    const statusText = norm(get(r, "status"));
    const balanceParsed = parseMoney(get(r, "balance"));
    let status: InvoiceStatus;
    let balance: number;
    if (statusText.startsWith("void")) {
      status = "void";
      balance = 0;
    } else if (balanceParsed !== null) {
      balance = Math.min(Math.abs(balanceParsed), amount);
      status = balance === 0 ? "paid" : "open";
    } else if (statusText === "paid" || statusText === "closed") {
      status = "paid";
      balance = 0;
    } else {
      status = "open";
      balance = amount;
    }
    out.invoices.push({
      number,
      issued_on: date,
      due_on: parseDate(get(r, "due")),
      amount_cents: amount,
      balance_cents: balance,
      status,
      paid_on: status === "paid" ? parseDate(get(r, "paid")) : null,
      memo: get(r, "memo") || null,
    });
  });
  // Last row wins when a number repeats.
  const byNumber = new Map(out.invoices.map((i) => [i.number, i]));
  out.invoices = [...byNumber.values()];
  return out;
}

// Finds the invoice number a PDF's file name refers to, e.g.
// "Invoice_1043_from_Ridgeline.pdf" or "INV-1043.pdf" → "1043" when 1043 is a
// known number. Matches whole tokens only, preferring the longest.
export function matchPdfToInvoice(fileName: string, numbers: string[]): string | null {
  const base = fileName.replace(/\.pdf$/i, "").toLowerCase();
  const tokens = new Set(base.split(/[^a-z0-9-]+/).flatMap((t) => [t, ...t.split("-")]).filter(Boolean));
  const hits = numbers.filter((n) => tokens.has(n.toLowerCase()));
  if (hits.length === 0) return null;
  return hits.sort((a, b) => b.length - a.length)[0];
}

export const TEMPLATE_CSV =
  "Type,Number,Date,Due date,Amount,Open balance,Paid on,Memo,Method,Reference,Applied to\n" +
  "Invoice,1001,01/05/2026,02/04/2026,1500.00,0.00,01/20/2026,January SEO retainer,,,\n" +
  "Payment,,01/20/2026,,1500.00,,,,ACH,TX-4821,1001\n";
