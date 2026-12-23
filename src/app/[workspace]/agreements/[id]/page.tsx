import Link from "next/link";
import { notFound } from "next/navigation";
import { format, parseISO } from "date-fns";
import { ArrowLeft, CheckCircle2, Download } from "lucide-react";
import { agencyScopedClient } from "@/lib/auth/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveFilesAccess } from "@/lib/files";
import { KIND_LABEL, STATUS_LABEL, STATUS_STYLE, emailConfigured, type AgreementKind, type AgreementStatus } from "@/lib/agreements";
import { AcceptPanel, AdminActions } from "../AgreementControls";

export const dynamic = "force-dynamic";
export const metadata = { title: "Document" };

const when = (iso: string) => format(parseISO(iso), "MMM d, yyyy 'at' h:mm a");

export default async function AgreementPage(props: { params: Promise<{ workspace: string; id: string }> }) {
  const { workspace: slug, id } = await props.params;
  const access = await resolveFilesAccess(slug);
  if (!access) notFound();
  const scoped = await agencyScopedClient();
  const { data: doc } = await scoped
    .from("agreements")
    .select("id, kind, title, message, status, file_name, sha256, sent_at, first_viewed_at, declined_at, decline_reason, created_at")
    .eq("id", id)
    .eq("workspace_id", access.workspace.id)
    .maybeSingle();
  if (!doc) notFound();
  let status = doc.status as AgreementStatus;

  // "Viewed" = the first time a client member opens it.
  if (!access.isAdmin && status === "sent") {
    const now = new Date().toISOString();
    await createAdminClient()
      .from("agreements")
      .update({ status: "viewed", first_viewed_at: now, first_viewed_by: access.userId })
      .eq("id", id)
      .eq("status", "sent");
    status = "viewed";
  }

  const { data: acceptance } =
    status === "accepted"
      ? await scoped.from("agreement_acceptances").select("full_name, email, accepted_at, ip, pdf_sha256").eq("agreement_id", id).maybeSingle()
      : { data: null };

  const kindLabel = KIND_LABEL[doc.kind as AgreementKind];
  const pdf = `/api/${slug}/agreements/${id}/pdf`;
  const card = "rounded-2xl border border-ash/60 bg-white p-5";

  return (
    <main className="mx-auto max-w-7xl px-6 py-8">
      <Link href={`/${slug}/agreements`} className="flex items-center gap-1 text-sm text-zinc-500 hover:text-oxford">
        <ArrowLeft className="h-4 w-4" strokeWidth={1.75} /> Proposals &amp; Agreements
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{doc.title}</h1>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>
      </div>
      <p className="mt-1 text-sm text-zinc-500">{kindLabel}{doc.sent_at && ` · sent ${format(parseISO(doc.sent_at), "MMM d, yyyy")}`}</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="flex min-w-0 flex-col gap-4">
          {doc.message && <div className={`${card} whitespace-pre-line text-sm text-oxford`}>{doc.message}</div>}
          <div className="overflow-hidden rounded-2xl border border-ash/60 bg-white">
            <iframe src={pdf} title={doc.title} className="h-[78vh] w-full" />
          </div>
        </div>

        <aside className="flex flex-col gap-4">
          <div className={card}>
            {status === "accepted" && acceptance ? (
              <div className="text-sm">
                <p className="flex items-center gap-2 font-semibold text-fern">
                  <CheckCircle2 className="h-5 w-5" strokeWidth={1.75} /> Accepted
                </p>
                <dl className="mt-3 flex flex-col gap-2 text-xs">
                  <div><dt className="text-zinc-500">By</dt><dd className="text-oxford">{acceptance.full_name} ({acceptance.email})</dd></div>
                  <div><dt className="text-zinc-500">When</dt><dd className="text-oxford">{when(acceptance.accepted_at)}</dd></div>
                  {access.isAdmin && acceptance.ip && <div><dt className="text-zinc-500">IP address</dt><dd className="text-oxford">{acceptance.ip}</dd></div>}
                  <div><dt className="text-zinc-500">Document fingerprint (SHA-256)</dt><dd className="break-all font-mono text-[11px] text-oxford">{acceptance.pdf_sha256}</dd></div>
                </dl>
              </div>
            ) : status === "declined" ? (
              <div className="text-sm">
                <p className="font-semibold text-oxford">Declined{doc.declined_at && ` on ${format(parseISO(doc.declined_at), "MMM d, yyyy")}`}</p>
                {doc.decline_reason && <p className="mt-2 whitespace-pre-line text-zinc-600">{doc.decline_reason}</p>}
              </div>
            ) : access.isAdmin ? (
              <div className="text-sm">
                <p className="font-semibold text-oxford">{status === "draft" ? "Draft" : status === "viewed" ? "Opened by the client" : "Sent, not opened yet"}</p>
                {doc.first_viewed_at && <p className="mt-1 text-xs text-zinc-500">First opened {when(doc.first_viewed_at)}</p>}
              </div>
            ) : (
              <>
                <h2 className="mb-3 text-sm font-semibold text-oxford">Accept this {kindLabel.toLowerCase()}</h2>
                <AcceptPanel slug={slug} id={id} kindLabel={kindLabel} />
              </>
            )}
            {access.isAdmin && status !== "accepted" && (
              <div className="mt-4 border-t border-zinc-100 pt-4">
                <AdminActions slug={slug} id={id} status={status} emailOn={emailConfigured()} />
              </div>
            )}
          </div>
          <a href={`${pdf}?download=1`} className="flex items-center justify-center gap-1.5 rounded-lg border border-ash bg-white px-3 py-2 text-sm text-oxford hover:border-oxford">
            <Download className="h-4 w-4" strokeWidth={1.75} /> Download PDF
          </a>
          <p className="text-xs leading-relaxed text-zinc-500">
            Accepting here is a simple click-to-accept signature: your typed name, account, time, and a fingerprint of this exact PDF are recorded. Anything that needs a formal e-signature should still go through a dedicated signing service.
          </p>
        </aside>
      </div>
    </main>
  );
}
