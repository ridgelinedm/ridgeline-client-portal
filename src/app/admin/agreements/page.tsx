import Link from "next/link";
import { format, parseISO, formatDistanceToNowStrict } from "date-fns";
import { requireAgencyAdmin } from "@/lib/auth/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { KIND_LABEL, STATUS_LABEL, STATUS_STYLE, emailConfigured, type AgreementKind, type AgreementStatus } from "@/lib/agreements";
import { EmailTest } from "./EmailTest";

export const dynamic = "force-dynamic";
export const metadata = { title: "Agreements" };

// Every client's open documents in one place: what's waiting on whom.
export default async function AdminAgreements() {
  await requireAgencyAdmin();
  const admin = createAdminClient();
  const [{ data: docs }, { data: workspaces }] = await Promise.all([
    admin
      .from("agreements")
      .select("id, workspace_id, kind, title, status, sent_at, first_viewed_at, updated_at")
      .order("updated_at", { ascending: false })
      .limit(300),
    admin.from("workspaces").select("id, slug, name"),
  ]);
  const ws = new Map((workspaces ?? []).map((w) => [w.id, w]));
  const rows = (docs ?? []).filter((d) => ws.has(d.workspace_id));
  const waiting = rows.filter((d) => d.status === "sent" || d.status === "viewed");
  const drafts = rows.filter((d) => d.status === "draft");
  const recent = rows.filter((d) => d.status === "accepted" || d.status === "declined").slice(0, 20);

  const table = (items: typeof rows, empty: string, showAge = false) => (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-zinc-500">
          <tr>
            <th className="py-2 pr-4 font-medium">Client</th>
            <th className="py-2 pr-4 font-medium">Document</th>
            <th className="py-2 pr-4 font-medium">Status</th>
            <th className="py-2 font-medium">{showAge ? "Waiting" : "Updated"}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {items.map((d) => {
            const w = ws.get(d.workspace_id)!;
            return (
              <tr key={d.id}>
                <td className="py-2.5 pr-4 text-zinc-600">{w.name}</td>
                <td className="py-2.5 pr-4">
                  <Link href={`/${w.slug}/agreements/${d.id}`} className="font-medium text-oxford hover:text-rust hover:underline">
                    {d.title}
                  </Link>
                  <span className="ml-2 text-xs text-zinc-500">{KIND_LABEL[d.kind as AgreementKind]}</span>
                </td>
                <td className="py-2.5 pr-4">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLE[d.status as AgreementStatus]}`}>{STATUS_LABEL[d.status as AgreementStatus]}</span>
                </td>
                <td className="py-2.5 text-xs text-zinc-500">
                  {showAge && d.sent_at ? formatDistanceToNowStrict(parseISO(d.sent_at)) : format(parseISO(d.updated_at), "MMM d, yyyy")}
                </td>
              </tr>
            );
          })}
          {items.length === 0 && (
            <tr>
              <td colSpan={4} className="py-6 text-center text-zinc-500">{empty}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
  const card = "rounded-2xl border border-ash/60 bg-white p-5";

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Agreements</h1>
      <p className="mt-1 text-sm text-zinc-500">Proposals, agreements, and statements of work across every client. Add one from a client’s Proposals &amp; Agreements page.</p>
      <EmailTest configured={emailConfigured()} />
      <section className={`mt-6 ${card}`}>
        <h2 className="mb-2 text-sm font-semibold text-oxford">Waiting on clients</h2>
        {table(waiting, "Nothing waiting on anyone.", true)}
      </section>
      <section className={`mt-4 ${card}`}>
        <h2 className="mb-2 text-sm font-semibold text-oxford">Drafts</h2>
        {table(drafts, "No drafts.")}
      </section>
      <section className={`mt-4 ${card}`}>
        <h2 className="mb-2 text-sm font-semibold text-oxford">Recently completed</h2>
        {table(recent, "Nothing completed yet.")}
      </section>
    </main>
  );
}
