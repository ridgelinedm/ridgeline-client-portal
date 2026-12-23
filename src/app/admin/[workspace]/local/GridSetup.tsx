"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { GridConfig } from "@/lib/local/types";
import { spacingMiles } from "@/lib/local/geo";

// Grid setup form plus scan controls for one grid config (or a new one).

const inputCls =
  "w-full rounded-lg border border-ash bg-white px-3 py-2 text-sm outline-none focus:border-oxford focus:ring-2 focus:ring-oxford/10";
const btn = "rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50";
const labelCls = "block text-sm font-medium text-oxford";
const hintCls = "mt-1 text-xs text-zinc-500";

// Per grid point, from DataForSEO's price list (Maps SERP, per 100 results).
const PRICE = { standard: 0.0006, live: 0.002 };

type Form = {
  label: string;
  business_name: string;
  place_id: string;
  cid: string;
  center: string; // "lat, lng"
  grid_size: number;
  radius_miles: string;
  keywords: string;
  schedule: GridConfig["schedule"];
  competitors: string; // one per line: Name | place_id | cid
  enabled: boolean;
};

function toForm(c: GridConfig | null, defaultName: string): Form {
  return {
    label: c?.label ?? "Main location",
    business_name: c?.business_name ?? defaultName,
    place_id: c?.place_id ?? "",
    cid: c?.cid ?? "",
    center: c ? `${c.center_lat}, ${c.center_lng}` : "",
    grid_size: c?.grid_size ?? 7,
    radius_miles: String(c?.radius_miles ?? 3),
    keywords: (c?.keywords ?? []).join("\n"),
    schedule: c?.schedule ?? "weekly",
    competitors: (c?.competitors ?? [])
      .map((x) => [x.name, x.place_id ?? "", x.cid ?? ""].join(" | ").replace(/( \| )+$/, ""))
      .join("\n"),
    enabled: c?.enabled ?? true,
  };
}

function parseCenter(s: string): [number, number] | null {
  const m = s.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null;
}

