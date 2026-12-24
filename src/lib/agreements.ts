import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

// Proposals, agreements, and SOWs (Phase 3b). PDFs live in the private
// `agreements` bucket, which has no storage policies: only the server reads
// or signs them, after resolveFilesAccess() (src/lib/files.ts) has checked
// the caller can see the workspace.

export const AGREEMENTS_BUCKET = "agreements";
export const MAX_AGREEMENT_BYTES = 25 * 1024 * 1024;

export type AgreementKind = "proposal" | "agreement" | "sow";
export type AgreementStatus = "draft" | "sent" | "viewed" | "accepted" | "declined";

export const KIND_LABEL: Record<AgreementKind, string> = {
  proposal: "Proposal",
  agreement: "Agreement",
  sow: "Statement of work",
};

export const STATUS_LABEL: Record<AgreementStatus, string> = {
  draft: "Draft",
  sent: "Waiting for review",
  viewed: "Viewed",
  accepted: "Accepted",
  declined: "Declined",
};

// Tailwind classes per status (brand palette: fern = done, rust = needs action).
export const STATUS_STYLE: Record<AgreementStatus, string> = {
  draft: "bg-ash-100 text-zinc-600",
  sent: "bg-rust-50 text-rust",
  viewed: "bg-rust-50 text-rust",
  accepted: "bg-fern-50 text-fern",
  declined: "bg-zinc-100 text-zinc-600",
};

export function agreementPath(workspaceId: string, id: string) {
  return `${workspaceId}/${id}.pdf`;
}

export function sha256Hex(bytes: ArrayBuffer | Uint8Array): string {
  return createHash("sha256").update(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).digest("hex");
}

// Downloads the stored PDF and hashes it.
export async function hashStoredPdf(path: string): Promise<{ sha256: string; size: number } | null> {
  const { data, error } = await createAdminClient().storage.from(AGREEMENTS_BUCKET).download(path);
  if (error || !data) return null;
  const buf = await data.arrayBuffer();
  return { sha256: sha256Hex(buf), size: buf.byteLength };
}

// True if the first bytes are a PDF header.
export async function storedFileIsPdf(path: string): Promise<boolean> {
  const { data } = await createAdminClient().storage.from(AGREEMENTS_BUCKET).download(path);
  if (!data) return false;
  const head = new Uint8Array(await data.slice(0, 5).arrayBuffer());
  return String.fromCharCode(...head) === "%PDF-";
}

// ─── Email (Resend) ────────────────────────────────────────────────────────
// Off until RESEND_API_KEY and HUB_EMAIL_FROM are set. HUB_NOTIFY_EMAIL is
// where agency copies go (comma-separated); if unset, agency admins' emails.

export function emailConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.HUB_EMAIL_FROM);
}

export async function sendEmail(to: string[], subject: string, html: string, text: string): Promise<boolean> {
  return (await sendEmailResult(to, subject, html, text)).ok;
}

// Same as sendEmail, with Resend's error message (used by the admin test email).
export async function sendEmailResult(
  to: string[],
  subject: string,
  html: string,
  text: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!emailConfigured()) return { ok: false, error: "Email isn't set up: RESEND_API_KEY and HUB_EMAIL_FROM are needed" };
  if (to.length === 0) return { ok: false, error: "No one to send to" };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: process.env.HUB_EMAIL_FROM,
        to,
        subject,
        html,
        text,
        ...(process.env.HUB_REPLY_TO ? { reply_to: process.env.HUB_REPLY_TO } : {}),
      }),
    });
    if (res.ok) return { ok: true };
    const body = await res.text().catch(() => "");
    console.error("[email] resend failed", res.status, body);
    let message = `Resend returned HTTP ${res.status}`;
    try {
      const j = JSON.parse(body) as { message?: string };
      if (j.message) message = j.message;
    } catch {}
    return { ok: false, error: message };
  } catch (e) {
    console.error("[email] resend error", e);
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function agencyNotifyEmails(): Promise<string[]> {
  const fromEnv = (process.env.HUB_NOTIFY_EMAIL ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (fromEnv.length) return fromEnv;
  const admin = createAdminClient();
  const { data: rows } = await admin.from("agency_admins").select("user_id");
  const emails: string[] = [];
  for (const r of rows ?? []) {
    const { data } = await admin.auth.admin.getUserById(r.user_id);
    if (data.user?.email) emails.push(data.user.email);
  }
  return emails;
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

// Absolute link back into the Hub, built from the incoming request's origin.
export function hubUrl(request: Request, path: string) {
  return `${new URL(request.url).origin}${path}`;
}

// Emails of a workspace's client members (role "client").
export async function workspaceClientEmails(workspaceId: string): Promise<string[]> {
  const admin = createAdminClient();
  const { data: rows } = await admin
    .from("workspace_members")
    .select("user_id")
    .eq("workspace_id", workspaceId)
    .eq("role", "client");
  const emails: string[] = [];
  for (const r of rows ?? []) {
    const { data } = await admin.auth.admin.getUserById(r.user_id);
    if (data.user?.email) emails.push(data.user.email);
  }
  return emails;
}

// Plain branded email body (inline styles; most mail clients ignore <style>).
export function emailLayout(heading: string, paragraphs: string[], cta?: { label: string; href: string }, footer?: string) {
  const body = paragraphs.map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.5;color:#01172F">${p}</p>`).join("");
  const button = cta
    ? `<p style="margin:22px 0"><a href="${cta.href}" style="background:#AF4319;color:#fff;text-decoration:none;font-weight:600;padding:11px 18px;border-radius:8px;display:inline-block">${escapeHtml(cta.label)}</a></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#f7f8f6;font-family:Helvetica,Arial,sans-serif"><div style="max-width:560px;margin:0 auto;padding:32px 20px"><div style="background:#01172F;color:#fff;padding:18px 22px;border-radius:12px 12px 0 0;font-weight:600;letter-spacing:.02em">Ridgeline Client Hub</div><div style="background:#fff;padding:24px 22px;border:1px solid #BAC1B8;border-top:0;border-radius:0 0 12px 12px"><h1 style="margin:0 0 16px;font-size:20px;color:#01172F">${escapeHtml(heading)}</h1>${body}${button}</div>${footer ? `<p style="margin:14px 4px 0;font-size:12px;line-height:1.5;color:#5b6573">${footer}</p>` : ""}</div></body></html>`;
}
