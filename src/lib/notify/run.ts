import type { SupabaseClient } from "@supabase/supabase-js";
import { format, parseISO } from "date-fns";
import { agencyNotifyEmails, emailLayout, escapeHtml, sendEmail, workspaceClientEmails } from "@/lib/agreements";
import { loadSiteSeries, monthly } from "@/lib/reporting/data";
import { digestLines, digestWindowStart, pctChange, reportMonthDue, type Activity, type DigestLine } from "./plan";

// Client email notices, run once a day by /api/cron/notify (after the 09:00
// refresh, so last month's data is in). Takes the service-role client as a
// parameter and never creates one.
//
//   monthly_report   to the client: last month's report is ready (days 1–15,
//                    once the month's search data is complete)
//   files_to_client  to the client: files and links I shared since the last digest
//   files_to_agency  to the agency: files the client uploaded since the last digest
//
// Client notices only go out when workspaces.notify_clients is on and the
// workspace has client users. A hub_notices row is written for every notice
// sent, keyed by (workspace, kind, period), so a re-run the same day is a no-op.
// With dryRun nothing is sent or written; the result says what would be.
// With previewTo (one workspace), each email is sent only to those addresses,
// marked as a preview, using the latest complete month and the last 30 days
// of files, and nothing is recorded.

export const HUB_URL = (process.env.HUB_PUBLIC_URL || "https://hub.ridgelinedigitalmarketing.com").replace(/\/$/, "");

export type NoticeResult = {
  workspace: string;
  kind: "monthly_report" | "files_to_client" | "files_to_agency";
  period: string;
  recipients: number;
  items: number;
  sent: boolean;
  note?: string;
};

type Ws = { id: string; slug: string; name: string; notify_clients: boolean };
type Mode = { dryRun: boolean; previewTo: string[] | null };
const subjectFor = (m: Mode, s: string) => (m.previewTo ? `[Preview] ${s}` : s);

function footerFor(ws: Ws) {
  const optOut = process.env.HUB_REPLY_TO
    ? "Reply to this email if you'd rather not get these."
    : "Let Ridgeline know if you'd rather not get these.";
  return `You're getting this because you have access to ${escapeHtml(ws.name)}'s Client Hub. ${optOut}`;
}

const fmtPct = (p: number | null) => (p === null ? "" : ` (${p >= 0 ? "up" : "down"} ${Math.abs(p).toFixed(0)}% from the month before)`);

async function record(
  admin: SupabaseClient,
  ws: Ws,
  kind: NoticeResult["kind"],
  period: string,
  recipients: number,
  items: number,
  windowEnd: string | null,
): Promise<boolean> {
  // Insert first: the unique key makes a concurrent or repeated run lose the
  // race here instead of sending twice.
  const { error } = await admin
    .from("hub_notices")
    .insert({ workspace_id: ws.id, kind, period, recipients, items, window_end: windowEnd });
  return !error;
}

async function unrecord(admin: SupabaseClient, ws: Ws, kind: NoticeResult["kind"], period: string) {
  await admin.from("hub_notices").delete().eq("workspace_id", ws.id).eq("kind", kind).eq("period", period);
}

async function monthlyReport(admin: SupabaseClient, ws: Ws, today: string, clients: string[], mode: Mode): Promise<NoticeResult | null> {
  const months = monthly(await loadSiteSeries(admin, ws.id));
  let due;
  if (mode.previewTo) {
    due = months.find((m) => !m.partial) ?? null;
  } else {
    const { data: sentRows } = await admin.from("hub_notices").select("period").eq("workspace_id", ws.id).eq("kind", "monthly_report");
    due = reportMonthDue(today, months, new Set((sentRows ?? []).map((r) => r.period as string)));
  }
  if (!due) return null;
  const to = mode.previewTo ?? clients;
  const base: NoticeResult = { workspace: ws.slug, kind: "monthly_report", period: due.month, recipients: to.length, items: 1, sent: false };
  if (!mode.previewTo) {
    if (!ws.notify_clients) return { ...base, note: "client emails are off for this client" };
    if (clients.length === 0) return { ...base, note: "no client users yet" };
    if (mode.dryRun) return { ...base, note: "dry run" };
  }

  const before = months.find((m) => m.month < due.month);
  const monthName = format(parseISO(`${due.month}-01`), "MMMM yyyy");
  const link = `${HUB_URL}/${ws.slug}/reports/${due.month}`;
  const lines = [
    `The ${escapeHtml(monthName)} search report for ${escapeHtml(ws.name)} is ready in your Client Hub.`,
    `People found you on Google ${due.impressions.toLocaleString("en-US")} times and clicked through ${due.clicks.toLocaleString("en-US")} times${fmtPct(pctChange(due.clicks, before?.clicks))}.`,
    "The report has the full picture, and you can print it or save it as a PDF.",
  ];
  const text = `${lines.join("\n\n")}\n\nOpen the report: ${link}\n\n${footerFor(ws)}`;

  if (!mode.previewTo && !(await record(admin, ws, "monthly_report", due.month, to.length, 1, null))) return null;
  const ok = await sendEmail(to, subjectFor(mode, `Your ${monthName} report is ready`), emailLayout(`Your ${monthName} report is ready`, lines, { label: "Open the report", href: link }, footerFor(ws)), text);
  if (!ok && !mode.previewTo) await unrecord(admin, ws, "monthly_report", due.month);
  return { ...base, sent: ok, note: ok ? undefined : "send failed, will retry tomorrow" };
}

