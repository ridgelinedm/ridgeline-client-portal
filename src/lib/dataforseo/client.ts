import type { SupabaseClient } from "@supabase/supabase-js";

// Minimal DataForSEO v3 client (Phase 2). Server-only: credentials come from
// DATAFORSEO_LOGIN / DATAFORSEO_PASSWORD (the API login from the dashboard's
// "API Access" tab). Every call that DataForSEO bills is written to
// dataforseo_usage with the cost the API reported.
//
// Scheduled work uses the standard queue (task_post → tasks_ready →
// task_get), which costs less than live. Live is only for "scan now".
// Fetching results with task_get is free; only posting is charged.

const BASE = "https://api.dataforseo.com/v3/";
export const MAX_TASKS_PER_POST = 100;

export const STATUS = {
  OK: 20000,
  CREATED: 20100,
  HANDED: 40601,
  IN_QUEUE: 40602,
  NO_RESULTS: 40102,
} as const;

export type DfsTask<R = unknown> = {
  id: string;
  status_code: number;
  status_message: string;
  cost: number;
  result_count?: number;
  path?: string[];
  data?: Record<string, unknown> & { tag?: string };
  result: R[] | null;
};

export type DfsResponse<R = unknown> = {
  version?: string;
  status_code: number;
  status_message: string;
  cost: number;
  tasks_count: number;
  tasks_error: number;
  tasks: DfsTask<R>[] | null;
};

export class DataForSeoError extends Error {
  constructor(
    message: string,
    public statusCode?: number,
  ) {
    super(message);
  }
}

export function dataForSeoConfigured() {
  return Boolean(process.env.DATAFORSEO_LOGIN && process.env.DATAFORSEO_PASSWORD);
}

function authHeader() {
  const login = process.env.DATAFORSEO_LOGIN;
  const password = process.env.DATAFORSEO_PASSWORD;
  if (!login || !password) throw new DataForSeoError("DataForSEO isn't connected yet");
  return `Basic ${Buffer.from(`${login}:${password}`).toString("base64")}`;
}

// Low-level call. Throws on transport errors and envelope-level errors;
// per-task errors are left for the caller to read from tasks[].status_code.
export async function dfsFetch<R = unknown>(
  path: string,
  body?: unknown,
  fetchImpl: typeof fetch = fetch,
): Promise<DfsResponse<R>> {
  const res = await fetchImpl(BASE + path.replace(/^\/?(v3\/)?/, ""), {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: authHeader(), "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  let json: DfsResponse<R>;
  try {
    json = (await res.json()) as DfsResponse<R>;
  } catch {
    throw new DataForSeoError(`DataForSEO returned HTTP ${res.status}`, res.status);
  }
  if (!res.ok || json.status_code >= 40000) {
    throw new DataForSeoError(json.status_message || `HTTP ${res.status}`, json.status_code);
  }
  return json;
}

export type DfsAccount = { ok: true; balance: number | null } | { ok: false; error: string };

// Free connection check (appendix/user_data isn't billed): confirms the
// credentials are accepted and reads the account balance in USD.
export async function dataForSeoAccount(fetchImpl: typeof fetch = fetch): Promise<DfsAccount> {
  if (!dataForSeoConfigured()) return { ok: false, error: "DataForSEO isn't connected yet" };
  try {
    const res = await dfsFetch<{ money?: { balance?: unknown } }>(
      "appendix/user_data",
      undefined,
      (input, init) => fetchImpl(input, { ...init, signal: AbortSignal.timeout(8000) }),
    );
    const task = res.tasks?.[0];
    if (task && task.status_code >= 40000) return { ok: false, error: task.status_message };
    const balance = Number(task?.result?.[0]?.money?.balance);
    return { ok: true, balance: Number.isFinite(balance) ? balance : null };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function logUsage(
  admin: SupabaseClient,
  row: { workspace_id: string | null; endpoint: string; method: string; tasks: number; cost_usd: number },
) {
  if (!row.cost_usd && row.method !== "task_post" && row.method !== "live") return;
  await admin.from("dataforseo_usage").insert(row);
}

export function taskFailed(t: Pick<DfsTask, "status_code">) {
  return t.status_code >= 40000 && t.status_code !== STATUS.IN_QUEUE && t.status_code !== STATUS.HANDED;
}

export function taskPending(t: Pick<DfsTask, "status_code">) {
  return t.status_code === STATUS.IN_QUEUE || t.status_code === STATUS.HANDED;
}

// Chunk helper for task_post (max 100 tasks per call).
export function chunk<T>(items: T[], size = MAX_TASKS_PER_POST): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

// Run async work with a concurrency cap (live endpoints allow ~30 in flight).
export async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}
