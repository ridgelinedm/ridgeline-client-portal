"use client";

import { useState } from "react";
import { MailCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        // Clients are invited by an admin; the login form never creates accounts.
        shouldCreateUser: false,
      },
    });
    setLoading(false);
    if (error) {
      setError(
        error.code === "otp_disabled" || /signups? not allowed/i.test(error.message)
          ? "That email address isn’t set up for the Client Hub yet. Use the address Ridgeline invited, or get in touch."
          : error.message,
      );
    } else setSent(true);
  }

  if (sent) {
    return (
      <div className="mt-6 flex gap-3 rounded-xl bg-fern-50 p-4 text-sm text-fern">
        <MailCheck className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden />
        <p>
          Check <span className="font-semibold">{email}</span> for a sign-in link. Open it on
          this device to finish signing in.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mt-6 space-y-3">
      <label className="block">
        <span className="text-sm font-medium text-oxford">Email address</span>
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@company.com"
          className="mt-1.5 w-full rounded-lg border border-ash bg-white px-3 py-2.5 text-sm text-oxford outline-none placeholder:text-zinc-400 focus:border-oxford focus:ring-2 focus:ring-oxford/10"
        />
      </label>
      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-lg bg-rust px-3 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rust-700 disabled:opacity-60"
      >
        {loading ? "Sending…" : "Email me a sign-in link"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-rust">
          {error}
        </p>
      )}
    </form>
  );
}
