"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

// Client settings → People: who can sign in to this client's hub.

export type Person = { user_id: string; email: string; last_sign_in_at: string | null; invited_at: string | null };

function when(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function People({ workspaceId, workspaceName, people }: { workspaceId: string; workspaceName: string; people: Person[] }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  async function call(key: string, init: RequestInit & { url?: string }, done: string) {
    setBusy(key);
    setStatus(null);
    const res = await fetch(init.url ?? "/api/admin/members", init).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { ok?: boolean; error?: string; invited?: boolean } | null;
    setBusy(null);
    if (res?.ok && body?.ok) {
      setStatus({ ok: true, text: typeof body.invited === "boolean" && !body.invited ? `${done} They already had a sign-in, so they can sign in now.` : done });
      router.refresh();
      return true;
    }
    setStatus({ ok: false, text: body?.error ?? "That didn't work. Try again." });
    return false;
  }

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    const ok = await call(
      "invite",
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ workspace_id: workspaceId, email }) },
      `Invite sent to ${email}.`,
    );
    if (ok) setEmail("");
  }

  return (
    <section id="people" aria-labelledby="people-heading" className="mt-6 scroll-mt-6 rounded-2xl border border-ash/60 bg-white p-5">
      <h2 id="people-heading" className="text-sm font-semibold text-oxford">
        People
      </h2>
      <p className="mt-1 text-xs text-zinc-500">
        Who can sign in to {workspaceName}&apos;s hub. Invited people get an email with a sign-in link. You and other agency admins
        always have access.
      </p>

      {people.length === 0 ? (
        <p className="mt-4 text-sm text-zinc-500">No one from {workspaceName} has access yet.</p>
      ) : (
        <ul className="mt-4 divide-y divide-ash/40">
          {people.map((p) => (
            <li key={p.user_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-oxford">{p.email}</span>
                <span className="block text-xs text-zinc-500">
                  {p.last_sign_in_at
                    ? `Last signed in ${when(p.last_sign_in_at)}`
                    : `Invited${p.invited_at ? ` ${when(p.invited_at)}` : ""}, hasn't signed in yet`}
                </span>
              </span>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  call(
                    `link:${p.user_id}`,
                    { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ workspace_id: workspaceId, user_id: p.user_id }) },
                    `Sign-in link sent to ${p.email}.`,
                  )
                }
                className="rounded-full border border-ash px-3 py-1 text-xs font-medium text-oxford hover:border-oxford disabled:opacity-50"
              >
                {busy === `link:${p.user_id}` ? "Sending…" : "Send sign-in link"}
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => {
                  if (!confirm(`Remove ${p.email}'s access to ${workspaceName}? They won't be able to sign in to this client's hub.`)) return;
                  call(
                    `rm:${p.user_id}`,
                    { method: "DELETE", url: `/api/admin/members?workspace_id=${workspaceId}&user_id=${p.user_id}` },
                    `Removed ${p.email}.`,
                  );
                }}
                className="rounded-full px-3 py-1 text-xs font-medium text-rust hover:bg-rust/10 disabled:opacity-50"
              >
                {busy === `rm:${p.user_id}` ? "Removing…" : "Remove"}
              </button>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={invite} className="mt-4 flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 text-xs font-medium text-zinc-600" htmlFor="invite-email">
          Invite someone
          <input
            id="invite-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            className="mt-1 block w-full rounded-lg border border-ash px-3 py-2 text-sm text-oxford outline-none focus:border-oxford"
          />
        </label>
        <button
          type="submit"
          disabled={busy !== null || !email}
          className="rounded-lg bg-oxford px-4 py-2 text-sm font-medium text-white hover:bg-oxford/90 disabled:opacity-50"
        >
          {busy === "invite" ? "Sending…" : "Send invite"}
        </button>
      </form>
      {status && (
        <p role="status" className={`mt-3 text-sm ${status.ok ? "text-fern" : "text-rust"}`}>
          {status.text}
        </p>
      )}
    </section>
  );
}
