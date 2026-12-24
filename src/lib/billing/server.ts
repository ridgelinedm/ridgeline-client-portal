import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";

// Billing archive storage and validation. PDFs live in the private `billing`
// bucket (no storage policies) at <workspace_id>/<invoice_id>/<uuid>.pdf; the
// server signs short-lived URLs after resolveFilesAccess() (src/lib/files.ts).

export const BILLING_BUCKET = "billing";
export const MAX_BILLING_PDF_BYTES = 25 * 1024 * 1024;

export function newPdfPath(workspaceId: string, invoiceId: string) {
  return `${workspaceId}/${invoiceId}/${randomUUID()}.pdf`;
}

export async function storedBillingFileIsPdf(path: string): Promise<boolean> {
  const { data } = await createAdminClient().storage.from(BILLING_BUCKET).download(path);
  if (!data) return false;
  const head = new Uint8Array(await data.slice(0, 5).arrayBuffer());
  return String.fromCharCode(...head) === "%PDF-";
}

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Dates must be yyyy-mm-dd");
const cents = z.number().int().min(0).max(1_000_000_000_00);

export const InvoiceSchema = z
  .object({
    number: z.string().trim().min(1, "Add an invoice number").max(60),
    issued_on: date,
    due_on: date.nullable(),
    amount_cents: cents,
    balance_cents: cents,
    status: z.enum(["open", "paid", "void"]),
    paid_on: date.nullable(),
    memo: z.string().trim().max(500).nullable(),
  })
  .refine((v) => v.balance_cents <= v.amount_cents, "The open balance can't be more than the amount")
  .transform((v) => ({
    ...v,
    balance_cents: v.status === "open" ? v.balance_cents : 0,
    paid_on: v.status === "paid" ? v.paid_on : null,
    memo: v.memo || null,
  }));

export const PaymentSchema = z.object({
  paid_on: date,
  amount_cents: cents.refine((n) => n > 0, "Payments must be more than $0"),
  method: z.string().trim().max(60).nullable(),
  reference: z.string().trim().max(120).default(""),
  invoice_number: z.string().trim().max(60).nullable(),
});

// Today's date (UTC) as yyyy-MM-dd, for overdue checks.
export const todayIso = () => new Date().toISOString().slice(0, 10);
