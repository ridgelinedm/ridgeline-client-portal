import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download } from "lucide-react";
import { agencyScopedClient } from "@/lib/auth/admin";
import { fmtBytes, previewKind, resolveFilesAccess } from "@/lib/files";

export const dynamic = "force-dynamic";
export const metadata = { title: "File" };

// In-page preview for PDFs and images. The frame loads the download route with
// ?inline=1, which checks access, logs the view, and redirects to a signed URL
// that expires in two minutes.
export default async function FilePreview(props: { params: Promise<{ workspace: string; id: string }> }) {
  const { workspace: slug, id } = await props.params;
  const access = await resolveFilesAccess(slug);
  if (!access) notFound();
  const { data: item } = await (await agencyScopedClient())
    .from("file_items")
    .select("id, name, kind, mime_type, size_bytes, version, folder_id")
    .eq("id", id)
    .eq("workspace_id", access.workspace.id)
    .maybeSingle();
  if (!item || item.kind !== "file") notFound();

  const kind = previewKind(item.mime_type);
  const src = `/api/${slug}/files/${id}/download?inline=1`;
  const back = item.folder_id ? `/${slug}/files?folder=${item.folder_id}` : `/${slug}/files`;

  return (
    <main className="mx-auto flex max-w-7xl flex-col px-6 py-8" style={{ minHeight: "calc(100vh - 2rem)" }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Link href={back} className="flex items-center gap-1 text-sm text-zinc-500 hover:text-oxford">
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} /> Files
          </Link>
          <h1 className="mt-1 truncate text-xl font-semibold tracking-tight">{item.name}</h1>
          <p className="text-xs text-zinc-500">
            {fmtBytes(item.size_bytes)}
            {item.version > 1 && ` · version ${item.version}`}
          </p>
        </div>
        <a
          href={`/api/${slug}/files/${id}/download`}
          className="flex items-center gap-1.5 rounded-lg bg-rust px-3 py-2 text-sm font-semibold text-white hover:bg-rust-700"
        >
          <Download className="h-4 w-4" strokeWidth={1.75} /> Download
        </a>
      </div>
      <div className="mt-5 flex flex-1 items-center justify-center overflow-hidden rounded-2xl border border-ash/60 bg-white">
        {kind === "pdf" && <iframe src={src} title={item.name} className="h-[80vh] w-full" />}
        {kind === "image" && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={item.name} className="max-h-[80vh] max-w-full object-contain p-4" />
        )}
        {!kind && <p className="p-10 text-sm text-zinc-500">This file type can’t be previewed. Use Download to open it.</p>}
      </div>
    </main>
  );
}
