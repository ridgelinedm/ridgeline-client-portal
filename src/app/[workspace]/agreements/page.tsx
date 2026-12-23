import Link from "next/link";
import { notFound } from "next/navigation";
import { format, parseISO } from "date-fns";
import { FileSignature } from "lucide-react";
import { agencyScopedClient } from "@/lib/auth/admin";
import { resolveFilesAccess } from "@/lib/files";
import { KIND_LABEL, STATUS_LABEL, STATUS_STYLE, type AgreementKind, type AgreementStatus } from "@/lib/agreements";
import { NewDocument } from "./AgreementControls";

export const dynamic = "force-dynamic";
export const metadata = { title: "Proposals & Agreements" };

type Row = { id: string; kind: AgreementKind; title: string; status: AgreementStatus; sent_at: string | null; created_at: string; updated_at: string };

export default async function AgreementsPage(props: { params: Promise<{ workspace: string }> }) {
  const { workspace: slug } = await props.params;
  const access = await resolveFilesAccess(slug);
  if (!access) notFound();
  // Clients get RLS (no drafts); agency admins get every document.
  const { data } = await (await agencyScopedClient())
    .from("agreements")
    .select("id, kind, title, status, sent_at, created_at, updated_at")
    .eq("workspace_id", access.workspace.id)
    .order("created_at", { ascending: false });
  const rows = (data ?? []) as Row[];
  const waiting = rows.filter((r) => r.status === "sent" || r.status === "viewed");
  const drafts = rows.filter((r) => r.status === "draft");
  const done = rows.filter((r) => r.status === "accepted" || r.status === "declined");

  const list = (items: Row[], empty: string) => (
    <ul className="divide-y divide-zinc-100">
      {items.map((r) => (
        <li key={r.id}>
          <Link href={`/${slug}/agreements/${r.id}`} className="flex items-center gap-3 py-3 hover:bg-paper">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-ash-100 text-oxford">
              <FileSignature className="h-5 w-5" strokeWidth={1.75} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-oxford">{r.title}</span>
              <span className="text-xs text-zinc-500">
                {KIND_LABEL[r.kind]} · {r.sent_at ? `sent ${format(parseISO(r.sent_at), "MMM d, yyyy")}` : `created ${format(parseISO(r.created_at), "MMM d, yyyy")}`}
              </span>
            </span>
            <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLE[r.status]}`}>{STATUS_LABEL[r.status]}</span>
          </Link>
        </li>
      ))}
      {items.length === 0 && <li className="py-6 text-center text-sm text-zinc-500">{empty}</li>}
    </ul>
  );
  const card = "rounded-2xl border border-ash/60 bg-white p-5";

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Proposals &amp; Agreements</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {access.isAdmin
              ? `Proposals, agreements, and statements of work for ${access.workspace.name}.`
              : "Proposals, agreements, and statements of work from Ridgeline, ready for you to review and accept."}
          </p>
        </div>
        {access.isAdmin && <NewDocument slug={slug} />}
      </header>

      <section className={`mt-6 ${card}`}>
        <h2 className="text-sm font-semibold text-oxford">{access.isAdmin ? "Waiting on the client" : "Waiting for you"}</h2>
        {list(waiting, "Nothing waiting right now.")}
      </section>
      {access.isAdmin && (
        <section className={`mt-4 ${card}`}>
          <h2 className="text-sm font-semibold text-oxford">Drafts</h2>
          <p className="text-xs text-zinc-500">Only you can see these.</p>
          {list(drafts, "No drafts.")}
        </section>
      )}
      <section className={`mt-4 ${card}`}>
        <h2 className="text-sm font-semibold text-oxford">Completed</h2>
        {list(done, "Nothing completed yet.")}
      </section>
    </main>
  );
}
