import { test } from "node:test";
import assert from "node:assert/strict";
import { TEMPLATE_CSV, importSpreadsheet, invoiceState, matchPdfToInvoice, parseCsv, parseDate, parseMoney } from "./parse";

test("parseMoney", () => {
  assert.equal(parseMoney("$1,234.56"), 123456);
  assert.equal(parseMoney("1500"), 150000);
  assert.equal(parseMoney("(100.00)"), -10000);
  assert.equal(parseMoney("-12.5"), -1250);
  assert.equal(parseMoney(""), null);
  assert.equal(parseMoney("abc"), null);
});

test("parseDate", () => {
  assert.equal(parseDate("12/03/2026"), "2026-12-03");
  assert.equal(parseDate("1/5/26"), "2026-01-05");
  assert.equal(parseDate("2026-12-03"), "2026-12-03");
  assert.equal(parseDate("02/30/2026"), null);
  assert.equal(parseDate("Total"), null);
});

test("invoiceState", () => {
  const base = { status: "open" as const, amount_cents: 1000, balance_cents: 1000, due_on: "2026-12-01" };
  assert.equal(invoiceState(base, "2026-12-24"), "overdue");
  assert.equal(invoiceState(base, "2026-11-30"), "open");
  assert.equal(invoiceState({ ...base, balance_cents: 400 }, "2026-11-30"), "partial");
  assert.equal(invoiceState({ ...base, balance_cents: 0 }, "2026-12-24"), "paid");
  assert.equal(invoiceState({ ...base, status: "void" }, "2026-12-24"), "void");
});

test("parseCsv handles quotes, commas, and CRLF", () => {
  assert.deepEqual(parseCsv('a,"b, c","d ""q"""\r\n1,2,3\r\n'), [["a", "b, c", 'd "q"'], ["1", "2", "3"]]);
});

test("template imports one invoice and one payment", () => {
  const r = importSpreadsheet(TEMPLATE_CSV);
  assert.equal(r.invoices.length, 1);
  assert.deepEqual(r.invoices[0], {
    number: "1001", issued_on: "2026-01-05", due_on: "2026-02-04", amount_cents: 150000,
    balance_cents: 0, status: "paid", paid_on: "2026-01-20", memo: "January SEO retainer",
  });
  assert.deepEqual(r.payments, [{ paid_on: "2026-01-20", amount_cents: 150000, method: "ACH", reference: "TX-4821", invoice_number: "1001" }]);
  assert.deepEqual(r.skipped, []);
});

test("QuickBooks-style transaction list with title rows and totals", () => {
  const csv = [
    "Ridgeline Digital Marketing",
    "Transaction List by Customer",
    "",
    ",Date,Transaction type,Num,Memo/Description,Amount,Open balance",
    "KFit Performance,,,,,,",
    ",11/01/2026,Invoice,1042,\"November retainer, SEO\",\"2,000.00\",0.00",
    ",11/15/2026,Payment,5521,,\"-2,000.00\",",
    ",12/01/2026,Invoice,1043,December retainer,\"2,000.00\",\"2,000.00\"",
    ",12/02/2026,Estimate,9,,500.00,",
    "Total for KFit Performance,,,,,\"2,000.00\",",
  ].join("\n");
  const r = importSpreadsheet(csv);
  assert.deepEqual(r.invoices.map((i) => [i.number, i.status, i.balance_cents, i.memo]), [
    ["1042", "paid", 0, "November retainer, SEO"],
    ["1043", "open", 200000, "December retainer"],
  ]);
  assert.deepEqual(r.payments.map((p) => [p.paid_on, p.amount_cents, p.reference]), [["2026-11-15", 200000, "5521"]]);
  assert.deepEqual(r.skipped.map((s) => s.reason), ["Not an invoice or payment (Estimate)"]);
});

test("invoice list without a type column; status column; repeated number", () => {
  const csv = "Invoice no,Invoice date,Due date,Total,Status\nA-7,2026-10-01,2026-10-31,99.00,Paid\nA-8,2026-11-01,,50,Voided\nA-8,2026-11-01,,60,Open\n";
  const r = importSpreadsheet(csv);
  assert.deepEqual(r.invoices.map((i) => [i.number, i.status, i.amount_cents, i.balance_cents]), [
    ["A-7", "paid", 9900, 0],
    ["A-8", "open", 6000, 6000],
  ]);
});

test("no header", () => {
  assert.equal(importSpreadsheet("foo,bar\n1,2\n").skipped[0].reason, "No header row with a Date column was found");
});

test("matchPdfToInvoice", () => {
  const nums = ["1042", "1043", "104", "A-7"];
  assert.equal(matchPdfToInvoice("Invoice_1043_from_Ridgeline_Digital_Marketing.pdf", nums), "1043");
  assert.equal(matchPdfToInvoice("INV-1042.pdf", nums), "1042");
  assert.equal(matchPdfToInvoice("a-7.PDF", nums), "A-7");
  assert.equal(matchPdfToInvoice("Invoice 10430.pdf", nums), null);
  assert.equal(matchPdfToInvoice("statement.pdf", nums), null);
});
