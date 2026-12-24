"use client";

import { useState } from "react";

// Sends one test email to the agency's own notify address (never a client).
export function EmailTest({ configured }: { configured: boolean }) {
  const [state, setState] = useState<{ kind: "idle" | "busy" | "ok" | "error"; text?: string }>({ kind: "idle" });

  async function send() {
    setState({ kind: "busy" });
    const res = await fetch("/api/admin/email-test", { method: "POST" }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { ok?: boolean; error?: string; sentTo?: number } | null;
    if (res?.ok && body?.ok) {
      setState({ kind: "ok", text: "Sent. Check your inbox, and the spam folder the first time." });
    } else {
      setState({ kind: "error", text: body?.error ?? "The test email couldn't be sent." });
    }
  }

  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-ash/60 bg-white px-4 py-3 text-sm">
      <span className={configured ? "text-fern" : "text-zinc-500"}>
        {configured ? "Agreement emails are on." : "Agreement emails are off until RESEND_API_KEY and HUB_EMAIL_FROM are set in Vercel."}
      </span>
      {configured && (
        <button
          type="button"
          onClick={send}
          disabled={state.kind === "busy"}
          className="rounded-full border border-oxford px-3 py-1 text-sm font-medium text-oxford hover:bg-oxford hover:text-white disabled:opacity-50"
        >
          {state.kind === "busy" ? "Sending…" : "Send a test email to me"}
        </button>
      )}
      {state.text && (
        <span role="status" className={state.kind === "ok" ? "text-fern" : "text-rust"}>
          {state.text}
        </span>
      )}
    </div>
  );
}
