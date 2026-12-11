"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FilePlus2, Send, Trash2, Undo2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const input = "w-full rounded-lg border border-ash bg-white px-3 py-2 text-sm outline-none focus:border-oxford focus:ring-2 focus:ring-oxford/10";
const primary = "flex items-center justify-center gap-1.5 rounded-lg bg-rust px-3 py-2 text-sm font-semibold text-white hover:bg-rust-700 disabled:opacity-50";
const secondary = "flex items-center justify-center gap-1.5 rounded-lg border border-ash bg-white px-3 py-2 text-sm text-oxford hover:border-oxford disabled:opacity-50";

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

// ─── Agency: add a document ────────────────────────────────────────────────
export function NewDocument({ slug }: { slug: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const file = fileRef.current?.files?.[0];
    if (!file) return setError("Choose a PDF.");
    if (file.type && file.type !== "application/pdf") return setError("That file isn’t a PDF.");
    setBusy(true);
    setError(null);
    try {
      const start = await call(`/api/${slug}/agreements/upload-url`, "POST", { size: file.size });
      const { error: upErr } = await createClient()
        .storage.from("agreements")
        .uploadToSignedUrl(start.path, start.token, file, { contentType: "application/pdf" });
      if (upErr) throw new Error(upErr.message);
      await call(`/api/${slug}/agreements`, "POST", {
        id: start.id,
        kind: form.get("kind"),
        title: form.get("title"),
        message: form.get("message"),
        file_name: file.name,
      });
      setOpen(false);
      router.push(`/${slug}/agreements/${start.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className={primary} onClick={() => setOpen(true)}>
        <FilePlus2 className="h-4 w-4" strokeWidth={1.75} /> Add a document
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-oxford/40 p-4" role="dialog" aria-modal="true">
          <form onSubmit={submit} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-oxford">Add a document</h3>
              <button type="button" aria-label="Close" className="rounded-md p-1.5 text-zinc-500 hover:bg-ash-100" onClick={() => setOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 flex flex-col gap-3 text-sm">
              <label>
                <span className="font-medium">Type</span>
                <select name="kind" className={`${input} mt-1`} defaultValue="proposal">
                  <option value="proposal">Proposal</option>
                  <option value="agreement">Agreement</option>
                  <option value="sow">Statement of work</option>
                </select>
              </label>
              <label>
                <span className="font-medium">Title</span>
                <input name="title" required className={`${input} mt-1`} placeholder="2027 SEO proposal" />
              </label>
              <label>
                <span className="font-medium">Note to the client (optional)</span>
                <textarea name="message" rows={3} className={`${input} mt-1`} placeholder="Shown above the document." />
              </label>
              <label>
                <span className="font-medium">PDF</span>
                <input ref={fileRef} type="file" accept="application/pdf,.pdf" required className="mt-1 block w-full text-sm" />
              </label>
              <p className="text-xs text-zinc-500">It’s saved as a draft. The client sees it only after you send it.</p>
              {error && <p className="text-rust">{error}</p>}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className={secondary} onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button type="submit" disabled={busy} className={primary}>
                {busy ? "Uploading…" : "Save draft"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

// ─── Agency: send / move back to draft / delete ────────────────────────────
export function AdminActions({ slug, id, status, emailOn }: { slug: string; id: string; status: string; emailOn: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const api = `/api/${slug}/agreements/${id}`;

  async function run(fn: () => Promise<unknown>, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setNote(null);
    try {
      await fn();
      router.refresh();
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {status === "draft" && (
        <button
          type="button"
          disabled={busy}
          className={primary}
          onClick={() =>
            run(async () => {
              const r = await call(api, "PATCH", { action: "send" });
              setNote(r.emailed ? "Sent, and the client was emailed." : "Sent. It’s now on their Proposals & Agreements page.");
            }, "Send this to the client? They’ll be able to read and accept it.")
          }
        >
          <Send className="h-4 w-4" strokeWidth={1.75} /> Send to client
        </button>
      )}
      {(status === "sent" || status === "viewed") && (
        <button type="button" disabled={busy} className={secondary} onClick={() => run(() => call(api, "PATCH", { action: "unsend" }), "Move this back to draft? The client won’t see it until you send it again.")}>
          <Undo2 className="h-4 w-4" strokeWidth={1.75} /> Move back to draft
        </button>
      )}
      {status !== "accepted" && (
        <button
          type="button"
          disabled={busy}
          className={`${secondary} text-rust`}
          onClick={() =>
            run(async () => {
              await call(api, "DELETE");
              router.push(`/${slug}/agreements`);
            }, "Delete this document? This can’t be undone.")
          }
        >
          <Trash2 className="h-4 w-4" strokeWidth={1.75} /> Delete
        </button>
      )}
      {status === "draft" && !emailOn && (
        <p className="text-xs text-zinc-500">Email isn’t set up yet, so sending won’t notify the client. Let them know it’s there.</p>
      )}
      {note && <p className="text-xs text-zinc-600">{note}</p>}
    </div>
  );
}

// ─── Client: accept or decline ─────────────────────────────────────────────
export function AcceptPanel({ slug, id, kindLabel }: { slug: string; id: string; kindLabel: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");

  async function accept(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await call(`/api/${slug}/agreements/${id}/accept`, "POST", { full_name: name, agree });
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function decline() {
    setBusy(true);
    setError(null);
    try {
      await call(`/api/${slug}/agreements/${id}/decline`, "POST", { reason });
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (declining) {
    return (
      <div className="flex flex-col gap-3 text-sm">
        <label>
          <span className="font-medium text-oxford">Anything you’d like changed? (optional)</span>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={4} className={`${input} mt-1`} />
        </label>
        {error && <p className="text-rust">{error}</p>}
        <div className="flex gap-2">
          <button type="button" className={secondary} onClick={() => setDeclining(false)}>
            Back
          </button>
          <button type="button" disabled={busy} className={primary} onClick={decline}>
            {busy ? "Sending…" : "Decline"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={accept} className="flex flex-col gap-3 text-sm">
      <label>
        <span className="font-medium text-oxford">Your full name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" className={`${input} mt-1`} />
      </label>
      <label className="flex items-start gap-2">
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-4 w-4 accent-rust" />
        <span>I’ve read this {kindLabel.toLowerCase()} and I agree to it. Typing my name and clicking Accept counts as my signature.</span>
      </label>
      {error && <p className="text-rust">{error}</p>}
      <button type="submit" disabled={busy || !agree || name.trim().length < 2} className={primary}>
        {busy ? "Accepting…" : "Accept"}
      </button>
      <button type="button" className="text-xs text-zinc-500 underline hover:text-oxford" onClick={() => setDeclining(true)}>
        Decline or ask for changes
      </button>
    </form>
  );
}