function listHtml(lines: DigestLine[]) {
  const items = lines
    .map((l) => `<li style="margin:0 0 6px">${escapeHtml(l.name)}${l.isLink ? " (link)" : l.isNewVersion ? " (new version)" : ""}</li>`)
    .join("");
  return `<ul style="margin:0;padding-left:20px">${items}</ul>`;
}

function listText(lines: DigestLine[]) {
  return lines.map((l) => `- ${l.name}${l.isLink ? " (link)" : l.isNewVersion ? " (new version)" : ""}`).join("\n");
}

async function filesDigest(
  admin: SupabaseClient,
  ws: Ws,
  kind: "files_to_client" | "files_to_agency",
  now: Date,
  today: string,
  recipients: string[],
  mode: Mode,
): Promise<NoticeResult | null> {
  const { data: last } = await admin
    .from("hub_notices")
    .select("period, window_end")
    .eq("workspace_id", ws.id)
    .eq("kind", kind)
    .order("sent_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!mode.previewTo && last?.period === today) return null; // already sent today
  const start = mode.previewTo
    ? new Date(now.getTime() - 30 * 86400_000)
    : digestWindowStart(now, (last?.window_end as string | null) ?? null);

  const { data: acts } = await admin
    .from("file_activity")
    .select("item_id, item_name, action, is_agency, created_at")
    .eq("workspace_id", ws.id)
    .in("action", ["upload", "new_version", "link_add"])
    .gt("created_at", start.toISOString())
    .lte("created_at", now.toISOString());
  const rows = (acts ?? []) as Activity[];
  if (rows.length === 0) return null;
  const ids = [...new Set(rows.map((r) => r.item_id).filter((x): x is string => Boolean(x)))];
  const { data: still } = ids.length ? await admin.from("file_items").select("id").in("id", ids) : { data: [] };
  const lines = digestLines(rows, kind === "files_to_client", new Set((still ?? []).map((r) => r.id as string)));
  if (lines.length === 0) return null;

  const to = mode.previewTo ?? recipients;
  const base: NoticeResult = { workspace: ws.slug, kind, period: today, recipients: to.length, items: lines.length, sent: false };
  if (!mode.previewTo) {
    if (kind === "files_to_client" && !ws.notify_clients) return { ...base, note: "client emails are off for this client" };
    if (recipients.length === 0) return { ...base, note: kind === "files_to_client" ? "no client users yet" : "no agency address" };
    if (mode.dryRun) return { ...base, note: "dry run" };
  }

  const link = `${HUB_URL}/${ws.slug}/files`;
  const n = lines.length;
  let subject: string, heading: string, intro: string, footer: string | undefined;
  if (kind === "files_to_client") {
    subject = n === 1 ? `New in your Client Hub: ${lines[0].name}` : `${n} new files in your Client Hub`;
    heading = n === 1 ? "A new file is ready for you" : `${n} new files are ready for you`;
    intro = `Here's what was added to ${escapeHtml(ws.name)}'s Files page:`;
    footer = footerFor(ws);
  } else {
    subject = `${ws.name} uploaded ${n === 1 ? lines[0].name : `${n} files`}`;
    heading = `${ws.name} uploaded ${n === 1 ? "a file" : `${n} files`}`;
    intro = `New in their "Uploads from you" folder:`;
  }
  const html = emailLayout(heading, [intro, listHtml(lines)], { label: "Open Files", href: link }, footer);
  const text = `${intro}\n\n${listText(lines)}\n\nOpen Files: ${link}${footer ? `\n\n${footer}` : ""}`;

  if (!mode.previewTo && !(await record(admin, ws, kind, today, to.length, n, now.toISOString()))) return null;
  const ok = await sendEmail(to, subjectFor(mode, subject), html, text);
  if (!ok && !mode.previewTo) await unrecord(admin, ws, kind, today);
  return { ...base, sent: ok, note: ok ? undefined : "send failed, will retry tomorrow" };
}

export async function runNotices(
  admin: SupabaseClient,
  opts: { now?: Date; dryRun?: boolean; previewTo?: string[]; workspace?: string } = {},
): Promise<NoticeResult[]> {
  const now = opts.now ?? new Date();
  const today = now.toISOString().slice(0, 10);
  const mode: Mode = { dryRun: Boolean(opts.dryRun), previewTo: opts.previewTo?.length ? opts.previewTo : null };
  if (mode.previewTo && !opts.workspace) throw new Error("a preview needs one workspace");
  let q = admin.from("workspaces").select("id, slug, name, notify_clients").order("slug");
  if (opts.workspace) q = q.eq("slug", opts.workspace);
  const { data: workspaces } = await q;
  const agency = await agencyNotifyEmails();
  const out: NoticeResult[] = [];
  for (const ws of (workspaces ?? []) as Ws[]) {
    try {
      const clients = await workspaceClientEmails(ws.id);
      const r1 = await monthlyReport(admin, ws, today, clients, mode);
      if (r1) out.push(r1);
      const r2 = await filesDigest(admin, ws, "files_to_client", now, today, clients, mode);
      if (r2) out.push(r2);
      const r3 = await filesDigest(admin, ws, "files_to_agency", now, today, agency, mode);
      if (r3) out.push(r3);
    } catch (e) {
      console.error(`[notify] ${ws.slug} failed`, e);
    }
  }
  return out;
}
