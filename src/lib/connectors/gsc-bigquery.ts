import { google, type bigquery_v2 } from "googleapis";

// Search Console bulk data export (BigQuery) connector.
//
// Reads the export tables `searchdata_site_impression` and
// `searchdata_url_impression` from the dataset configured on each workspace
// (workspaces.bq_project / bq_dataset), aggregated to one row per day (and per
// query or URL). Authenticates as a Google service account
// (GOOGLE_SERVICE_ACCOUNT_JSON) that has BigQuery Data Viewer + BigQuery Job
// User on the export project. Setup: docs/GSC-BULK-EXPORT-SETUP.md.
//
// Only search_type = 'WEB' is read, matching the Search Console API's default.
// The export's position columns are zero-based sums; consumers compute
// average position as sum / impressions + 1 (see the hub_reporting migration).

export type BqSiteDailyRow = {
  date: string;
  clicks: number;
  impressions: number;
  sum_top_position: number;
  anonymized_clicks: number;
  anonymized_impressions: number;
};

export type BqQueryDailyRow = {
  date: string;
  query: string;
  clicks: number;
  impressions: number;
  sum_top_position: number;
};

export type BqPageDailyRow = {
  date: string;
  url: string;
  clicks: number;
  impressions: number;
  sum_position: number;
};

export type BqTarget = { project: string; dataset: string };

// Project IDs: lowercase letters, digits, hyphens (optionally domain-scoped,
// "example.com:project"). Dataset IDs: letters, digits, underscores. Both are
// interpolated into SQL as identifiers, so they're validated strictly.
const PROJECT_RE = /^([a-z0-9.-]+:)?[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
const DATASET_RE = /^[A-Za-z0-9_]{1,1024}$/;

export function isValidBqTarget(t: Partial<BqTarget>): t is BqTarget {
  return !!t.project && !!t.dataset && PROJECT_RE.test(t.project) && DATASET_RE.test(t.dataset);
}

export function hasBigQueryCredentials(): boolean {
  return !!process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
}

function client(): bigquery_v2.Bigquery {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON is not set");
  let credentials: { client_email?: string; private_key?: string };
  try {
    credentials = JSON.parse(raw);
  } catch {
    throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON");
  }
  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes: ["https://www.googleapis.com/auth/bigquery"],
  });
  return google.bigquery({ version: "v2", auth });
}

function table(t: BqTarget, name: string): string {
  if (!isValidBqTarget(t)) throw new Error("invalid BigQuery project/dataset");
  return `\`${t.project}.${t.dataset}.${name}\``;
}

// Runs a parameterized query in the export's project and returns every row as
// an array of string cell values (BigQuery's REST format), following pages.
async function runQuery(
  t: BqTarget,
  sql: string,
  params: Record<string, string>,
): Promise<string[][]> {
  const bq = client();
  const projectId = t.project;
  const queryParameters = Object.entries(params).map(([name, value]) => ({
    name,
    parameterType: { type: "DATE" },
    parameterValue: { value },
  }));

  const first = await bq.jobs.query({
    projectId,
    requestBody: {
      query: sql,
      useLegacySql: false,
      parameterMode: "NAMED",
      queryParameters,
      timeoutMs: 30000,
      maxResults: 20000,
    },
  });

  const rows: string[][] = [];
  const push = (r?: bigquery_v2.Schema$TableRow[]) => {
    for (const row of r ?? []) rows.push((row.f ?? []).map((c) => (c.v == null ? "" : String(c.v))));
  };

  let complete = first.data.jobComplete;
  let pageToken = first.data.pageToken ?? undefined;
  const jobId = first.data.jobReference?.jobId;
  const location = first.data.jobReference?.location ?? undefined;
  if (complete) push(first.data.rows);

  // Poll until done, then page through results.
  while (!complete || pageToken) {
    if (!jobId) throw new Error("BigQuery query returned no job id");
    const res = await bq.jobs.getQueryResults({
      projectId,
      jobId,
      location,
      pageToken,
      timeoutMs: 30000,
      maxResults: 20000,
    });
    if (!res.data.jobComplete) continue;
    complete = true;
    push(res.data.rows);
    pageToken = res.data.pageToken ?? undefined;
  }
  return rows;
}

const n = (v: string) => (v === "" ? 0 : Number(v));

export async function fetchBqSiteDaily(t: BqTarget, start: string, end: string): Promise<BqSiteDailyRow[]> {
  const rows = await runQuery(
    t,
    `SELECT CAST(data_date AS STRING), SUM(clicks), SUM(impressions), SUM(sum_top_position),
            SUM(IF(is_anonymized_query, clicks, 0)), SUM(IF(is_anonymized_query, impressions, 0))
     FROM ${table(t, "searchdata_site_impression")}
     WHERE data_date BETWEEN @start AND @end AND search_type = 'WEB'
     GROUP BY 1`,
    { start, end },
  );
  return rows.map((r) => ({
    date: r[0],
    clicks: n(r[1]),
    impressions: n(r[2]),
    sum_top_position: n(r[3]),
    anonymized_clicks: n(r[4]),
    anonymized_impressions: n(r[5]),
  }));
}

export async function fetchBqQueryDaily(t: BqTarget, start: string, end: string): Promise<BqQueryDailyRow[]> {
  const rows = await runQuery(
    t,
    `SELECT CAST(data_date AS STRING), query, SUM(clicks), SUM(impressions), SUM(sum_top_position)
     FROM ${table(t, "searchdata_site_impression")}
     WHERE data_date BETWEEN @start AND @end AND search_type = 'WEB'
       AND NOT is_anonymized_query AND query IS NOT NULL
     GROUP BY 1, 2`,
    { start, end },
  );
  return rows.map((r) => ({
    date: r[0],
    query: r[1],
    clicks: n(r[2]),
    impressions: n(r[3]),
    sum_top_position: n(r[4]),
  }));
}

export async function fetchBqPageDaily(t: BqTarget, start: string, end: string): Promise<BqPageDailyRow[]> {
  const rows = await runQuery(
    t,
    `SELECT CAST(data_date AS STRING), url, SUM(clicks), SUM(impressions), SUM(sum_position)
     FROM ${table(t, "searchdata_url_impression")}
     WHERE data_date BETWEEN @start AND @end AND search_type = 'WEB' AND url IS NOT NULL
     GROUP BY 1, 2`,
    { start, end },
  );
  return rows.map((r) => ({
    date: r[0],
    url: r[1],
    clicks: n(r[2]),
    impressions: n(r[3]),
    sum_position: n(r[4]),
  }));
}

// First and last export dates, for the settings page's connection check and
// for sizing a history import.
export async function fetchBqDateRange(t: BqTarget): Promise<{ first: string | null; last: string | null }> {
  const rows = await runQuery(
    t,
    `SELECT CAST(MIN(data_date) AS STRING), CAST(MAX(data_date) AS STRING)
     FROM ${table(t, "searchdata_site_impression")}
     WHERE data_date BETWEEN @start AND @end`,
    // Bounded filter keeps the scan on the partition column.
    { start: "2023-01-01", end: "2099-12-31" },
  );
  return { first: rows[0]?.[0] || null, last: rows[0]?.[1] || null };
}
