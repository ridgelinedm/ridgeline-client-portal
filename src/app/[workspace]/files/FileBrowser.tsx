"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format, parseISO } from "date-fns";
import {
  BarChart3,
  Download,
  ExternalLink,
  File as FileIcon,
  FileImage,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderInput,
  FolderPlus,
  HardDrive,
  Link2,
  Pencil,
  Presentation,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export type BrowserFolder = { id: string; name: string; isUploads: boolean; count: number };
export type BrowserItem = {
  id: string;
  kind: "file" | "link";
  name: string;
  size: number | null;
  mime: string | null;
  version: number;
  url: string | null;
  linkLabel: string | null;
  linkKind: string | null;
  fromClient: boolean;
  updated: string;
};

const BUCKET = "client-files";
const MAX = 50 * 1024 * 1024;
const btn = "flex items-center gap-1.5 rounded-lg border border-ash bg-white px-3 py-1.5 text-sm text-oxford hover:border-oxford disabled:opacity-50";
const iconBtn = "rounded-md p-1.5 text-zinc-500 hover:bg-ash-100 hover:text-oxford";
const input = "w-full rounded-lg border border-ash bg-white px-3 py-2 text-sm outline-none focus:border-oxford focus:ring-2 focus:ring-oxford/10";

function fmtBytes(n: number | null) {
  if (!n) return "";
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function ItemIcon({ item }: { item: BrowserItem }) {
  const cls = "h-5 w-5 shrink-0";
  const p = { className: cls, strokeWidth: 1.75, "aria-hidden": true } as const;
  if (item.kind === "link") {
    if (item.linkKind === "doc") return <FileText {...p} />;
    if (item.linkKind === "sheet") return <FileSpreadsheet {...p} />;
    if (item.linkKind === "slides") return <Presentation {...p} />;
    if (item.linkKind === "looker") return <BarChart3 {...p} />;
    if (item.linkKind === "drive") return <HardDrive {...p} />;
    return <Link2 {...p} />;
  }
  if (item.mime?.startsWith("image/")) return <FileImage {...p} />;
  if (item.mime === "application/pdf" || item.mime?.startsWith("text/")) return <FileText {...p} />;
  if (item.mime?.includes("sheet") || item.mime?.includes("excel") || item.mime === "text/csv") return <FileSpreadsheet {...p} />;
  if (item.mime?.includes("presentation")) return <Presentation {...p} />;
  return <FileIcon {...p} />;
}

function typeLabel(item: BrowserItem) {
  if (item.kind === "link") return item.linkLabel ?? "Link";
  const ext = item.name.includes(".") ? item.name.split(".").pop()!.toUpperCase() : "File";
  return [ext, fmtBytes(item.size)].filter(Boolean).join(" · ");
}

type Dialog =
  | { type: "link" }
  | { type: "folder" }
  | { type: "renameFolder"; folder: BrowserFolder }
  | { type: "rename"; item: BrowserItem }
  | { type: "move"; item: BrowserItem }
  | { type: "delete"; item: BrowserItem }
  | { type: "deleteFolder"; folder: BrowserFolder }
  | null;

export function FileBrowser({
  slug,
  isAdmin,
  uploadsEnabled,
  folders,
  topLevelCount,
  currentFolder,
  items,
}: {
  slug: string;
  isAdmin: boolean;
  uploadsEnabled: boolean;
  folders: BrowserFolder[];
  topLevelCount: number;
  currentFolder: string | null;
  items: BrowserItem[];
}) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploads, setUploads] = useState<{ name: string; status: string; error?: boolean }[]>([]);
  const [dragging, setDragging] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const folder = folders.find((f) => f.id === currentFolder) ?? null;
  // Clients can upload only inside the uploads folder, and only when allowed.
  const canUpload = isAdmin || (uploadsEnabled && !!folder?.isUploads);
  const api = `/api/${slug}/files`;

  async function call(url: string, method: string, body?: unknown) {
    const res = await fetch(url, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
    return json;
  }

  async function uploadFiles(files: FileList | File[]) {
    const list = Array.from(files);
    if (!list.length) return;
    setUploads(list.map((f) => ({ name: f.name, status: "Waiting…" })));
    const supabase = createClient();
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      const set = (status: string, err = false) =>
        setUploads((u) => u.map((x, j) => (j === i ? { ...x, status, error: err } : x)));
      if (f.size > MAX) {
        set("Too large (50 MB limit)", true);
        continue;
      }
      try {
        set("Uploading…");
        const start = await call(`${api}/upload-url`, "POST", { name: f.name, size: f.size, folder_id: currentFolder });
        const { error: upErr } = await supabase.storage
          .from(BUCKET)
          .uploadToSignedUrl(start.path, start.token, f, { contentType: f.type || "application/octet-stream" });
        if (upErr) throw new Error(upErr.message);
        await call(api, "POST", { type: "file", item_id: start.item_id, version: start.version, name: f.name, folder_id: start.folder_id });
        set(start.is_new_version ? `Saved as version ${start.version}` : "Uploaded");
      } catch (e) {
        set((e as Error).message, true);
      }
    }
    router.refresh();
  }

  async function submitDialog(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!dialog) return;
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      if (dialog.type === "link") {
        await call(api, "POST", { type: "link", name: data.get("name"), url: data.get("url"), folder_id: currentFolder });
      } else if (dialog.type === "folder") {
        await call(`${api}/folders`, "POST", { name: data.get("name") });
      } else if (dialog.type === "renameFolder") {
        await call(`${api}/folders`, "PATCH", { id: dialog.folder.id, name: data.get("name") });
      } else if (dialog.type === "rename") {
        await call(`${api}/${dialog.item.id}`, "PATCH", { name: data.get("name") });
      } else if (dialog.type === "move") {
        const to = String(data.get("folder") ?? "");
        await call(`${api}/${dialog.item.id}`, "PATCH", { folder_id: to || null });
      } else if (dialog.type === "delete") {
        await call(`${api}/${dialog.item.id}`, "DELETE");
      } else if (dialog.type === "deleteFolder") {
        await call(`${api}/folders`, "DELETE", { id: dialog.folder.id });
        router.push(`/${slug}/files`);
      }
      setDialog(null);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const folderLink = (id: string | null, label: string, count: number, isUploads = false) => {
    const active = currentFolder === id;
    return (
      <Link
        key={id ?? "root"}
        href={id ? `/${slug}/files?folder=${id}` : `/${slug}/files`}
        aria-current={active ? "page" : undefined}
        className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${active ? "bg-oxford text-white" : "text-oxford hover:bg-ash-100"}`}
      >
        {isUploads ? <FolderInput className="h-4 w-4 shrink-0" strokeWidth={1.75} /> : <Folder className="h-4 w-4 shrink-0" strokeWidth={1.75} />}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span className={`text-xs ${active ? "text-ash" : "text-zinc-500"}`}>{count}</span>
      </Link>
    );
  };

  return (
    <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-[14rem_1fr]">
      <aside className="flex flex-col gap-1">
        {folderLink(null, "Main folder", topLevelCount)}
        {folders.map((f) => folderLink(f.id, f.name, f.count, f.isUploads))}
        {isAdmin && (
          <button type="button" onClick={() => setDialog({ type: "folder" })} className="mt-2 flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-rust hover:bg-rust-50">
            <FolderPlus className="h-4 w-4" strokeWidth={1.75} /> New folder
          </button>
        )}
      </aside>

      <section
        onDragOver={(e) => {
          if (!canUpload) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          if (!canUpload) return;
          e.preventDefault();
          setDragging(false);
          uploadFiles(e.dataTransfer.files);
        }}
        className={`min-w-0 rounded-2xl border bg-white p-5 transition-colors ${dragging ? "border-rust bg-rust-50/40" : "border-ash/60"}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-oxford">{folder ? folder.name : "Main folder"}</h2>
            {isAdmin && folder && (
              <>
                <button type="button" className={iconBtn} aria-label="Rename folder" onClick={() => setDialog({ type: "renameFolder", folder })}>
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button type="button" className={iconBtn} aria-label="Delete folder" onClick={() => setDialog({ type: "deleteFolder", folder })}>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {canUpload && (
              <>
                <input
                  ref={fileInput}
                  type="file"
                  multiple
                  hidden
                  onChange={(e) => {
                    if (e.target.files) uploadFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
                <button type="button" className={btn} onClick={() => fileInput.current?.click()}>
                  <Upload className="h-4 w-4" strokeWidth={1.75} /> Upload
                </button>
              </>
            )}
            {isAdmin && (
              <button type="button" className={btn} onClick={() => setDialog({ type: "link" })}>
                <Link2 className="h-4 w-4" strokeWidth={1.75} /> Add link
              </button>
            )}
          </div>
        </div>

        {folder?.isUploads && (
          <p className="mt-2 text-xs text-zinc-500">
            {isAdmin
              ? uploadsEnabled
                ? "Your client can upload files here."
                : "Client uploads are off for this account (turn them on in Client settings)."
              : "Upload files here to share them with Ridgeline."}
          </p>
        )}
        {canUpload && <p className="mt-1 text-xs text-zinc-500">Drag files here or use Upload. Up to 50 MB each.</p>}

        {uploads.length > 0 && (
          <ul className="mt-3 flex flex-col gap-1 rounded-lg bg-paper p-3 text-xs">
            {uploads.map((u, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span className="truncate">{u.name}</span>
                <span className={u.error ? "text-rust" : "text-zinc-500"}>{u.status}</span>
              </li>
            ))}
          </ul>
        )}

        <ul className="mt-4 divide-y divide-zinc-100">
          {items.map((item) => {
            const openHref =
              item.kind === "link"
                ? `${api}/${item.id}/download`
                : item.mime === "application/pdf" || item.mime?.startsWith("image/")
                  ? `/${slug}/files/${item.id}`
                  : `${api}/${item.id}/download`;
            const external = item.kind === "link";
            return (
              <li key={item.id} className="flex items-center gap-3 py-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-ash-100 text-oxford">
                  <ItemIcon item={item} />
                </span>
                <div className="min-w-0 flex-1">
                  <a
                    href={openHref}
                    target={external ? "_blank" : undefined}
                    rel={external ? "noopener noreferrer" : undefined}
                    className="block truncate text-sm font-medium text-oxford hover:text-rust hover:underline"
                  >
                    {item.name}
                  </a>
                  <div className="text-xs text-zinc-500">
                    {typeLabel(item)}
                    {item.version > 1 && ` · version ${item.version}`}
                    {item.fromClient && " · from client"} · {format(parseISO(item.updated), "MMM d, yyyy")}
                  </div>
                </div>
                <div className="flex shrink-0 items-center">
                  {item.kind === "link" ? (
                    <a href={openHref} target="_blank" rel="noopener noreferrer" className={iconBtn} aria-label={`Open ${item.name}`}>
                      <ExternalLink className="h-4 w-4" strokeWidth={1.75} />
                    </a>
                  ) : (
                    <a href={`${api}/${item.id}/download`} className={iconBtn} aria-label={`Download ${item.name}`}>
                      <Download className="h-4 w-4" strokeWidth={1.75} />
                    </a>
                  )}
                  {isAdmin && (
                    <>
                      <button type="button" className={iconBtn} aria-label={`Rename ${item.name}`} onClick={() => setDialog({ type: "rename", item })}>
                        <Pencil className="h-4 w-4" strokeWidth={1.75} />
                      </button>
                      <button type="button" className={iconBtn} aria-label={`Move ${item.name}`} onClick={() => setDialog({ type: "move", item })}>
                        <FolderInput className="h-4 w-4" strokeWidth={1.75} />
                      </button>
                      <button type="button" className={iconBtn} aria-label={`Delete ${item.name}`} onClick={() => setDialog({ type: "delete", item })}>
                        <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
          {items.length === 0 && (
            <li className="py-10 text-center text-sm text-zinc-500">
              {canUpload ? "Nothing here yet. Drag files in to upload them." : "Nothing here yet. Files shared with you will show up here."}
            </li>
          )}
        </ul>
      </section>

      {dialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-oxford/40 p-4" role="dialog" aria-modal="true">
          <form onSubmit={submitDialog} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-oxford">
                {{
                  link: "Add a link",
                  folder: "New folder",
                  renameFolder: "Rename folder",
                  rename: "Rename",
                  move: "Move to folder",
                  delete: "Delete this item?",
                  deleteFolder: "Delete this folder?",
                }[dialog.type]}
              </h3>
              <button type="button" className={iconBtn} aria-label="Close" onClick={() => { setDialog(null); setError(null); }}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 flex flex-col gap-3 text-sm">
              {dialog.type === "link" && (
                <>
                  <label>
                    <span className="font-medium">Title</span>
                    <input name="name" required className={`${input} mt-1`} placeholder="Q4 content calendar" autoFocus />
                  </label>
                  <label>
                    <span className="font-medium">URL</span>
                    <input name="url" type="url" required className={`${input} mt-1`} placeholder="https://docs.google.com/…" />
                  </label>
                  <p className="text-xs text-zinc-500">Google Docs, Sheets, Slides, Looker Studio, or any web address. Make sure the client has access to it in Google.</p>
                </>
              )}
              {(dialog.type === "folder" || dialog.type === "renameFolder" || dialog.type === "rename") && (
                <input
                  name="name"
                  required
                  autoFocus
                  defaultValue={dialog.type === "rename" ? dialog.item.name : dialog.type === "renameFolder" ? dialog.folder.name : ""}
                  className={input}
                  placeholder="Folder name"
                />
              )}
              {dialog.type === "move" && (
                <select name="folder" defaultValue={currentFolder ?? ""} className={input}>
                  <option value="">Main folder</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              )}
              {dialog.type === "delete" && (
                <p className="text-zinc-600">
                  <span className="font-medium text-oxford">{dialog.item.name}</span>
                  {dialog.item.kind === "file" ? " and all its versions will be removed. This can’t be undone." : " will be removed."}
                </p>
              )}
              {dialog.type === "deleteFolder" && (
                <p className="text-zinc-600">
                  <span className="font-medium text-oxford">{dialog.folder.name}</span> will be removed. Its files move to the main folder.
                </p>
              )}
              {error && <p className="text-rust">{error}</p>}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className={btn} onClick={() => { setDialog(null); setError(null); }}>
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-rust px-3 py-1.5 text-sm font-semibold text-white hover:bg-rust-700 disabled:opacity-50"
              >
                {busy ? "Working…" : dialog.type.startsWith("delete") ? "Delete" : "Save"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
