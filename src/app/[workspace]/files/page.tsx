import Link from "next/link";
import { notFound } from "next/navigation";
import { format, parseISO } from "date-fns";
import { agencyScopedClient } from "@/lib/auth/admin";
import { ensureUploadsFolder, resolveFilesAccess, linkKind } from "@/lib/files";
import { FileBrowser, type BrowserFolder, type BrowserItem } from "./FileBrowser";

export const dynamic = "force-dynamic";
export const metadata = { title: "Files" };

const ACTION_LABEL: Record<string, string> = {
  upload: "uploaded",
  new_version: "uploaded a new version of",
  link_add: "added the link",
  view: "viewed",
  download: "downloaded",
  open_link: "opened",
  rename: "renamed to",
  move: "moved",
  delete: "deleted",
};

export default async function FilesPage(props: {
  params: Promise<{ workspace: string }>;
  searchParams: Promise<{ folder?: string; tab?: string }>;
}) {
  const { workspace: slug } = await props.params;
  const sp = await props.searchParams;
  const access = await resolveFilesAccess(slug);
  if (!access) notFound();
  const supabase = await agencyScopedClient();
  const wsId = access.workspace.id;
  // With uploads on, the client needs the folder before their first upload.
  if (access.workspace.client_uploads_enabled) await ensureUploadsFolder(wsId);

  const [{ data: folderRows }, { data: itemRows }] = await Promise.all([
    supabase.from("file_folders").select("id, name, is_client_uploads").eq("workspace_id", wsId).order("name"),
    supabase
      .from("file_items")
      .select("id, folder_id, kind, name, size_bytes, mime_type, version, url, uploaded_by_client, updated_at")
      .eq("workspace_id", wsId)
      .order("name"),
  ]);
  const allItems = itemRows ?? [];
  const counts = new Map<string | null, number>();
  for (const it of allItems) counts.set(it.folder_id, (counts.get(it.folder_id) ?? 0) + 1);

  // Clients see the uploads folder only when uploads are on (or it has files).
  const folders: BrowserFolder[] = (folderRows ?? [])
    .filter((f) => access.isAdmin || !f.is_client_uploads || access.workspace.client_uploads_enabled || counts.get(f.id))
    .map((f) => ({ id: f.id, name: f.name, isUploads: f.is_client_uploads, count: counts.get(f.id) ?? 0 }));

  const current = sp.folder && folders.some((f) => f.id === sp.folder) ? sp.folder : null;
  const items: BrowserItem[] = allItems
    .filter((it) => it.folder_id === current)
    .map((it) => ({
      id: it.id,
      kind: it.kind as "file" | "link",
      name: it.name,
      size: it.size_bytes,
      mime: it.mime_type,
      version: it.version,
      url: it.url,
      linkLabel: it.kind === "link" && it.url ? linkKind(it.url).label : null,
      linkKind: it.kind === "link" && it.url ? linkKind(it.url).kind : null,
      fromClient: it.uploaded_by_client,
      updated: it.updated_at,
    }));

  const showActivity = access.isAdmin && sp.tab === "activity";
  let activity: { id: number; item_name: string; action: string; user_email: string | null; is_agency: boolean; created_at: string }[] = [];
  if (showActivity) {
    // agencyScopedClient is the service-role client for agency admins, which
    // file_activity (no RLS policy) requires.
    const { data } = await supabase
      .from("file_activity")
      .select("id, item_name, action, user_email, is_agency, created_at")
      .eq("workspace_id", wsId)
      .order("created_at", { ascending: false })
      .limit(200);
    activity = data ?? [];
  }

  const tabCls = (on: boolean) =>
    `rounded-md px-3 py-1 text-sm font-medium ${on ? "bg-oxford text-white" : "text-zinc-600 hover:text-oxford"}`;

  return (
    <main className="mx-auto max-w-7xl px-6 py-10">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Files</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Reports, documents, and links for {access.workspace.name}.
          </p>
        </div>
        {access.isAdmin && (
          <nav className="flex rounded-lg border border-ash bg-white p-0.5">
            <Link href={`/${slug}/files`} className={tabCls(!showActivity)}>
              Library
            </Link>
            <Link href={`/${slug}/files?tab=activity`} className={tabCls(showActivity)}>
              Activity
            </Link>
          </nav>
        )}
      </header>

      {showActivity ? (
        <section className="mt-6 rounded-2xl border border-ash/60 bg-white p-5">
          <h2 className="text-sm font-semibold text-oxford">Recent activity</h2>
          <p className="mt-0.5 text-xs text-zinc-500">Only you can see this.</p>
          <ul className="mt-4 divide-y divide-zinc-100 text-sm">
            {activity.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                <span>
                  <span className={a.is_agency ? "text-zinc-500" : "font-medium text-oxford"}>
                    {a.is_agency ? "You" : a.user_email ?? "A client"}
                  </span>{" "}
                  {ACTION_LABEL[a.action] ?? a.action} <span className="font-medium">{a.item_name}</span>
                </span>
                <time className="text-xs text-zinc-500">{format(parseISO(a.created_at), "MMM d, yyyy h:mm a")}</time>
              </li>
            ))}
            {activity.length === 0 && <li className="py-6 text-center text-zinc-500">No activity yet.</li>}
          </ul>
        </section>
      ) : (
        <FileBrowser
          slug={slug}
          isAdmin={access.isAdmin}
          uploadsEnabled={access.workspace.client_uploads_enabled}
          folders={folders}
          topLevelCount={counts.get(null) ?? 0}
          currentFolder={current}
          items={items}
        />
      )}
    </main>
  );
}
