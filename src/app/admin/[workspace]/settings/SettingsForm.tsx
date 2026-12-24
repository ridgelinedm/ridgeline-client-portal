"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { monthlyWindows } from "@/lib/month-windows";
import { sectionId } from "@/lib/admin/sections";

type Fields = {
  name: string;
  gsc_property: string;
  ga4_property_id: string;
  ahrefs_domain: string;
  logo_url: string;
  bq_project: string;
  bq_dataset: string;
  brand_regex: string;
  client_uploads_enabled: boolean;
  notify_clients: boolean;
};

const inputCls =
  "w-full rounded-lg border border-ash bg-white px-3 py-2 text-sm outline-none focus:border-oxford focus:ring-2 focus:ring-oxford/10";
const btn = "rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50";

export function SettingsForm({
  workspace,
  bqCredentials,
  notices,
}: {
  workspace: Fields & { id: string; slug: string };
  bqCredentials: boolean;
  notices: { label: string; when: string }[];
}) {
  const router = useRouter();
  const [f, setF] = useState<Fields>(workspace);
  const [saved, setSaved] = useState<Fields>(workspace);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [bq, setBq] = useState<{ busy: boolean; text: string | null; first?: string; last?: string }>({ busy: false, text: null });
  const set = <K extends keyof Fields>(k: K, v: Fields[K]) => setF((p) => ({ ...p, [k]: v }));
  const dirty = (Object.keys(f) as (keyof Fields)[]).some((k) => f[k] !== saved[k]);

  // Live check against a few sample queries, using JavaScript's regex engine as
  // a preview (the server validates with Postgres on save).
  let regexPreview: string | null = null;
  if (f.brand_regex) {
    try {
      const re = new RegExp(f.brand_regex, "i");
      const samples = [workspace.name.toLowerCase(), `${workspace.name.toLowerCase()} reviews`, "seo company near me"];
      regexPreview = samples.map((s) => `“${s}” → ${re.test(s) ? "branded" : "non-branded"}`).join(" · ");
    } catch {
      regexPreview = "Not a valid pattern yet.";
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatus(null);
    const res = await fetch("/api/admin/workspaces", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: workspace.id, ...f }),
    });
    const json = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      setStatus({ kind: "error", text: json.error ?? "Couldn’t save." });
      return;
    }
    setSaved(f);
    setStatus({ kind: "ok", text: "Saved." });
    router.refresh();
  }

  async function checkBq() {
    setBq({ busy: true, text: "Checking…" });
    const res = await fetch("/api/admin/bigquery/check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ workspace_id: workspace.id }),
    });
    const json = await res.json().catch(() => ({}));
    if (json.ok) {
      setBq({ busy: false, text: `Connected. Export data from ${json.first} to ${json.last}.`, first: json.first, last: json.last });
    } else {
      setBq({ busy: false, text: json.error ?? "Check failed." });
    }
  }

  async function importHistory() {
    if (!bq.first || !bq.last) return;
    const windows = monthlyWindows(bq.first, bq.last);
    const errors: string[] = [];
    for (let i = 0; i < windows.length; i++) {
      const w = windows[i];
      setBq((p) => ({ ...p, busy: true, text: `Importing ${w.start.slice(0, 7)} (${i + 1} of ${windows.length})…` }));
      const res = await fetch("/api/admin/backfill", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workspace_id: workspace.id, start_date: w.start, end_date: w.end, sources: ["bigquery"] }),
      });
      const json = await res.json().catch(() => ({}));
      const failed = (json.results ?? []).filter((r: { error?: string }) => r.error);
      if (!res.ok || failed.length) errors.push(`${w.start.slice(0, 7)}: ${failed[0]?.error ?? json.error ?? res.status}`);
    }
    setBq((p) => ({
      ...p,
      busy: false,
      text: errors.length
        ? `Finished with ${errors.length} problem month(s). ${errors.slice(0, 3).join("; ")}`
        : `Imported ${windows.length} month(s) of export history.`,
    }));
    router.refresh();
  }

  const bqSavedReady = saved.bq_project && saved.bq_dataset;

  return (
    <form onSubmit={save} className="mt-6 flex flex-col gap-5">
      <Section title="Data sources">
        <Field label="Client name">
          <input value={f.name} onChange={(e) => set("name", e.target.value)} className={inputCls} required />
        </Field>
        <Field label="GSC property" hint="e.g. sc-domain:acme.com">
          <input value={f.gsc_property} onChange={(e) => set("gsc_property", e.target.value)} className={inputCls} />
        </Field>
        <Field label="GA4 property ID">
          <input value={f.ga4_property_id} onChange={(e) => set("ga4_property_id", e.target.value)} className={inputCls} />
        </Field>
        <Field label="Ahrefs domain">
          <input value={f.ahrefs_domain} onChange={(e) => set("ahrefs_domain", e.target.value)} className={inputCls} />
        </Field>
        <Field label="Logo URL" hint="shown in the sidebar and on monthly reports">
          <input value={f.logo_url} onChange={(e) => set("logo_url", e.target.value)} className={inputCls} />
        </Field>
      </Section>

      <Section title="Search Console bulk export (BigQuery)">
        <Field label="Google Cloud project ID" hint="the project picked in GSC → Settings → Bulk data export">
          <input value={f.bq_project} onChange={(e) => set("bq_project", e.target.value.trim())} placeholder="my-gsc-export" className={inputCls} />
        </Field>
        <Field label="Dataset" hint="e.g. searchconsole_kfit">
          <input value={f.bq_dataset} onChange={(e) => set("bq_dataset", e.target.value.trim())} placeholder="searchconsole_client" className={inputCls} />
        </Field>
        <div className="sm:col-span-2">
          {!bqCredentials && (
            <p className="mb-2 rounded-lg bg-rust-50 p-2 text-xs text-rust">
              The server has no GOOGLE_SERVICE_ACCOUNT_JSON yet, so the export can be saved here but won’t be read.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={checkBq} disabled={!bqSavedReady || dirty || bq.busy || !bqCredentials} className={`${btn} border border-ash bg-white text-oxford hover:border-oxford`}>
              Check connection
            </button>
            {bq.first && (
              <button type="button" onClick={importHistory} disabled={bq.busy} className={`${btn} border border-ash bg-white text-oxford hover:border-oxford`}>
                Import export history
              </button>
            )}
            {bq.text && <span className="text-xs text-zinc-600">{bq.text}</span>}
          </div>
          {dirty && bqSavedReady && <p className="mt-1 text-xs text-zinc-500">Save changes before checking the connection.</p>}
          <p className="mt-2 text-xs text-zinc-500">
            After this, the daily refresh copies new export data automatically. Setup steps: docs/GSC-BULK-EXPORT-SETUP.md.
          </p>
        </div>
      </Section>

      <Section title="Branded queries">
        <div className="sm:col-span-2">
          <Field label="Brand pattern" hint="Case-insensitive regular expression for branded queries. Separate variations with |, e.g. ridgeline|ridge line">
            <input value={f.brand_regex} onChange={(e) => set("brand_regex", e.target.value)} placeholder="brand|brand name" className={`${inputCls} font-mono`} />
          </Field>
          {regexPreview && <p className="mt-1 text-xs text-zinc-500">{regexPreview}</p>}
        </div>
      </Section>

      <Section title="Files">
        <label className="flex items-start gap-3 text-sm sm:col-span-2">
          <input
            type="checkbox"
            checked={f.client_uploads_enabled}
            onChange={(e) => set("client_uploads_enabled", e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-rust"
          />
          <span>
            <span className="font-medium text-oxford">Let this client upload files</span>
            <span className="mt-0.5 block text-xs text-zinc-500">
              Adds an “Uploads from you” folder to their Files page. They can upload there and nowhere else, up to 50 MB per file.
            </span>
          </span>
        </label>
      </Section>

      <Section title="Client emails">
        <label className="flex items-start gap-3 text-sm sm:col-span-2">
          <input
            type="checkbox"
            checked={f.notify_clients}
            onChange={(e) => set("notify_clients", e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-rust"
          />
          <span>
            <span className="font-medium text-oxford">Email this client when there’s something new</span>
            <span className="mt-0.5 block text-xs text-zinc-500">
              Sent each morning around 6 a.m. Eastern: a note when last month’s report is ready (in the first half of the month, once the month’s search data is in), and a list of files and links you added since the day before. Proposals and agreements are still emailed when you send them, whatever this is set to. Files this client uploads are emailed to you the same way.
            </span>
          </span>
        </label>
        <div className="sm:col-span-2">
          <p className="text-xs font-medium text-zinc-600">Recent emails</p>
          {notices.length === 0 ? (
            <p className="mt-1 text-xs text-zinc-500">None sent yet.</p>
          ) : (
            <ul className="mt-1 space-y-0.5 text-xs text-zinc-600">
              {notices.map((n, i) => (
                <li key={i}>
                  {n.label} <span className="text-zinc-500">· {n.when}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Section>

      <div className="flex items-center gap-3">
        <button type="submit" disabled={saving || !dirty} className={`${btn} bg-rust text-white hover:bg-rust-700`}>
          {saving ? "Saving…" : "Save changes"}
        </button>
        {status && <span className={`text-sm ${status.kind === "ok" ? "text-fern" : "text-rust"}`}>{status.text}</span>}
      </div>
    </form>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset id={sectionId(title)} className="scroll-mt-6 rounded-2xl border border-ash/60 bg-white p-5">
      <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">{title}</legend>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="font-medium text-oxford">{label}</span>
      <div className="mt-1">{children}</div>
      {hint && <span className="mt-1 block text-xs text-zinc-500">{hint}</span>}
    </label>
  );
}