export function GridSetup({
  workspaceId,
  workspaceName,
  config,
  connected,
}: {
  workspaceId: string;
  workspaceName: string;
  config: GridConfig | null;
  connected: boolean;
}) {
  const router = useRouter();
  const [f, setF] = useState<Form>(toForm(config, workspaceName));
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));

  const keywords = f.keywords.split("\n").map((k) => k.trim()).filter(Boolean);
  const points = f.grid_size * f.grid_size;
  const runsPerMonth = f.schedule === "weekly" ? 4.33 : f.schedule === "biweekly" ? 2.17 : f.schedule === "monthly" ? 1 : 0;
  const monthly = points * keywords.length * runsPerMonth * PRICE.standard;
  const radius = Number(f.radius_miles);

  async function call(method: string, url: string, body?: unknown) {
    const res = await fetch(url, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
    return json;
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setStatus(null);
    const center = parseCenter(f.center);
    if (!center) {
      setStatus({ kind: "error", text: "Enter the centre as latitude, longitude (for example 34.8526, -82.3940)." });
      return;
    }
    const competitors = f.competitors
      .split("\n")
      .map((l) => l.split("|").map((s) => s.trim()))
      .filter((p) => p[0])
      .map(([name, place_id = "", cid = ""]) => ({ name, place_id, cid }));
    const body = {
      label: f.label,
      business_name: f.business_name,
      place_id: f.place_id,
      cid: f.cid,
      center_lat: center[0],
      center_lng: center[1],
      grid_size: f.grid_size,
      radius_miles: radius,
      keywords,
      schedule: f.schedule,
      competitors,
      enabled: f.enabled,
    };
    setBusy("save");
    try {
      if (config) await call("PATCH", "/api/admin/local/configs", { id: config.id, ...body });
      else await call("POST", "/api/admin/local/configs", { workspace_id: workspaceId, language_code: "en", ...body });
      setStatus({ kind: "ok", text: "Saved." });
      router.refresh();
    } catch (err) {
      setStatus({ kind: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!config || !confirm(`Delete “${config.label}” and all of its scans? This can't be undone.`)) return;
    setBusy("delete");
    try {
      await call("DELETE", `/api/admin/local/configs?id=${config.id}`);
      router.refresh();
    } catch (err) {
      setStatus({ kind: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(null);
    }
  }

  async function scan(keyword: string, mode: "standard" | "live") {
    if (!config) return;
    const cost = (config.grid_size ** 2 * PRICE[mode]).toFixed(3);
    if (mode === "live" && !confirm(`Scan “${keyword}” now? About $${cost} at live prices.`)) return;
    setBusy(`${mode}:${keyword}`);
    setStatus(null);
    try {
      await call("POST", "/api/admin/local/scan", { config_id: config.id, keyword, mode });
      setStatus({
        kind: "ok",
        text: mode === "live" ? `“${keyword}” scanned.` : `“${keyword}” queued. Results usually arrive within the hour; use Check for results.`,
      });
      router.refresh();
    } catch (err) {
      setStatus({ kind: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(null);
    }
  }

  async function collect() {
    setBusy("collect");
    setStatus(null);
    try {
      const r = await call("POST", "/api/admin/local/collect");
      setStatus({ kind: "ok", text: `Collected ${r.collected} points; ${r.scansCompleted} scan${r.scansCompleted === 1 ? "" : "s"} finished.` });
      router.refresh();
    } catch (err) {
      setStatus({ kind: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <form onSubmit={save} className="space-y-5 rounded-2xl border border-ash/60 bg-white p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={labelCls} htmlFor="label">Location name</label>
          <input id="label" className={inputCls} value={f.label} onChange={(e) => set("label", e.target.value)} />
          <p className={hintCls}>Shown when a client has more than one location.</p>
        </div>
        <div>
          <label className={labelCls} htmlFor="business_name">Business name on Google</label>
          <input id="business_name" className={inputCls} value={f.business_name} onChange={(e) => set("business_name", e.target.value)} required />
          <p className={hintCls}>Used to find the business in results when no place ID or CID is set.</p>
        </div>
        <div>
          <label className={labelCls} htmlFor="place_id">Google place ID</label>
          <input id="place_id" className={inputCls} value={f.place_id} onChange={(e) => set("place_id", e.target.value)} placeholder="ChIJ…" />
        </div>
        <div>
          <label className={labelCls} htmlFor="cid">Google CID</label>
          <input id="cid" className={inputCls} value={f.cid} onChange={(e) => set("cid", e.target.value)} inputMode="numeric" />
          <p className={hintCls}>Either ID makes matching exact. Leave both blank to match by name.</p>
        </div>
        <div className="sm:col-span-2">
          <label className={labelCls} htmlFor="center">Grid centre (latitude, longitude)</label>
          <input id="center" className={inputCls} value={f.center} onChange={(e) => set("center", e.target.value)} placeholder="34.8526, -82.3940" required />
          <p className={hintCls}>In Google Maps, right-click the business pin and click the coordinates at the top of the menu to copy them.</p>
        </div>
        <div>
          <span className={labelCls}>Grid size</span>
          <div className="mt-1 flex gap-2" role="radiogroup" aria-label="Grid size">
            {[5, 7, 9].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={f.grid_size === n}
                onClick={() => set("grid_size", n)}
                className={`${btn} border ${f.grid_size === n ? "border-oxford bg-oxford text-white" : "border-ash text-oxford"}`}
              >
                {n}×{n}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className={labelCls} htmlFor="radius">Radius (miles)</label>
          <input id="radius" type="number" min="0.1" max="50" step="0.1" className={inputCls} value={f.radius_miles} onChange={(e) => set("radius_miles", e.target.value)} />
          <p className={hintCls}>
            Centre to edge. {radius > 0 ? `Points ${spacingMiles(f.grid_size, radius).toFixed(2)} miles apart.` : ""}
          </p>
        </div>
        <div>
          <label className={labelCls} htmlFor="keywords">Keywords (one per line)</label>
          <textarea id="keywords" rows={5} className={inputCls} value={f.keywords} onChange={(e) => set("keywords", e.target.value)} />
        </div>
        <div>
          <label className={labelCls} htmlFor="competitors">Tracked competitors (one per line)</label>
          <textarea
            id="competitors"
            rows={5}
            className={inputCls}
            value={f.competitors}
            onChange={(e) => set("competitors", e.target.value)}
            placeholder={"Business name | place ID | CID"}
          />
          <p className={hintCls}>The IDs are optional. The busiest other businesses on the grid are listed as well.</p>
        </div>
        <div>
          <label className={labelCls} htmlFor="schedule">Schedule</label>
          <select id="schedule" className={inputCls} value={f.schedule} onChange={(e) => set("schedule", e.target.value as Form["schedule"])}>
            <option value="weekly">Weekly</option>
            <option value="biweekly">Every two weeks</option>
            <option value="monthly">Monthly</option>
            <option value="manual">Only when I start one</option>
          </select>
        </div>
        <div className="flex items-end">
          <label className="flex items-center gap-2 text-sm text-oxford">
            <input type="checkbox" checked={f.enabled} onChange={(e) => set("enabled", e.target.checked)} />
            Scheduled scans on
          </label>
        </div>
      </div>

      <p className="rounded-lg bg-oxford/5 px-3 py-2 text-xs text-zinc-600">
        {points} points × {keywords.length} keyword{keywords.length === 1 ? "" : "s"}
        {runsPerMonth ? ` × ${runsPerMonth} runs a month ≈ $${monthly.toFixed(2)} a month` : ""} at standard-queue prices.
        A live scan costs about ${(points * PRICE.live).toFixed(3)} per keyword.
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy !== null} className={`${btn} bg-oxford text-white`}>
          {busy === "save" ? "Saving…" : config ? "Save changes" : "Create grid"}
        </button>
        {config && (
          <button type="button" onClick={remove} disabled={busy !== null} className={`${btn} text-rust hover:bg-rust/5`}>
            Delete grid
          </button>
        )}
        {status && (
          <span role="status" className={`text-sm ${status.kind === "ok" ? "text-fern" : "text-rust"}`}>
            {status.text}
          </span>
        )}
      </div>

      {config && (
        <div className="border-t border-ash/50 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-oxford">Run a scan</h3>
            <button type="button" onClick={collect} disabled={!connected || busy !== null} className={`${btn} border border-ash text-oxford`}>
              {busy === "collect" ? "Checking…" : "Check for results"}
            </button>
          </div>
          {!connected && <p className={hintCls}>DataForSEO isn&apos;t connected yet, so scans can&apos;t run. Settings are saved.</p>}
          <ul className="mt-2 divide-y divide-ash/40">
            {config.keywords.map((k) => (
              <li key={k} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="text-oxford">{k}</span>
                <span className="flex gap-2">
                  <button type="button" onClick={() => scan(k, "standard")} disabled={!connected || busy !== null} className={`${btn} border border-ash text-oxford`}>
                    {busy === `standard:${k}` ? "Queuing…" : "Queue scan"}
                  </button>
                  <button type="button" onClick={() => scan(k, "live")} disabled={!connected || busy !== null} className={`${btn} bg-rust text-white`}>
                    {busy === `live:${k}` ? "Scanning…" : "Scan now"}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </form>
  );
}
