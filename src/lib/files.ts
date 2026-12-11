import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { agencyScopedClient, isAgencyAdmin } from "@/lib/auth/admin";

// Server-side helpers for the file library (Phase 3a). Access model:
//   - agency admins manage everything (upload, rename, move, delete)
//   - client members read their workspace's files and links, and may upload
//     into the "Uploads from you" folder when workspaces.client_uploads_enabled
// Reads go through agencyScopedClient (RLS for clients). Storage signing and
// all writes use the service-role client, only after resolveFilesAccess()
// has confirmed the caller can see the workspace.

export const BUCKET = "client-files";
export const UPLOADS_FOLDER_NAME = "Uploads from you";
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
// Signed download links live this long (seconds).
export const SIGNED_URL_TTL = 120;

export type FilesAccess = {
  workspace: { id: string; slug: string; name: string; client_uploads_enabled: boolean };
  isAdmin: boolean;
  userId: string;
  email: string | null;
};

// Null when the user can't see the workspace (not signed in, not a member).
export async function resolveFilesAccess(slug: string): Promise<FilesAccess | null> {
  const auth = await (await createClient()).auth.getUser();
  const user = auth.data.user;
  if (!user) return null;
  const [scoped, isAdmin] = await Promise.all([agencyScopedClient(), isAgencyAdmin()]);
  const { data: ws } = await scoped
    .from("workspaces")
    .select("id, slug, name, client_uploads_enabled")
    .eq("slug", slug)
    .maybeSingle();
  if (!ws) return null;
  return {
    workspace: { ...ws, client_uploads_enabled: Boolean(ws.client_uploads_enabled) },
    isAdmin,
    userId: user.id,
    email: user.email ?? null,
  };
}

export type ActivityAction =
  | "upload"
  | "new_version"
  | "link_add"
  | "view"
  | "download"
  | "open_link"
  | "rename"
  | "move"
  | "delete";

export async function logActivity(
  access: FilesAccess,
  item: { id: string | null; name: string },
  action: ActivityAction,
) {
  await createAdminClient().from("file_activity").insert({
    workspace_id: access.workspace.id,
    item_id: item.id,
    item_name: item.name,
    action,
    user_id: access.userId,
    user_email: access.email,
    is_agency: access.isAdmin,
  });
}

// The client-uploads folder, created on first use.
export async function ensureUploadsFolder(workspaceId: string): Promise<string> {
  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("file_folders")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("is_client_uploads", true)
    .maybeSingle();
  if (existing) return existing.id;
  const { data, error } = await admin
    .from("file_folders")
    .insert({ workspace_id: workspaceId, name: UPLOADS_FOLDER_NAME, is_client_uploads: true })
    .select("id")
    .single();
  if (error?.code === "23505") {
    // Created by a concurrent request in the meantime.
    const { data: again } = await admin
      .from("file_folders")
      .select("id")
      .eq("workspace_id", workspaceId)
      .eq("is_client_uploads", true)
      .single();
    if (again) return again.id;
  }
  if (error) throw new Error(error.message);
  return data.id;
}

// Storage-safe version of a user's file name (the display name keeps the
// original). Keeps letters, digits, dots, dashes, and underscores.
export function safeObjectName(name: string): string {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^\w.\-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(-120);
  return cleaned || "file";
}

export function objectPath(workspaceId: string, itemId: string, version: number, name: string) {
  return `${workspaceId}/${itemId}/v${version}-${safeObjectName(name)}`;
}

// Friendly label + kind for saved links, from the URL.
export function linkKind(url: string): { label: string; kind: "doc" | "sheet" | "slides" | "looker" | "drive" | "web" } {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return { label: "Link", kind: "web" };
  }
  const h = u.hostname;
  if (h === "docs.google.com") {
    if (u.pathname.startsWith("/document")) return { label: "Google Doc", kind: "doc" };
    if (u.pathname.startsWith("/spreadsheets")) return { label: "Google Sheet", kind: "sheet" };
    if (u.pathname.startsWith("/presentation")) return { label: "Google Slides", kind: "slides" };
  }
  if (h === "lookerstudio.google.com" || h === "datastudio.google.com") return { label: "Looker Studio", kind: "looker" };
  if (h === "drive.google.com") return { label: "Google Drive", kind: "drive" };
  return { label: h.replace(/^www\./, ""), kind: "web" };
}

export function previewKind(mime: string | null): "pdf" | "image" | null {
  if (!mime) return null;
  if (mime === "application/pdf") return "pdf";
  if (/^image\/(png|jpe?g|gif|webp)$/.test(mime)) return "image"; // no SVG: it can carry script
  return null;
}

export function fmtBytes(n: number | null | undefined): string {
  if (!n) return "–";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
