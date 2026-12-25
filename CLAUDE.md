# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

<!-- BEGIN:nextjs-agent-rules -->
## This is NOT the Next.js you know

This repo uses Next.js 16 (App Router, React 19). It has breaking changes from older Next.js versions — APIs, conventions, and file structure may all differ from your training data. Before writing non-trivial Next.js code, consult `node_modules/next/dist/docs/` for the actual current API. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## What this is

Ridgeline **Client Hub** (formerly "Client Portal"): the sign-in area for Ridgeline Digital Marketing's clients at **https://hub.ridgelinedigitalmarketing.com**, linked from the marketing site. Each client (workspace) sees their own search metrics, pulled daily from Google Search Console, GA4, and Ahrefs. Local SEO, files, proposals and agreements, and billing are being added in phases: the roadmap is `docs/CLIENT-HUB-PLAN.md`. Clients sign in by emailed link (Supabase Auth) and only see their own workspace's data, enforced by Postgres RLS.

Repo on GitHub: `ridgelinedm/ridgeline-client-portal` (the repo name predates the rename). Deploys to Vercel from `main`.

**UI copy rules**: Ridgeline is a one-person business, so never imply a team ("our team", "we'll have someone…"); prefer "I" or neutral product wording. Use the Oxford comma. Avoid "X, not Y" framing, and never call the work easy or quick.

## Stack

- **Framework**: Next.js 16 App Router, React 19
- **Auth + DB**: Supabase (`@supabase/ssr`, `@supabase/supabase-js`)
- **Connectors**: `googleapis` (GSC + GA4), raw `fetch` (Ahrefs)
- **Validation**: zod
- **UI**: Tailwind 4 (PostCSS plugin), recharts, lucide-react, DM Sans via `next/font`
- **Scheduling**: Vercel Cron

## Commands

```bash
npm run dev    # next dev on :3000
npm run build  # next build
npm run start  # serve prod build locally
npm run lint   # eslint via eslint-config-next
```

## Architecture, the non-obvious parts

**Three concepts to keep in your head**: `workspaces` (one per client), `workspace_members` (user ↔ workspace with role `admin` or `client`), and `metric_snapshots` (the daily fact table). RLS in Supabase scopes every read to the workspaces the current user is a member of.

**Cron-driven refresh, not on-demand fetching.** `/api/cron/refresh` (in `src/app/api/cron/refresh/route.ts`) is invoked by Vercel Cron daily at 09:00 UTC (configured in `vercel.json`). It loops over all workspaces, pulls the last ~7 days from each enabled connector, and upserts rows into `metric_snapshots` keyed by `(workspace_id, source, metric_date, metric_key, dimensions_hash)`. The dashboard reads from this table; it never calls Google/Ahrefs APIs in the request path. Auth on this endpoint is `Authorization: Bearer ${CRON_SECRET}` — Vercel injects it automatically when calling the cron.

**Connector credentialing model**:
- **GSC + GA4**: a single agency-wide Google OAuth refresh token (`GOOGLE_REFRESH_TOKEN`) authorizes access to every client's GSC property and GA4 property. The client mapping lives in `workspaces.gsc_property` / `workspaces.ga4_property_id` per row. Connector code in `src/lib/connectors/gsc.ts` and `ga4.ts`.
- **Ahrefs**: single API key (`AHREFS_API_KEY`) for all domains; per-workspace mapping via `workspaces.ahrefs_domain`. Code in `src/lib/connectors/ahrefs.ts`.
- **GSC bulk export (BigQuery)**: a Google service account (`GOOGLE_SERVICE_ACCOUNT_JSON`) reads each workspace's export dataset (`workspaces.bq_project` / `bq_dataset`). Code in `src/lib/connectors/gsc-bigquery.ts`; `pullGscBigQuery` (in `src/lib/jobs/pulls.ts`) runs in the cron and `/api/admin/backfill` (`sources: ["bigquery"]` for a history import), and is a no-op when the workspace or the env var isn't set. Setup: `docs/GSC-BULK-EXPORT-SETUP.md`.
- **GBP (Google Business Profile)**: stubbed, awaiting API access approval.

**API + BigQuery switchover.** BigQuery rows land in `gsc_bq_site_daily`, `gsc_bq_query_daily`, and `gsc_bq_page_daily`. Readers never touch those or the API tables directly for GSC reporting; they go through the unified layer, which uses API data before a workspace's first BigQuery date (`gsc_bq_coverage`) and BigQuery from then on: views `gsc_query_daily_unified` and `gsc_page_daily_unified` (and `page_metrics_daily`, which now reads the latter), and RPCs `gsc_site_daily` (daily totals + source), `gsc_brand_split`, and `gsc_queries_agg` (now with `p_brand`/`p_brand_regex`). Export positions are zero-based sums, so average position = sum / impressions + 1. `workspaces.brand_regex` is a case-insensitive Postgres regex (`~*`), validated on save via `is_valid_regex()`.

**Reporting views.** `/[workspace]/reporting` (summary: presets 28 days / 3 months / 12 months / All time / custom, compare to previous period or year over year, KPI cards, trend chart, monthly table, brand split, data-source note), `/[workspace]/explore/{queries,pages}` (same range model), `/[workspace]/reports` and `/[workspace]/reports/YYYY-MM` (printable monthly report; the shell hides itself in print via `[data-shell-chrome]`). The range model is `src/lib/reporting/range.ts` (presets end on the latest stored GSC date); loaders are in `src/lib/reporting/data.ts`. Per-client settings are at `/admin/[workspace]/settings`: a setup checklist computed from what is configured and actually arriving (`SetupChecklist`), People (invite, resend a sign-in link, or remove a client user via `/api/admin/members`; only role `client` rows are touched, and existing users are added without a new invite), then sources, export, brand pattern, and logo (`PATCH /api/admin/workspaces`). The client Overview shows a "waiting on you" note for sent agreements and a first-visit welcome that a client closes once (stored in their own `user_metadata.hub_welcome_dismissed`; admins preview it with `?welcome=1`). Every metric name shows a short plain-language description on hover, focus, or tap: `<MetricTip term=…>` (`src/components/MetricTip.tsx`, fixed-position so table cards can't clip it, hidden in print) with the wording in `src/lib/glossary.ts`, written at about a third-grade reading level; add a glossary entry for any new metric. Muted text uses `zinc-500` or darker (axe AA), and `rust-300` is Rust for small text on Oxford.

**Files (Phase 3a).** Private Storage bucket `client-files`, objects at `<workspace_id>/<item_id>/v<n>-<name>`. Tables `file_folders` (one level; `is_client_uploads` marks "Uploads from you"), `file_items` (kind `file` or `link`), `file_versions`, and `file_activity` (RLS on, no policy: server only). Helpers in `src/lib/files.ts`; every route calls `resolveFilesAccess()` first, then uses the service-role client for signing and writes. Uploads go browser → Storage via a one-time signed upload URL (`/api/[workspace]/files/upload-url`), then `POST /api/[workspace]/files` records them after reading the object's real size/type from Storage. Downloads redirect to signed URLs that expire in 120s (`/files/[id]/download`; `?inline=1` only for PDFs and raster images). Admins manage everything; clients read, and upload only into the uploads folder when `workspaces.client_uploads_enabled` is on (toggle in Client settings). A same-name upload in the same folder becomes a new version.

**Proposals & Agreements (Phase 3b).** Private bucket `agreements` (PDF only, 25 MB, **no storage policies**: server-only). Tables `agreements` (status draft → sent → viewed → accepted/declined; clients see non-drafts via RLS) and `agreement_acceptances` (one per document: typed full name, user, email, time, IP, user agent, `pdf_sha256`). At upload the server checks the `%PDF-` header and stores the SHA-256; at acceptance it re-hashes the stored PDF and refuses if it changed. "Viewed" is set the first time a non-admin member opens the detail page. Admins can't accept on a client's behalf. Accepted documents can't be deleted. Emails go through Resend (`src/lib/agreements.ts` → `sendEmail`) and are a silent no-op until `RESEND_API_KEY` and `HUB_EMAIL_FROM` are set. Cross-client overview: `/admin/agreements`.

**Billing archive (Phase 4, manual for now).** `/[workspace]/billing` lists a client's invoices (status open, paid, or void; "overdue" and "partly paid" are derived in `invoiceState`) and payments, with summary cards and invoice PDFs. Tables `billing_invoices` (unique per workspace and number) and `billing_payments` (unique per workspace, date, amount, and reference, so re-imports don't duplicate); clients read their own rows via RLS, all writes go through `/api/[workspace]/billing/*` (admin only, after `resolveFilesAccess()`). PDFs are in the private `billing` bucket (no storage policies) at `<workspace_id>/<invoice_id>/<uuid>.pdf`, uploaded through a signed upload URL and checked for a `%PDF-` header; downloads are 120-second signed URLs. Admins fill it by hand, by importing a CSV (`src/lib/billing/parse.ts` reads QuickBooks report exports such as Transaction List by Customer, or the built-in template; parsed and previewed in the browser, re-validated on the server), and by uploading PDFs matched to invoices by the number in the file name. `source`/`external_id` columns are there so a later QuickBooks API sync can update the same rows.

**Client email notices (Phase 5).** `/api/cron/notify` (11:00 UTC, `CRON_SECRET`) runs `src/lib/notify/run.ts` (pure decisions in `plan.ts`, tested): a "report ready" email to a client's users for last month (days 1–15, once the month has every day of GSC data), a morning digest to the client of files and links the agency added since the last digest (from `file_activity`, at most 72 hours back), and a digest to the agency of files the client uploaded. Client emails respect `workspaces.notify_clients` (Client settings → Client emails, on by default; there are no emails while a workspace has no client users). Each notice sent is a row in `hub_notices` (server only, unique per workspace, kind, and period), inserted before sending so a re-run never sends twice, and removed if the send fails. `?dry=1` lists what would be sent; `?preview=<slug>` sends that client's emails to the agency address only, marked [Preview], and records nothing. Links use `HUB_PUBLIC_URL` (defaults to the hub domain); `HUB_REPLY_TO` optionally sets a reply-to on every Hub email. Agreement emails are separate and unaffected by the toggle.

**Local search grid (Phase 2a).** Tables `local_grid_configs` (business, centre, 5/7/9 grid, radius, keywords, schedule, tracked competitors), `local_grid_scans` (one per run and keyword, with ARP/ATRP/SoLV/found and `competitor_metrics`), and `local_grid_points` (rank plus the top 20 at each point). Clients read configs and **complete** scans and points via RLS, but `local_grid_scans.cost_usd` and `error` are withheld by column-level grants (DataForSEO spend is admin-only: load them with `loadScans(..., { withCost: true })` through the service role, and grant any new client-visible column explicitly); `dataforseo_tasks` and `dataforseo_usage` are server-only (RLS on, no policy). DataForSEO client in `src/lib/dataforseo/` (`client.ts` is Basic auth plus the envelope and usage log, `maps.ts` builds Maps tasks and parses results); the scan engine is `src/lib/local/scan.ts` (takes the service-role client as a parameter): scheduled scans use the standard queue (`task_post` with one task per grid point, then `tasks_ready`/`task_get` in `collectGridResults`), and "Scan now" uses `live/advanced` (about 3x the cost). The daily `/api/cron/local` (10:00 UTC) collects results, then starts due scans, and is a no-op until `DATAFORSEO_LOGIN`/`DATAFORSEO_PASSWORD` are set. Grid math and metrics are pure modules (`geo.ts`, `metrics.ts`, `match.ts`, `competitors.ts`) with tests (`npm test`, node:test via tsx, including a DataForSEO fixture). Pages: `/[workspace]/local` (street map by default: `LocalMap`, MapLibre GL over OpenFreeMap's free vector tiles, no key, commercial use allowed, attribution added by MapLibre, loaded with `next/dynamic` `ssr: false`; a Map/Grid toggle keeps the SVG grid for keyboard use and as the fallback if tiles fail; compare scans, trend, competitor table; admins can add `?sample=1` for in-memory sample data) and `/admin/[workspace]/local` (setup, cost estimate, queue or live scans, check for results, spend). Citation tracking research: `docs/CITATIONS-RESEARCH.md`.

**RLS bypass for the cron job + agency admin.** The cron and agency-admin paths use `SUPABASE_SERVICE_ROLE_KEY` (via `src/lib/supabase/admin.ts`) to read across all workspaces regardless of who initiated the request. RLS is **not** widened for admins — cross-workspace reads go through the service-role client *after* a hard gate. Every agency-admin path MUST gate before using the admin client: pages (`src/app/admin/*`) call `requireAgencyAdmin()`, JSON routes (`src/app/api/admin/*`) call `isAgencyAdminRequest()` (accepts an admin session OR the `CRON_SECRET` bearer) — both in `src/lib/auth/admin.ts`. Cron paths (`/api/cron/*`) are gated by `CRON_SECRET`. This key must never reach the browser. Audit any new code path touching the admin client (the authorized-importer list is in `src/lib/supabase/admin.ts`).

**Brand + shell.** Theme tokens live in `src/app/globals.css`: `oxford` `#01172F`, `rust` `#AF4319`, `fern` `#65743A`, `ash` `#BAC1B8` (use `bg-oxford`, `text-rust`, etc. in new code; literal values for charts are in `src/lib/brand.ts`). The default `zinc`/`emerald`/`red` palettes are **remapped** onto brand scales (zinc = Oxford-tinted neutrals, emerald = Fern, red = Rust), so older pages pick up the brand without class rewrites. The app is light-only: `dark:` utilities are bound to a `.dark` class that is never set. Charts use Oxford for lines, Fern for gains, and Rust for losses; a client's `primary_color` is only used for their logo swatch. Every signed-in page renders inside `AppShell` (`src/components/shell/`): an Oxford sidebar with the Ridgeline logo, the client's badge (their `logo_url` or swatch), and the nav defined in `src/lib/nav.ts`. `src/app/[workspace]/layout.tsx` wraps client pages (Overview, Reporting → Queries/Pages, Local, Files, Proposals & Agreements, and Billing); `src/app/admin/layout.tsx` wraps the agency pages.

**Sign-in.** `/login` sends an email link with `shouldCreateUser: false` (only invited users can sign in; invites come from `/api/admin/workspaces`). Two landing routes: `/auth/confirm` (token-hash `verifyOtp`, used by the branded templates in `supabase/templates/`, works on any device, and is the only route that handles invites) and `/auth/callback` (PKCE `?code=`, used by Supabase's default templates). `/auth/signout` is POST-only.

**Routing**: App Router. `src/app/layout.tsx` → `page.tsx` (workspace list or redirect to default) → `src/app/[workspace]/page.tsx` (dashboard). Workspace page exports `dynamic = "force-dynamic"` — do not try to statically generate it; data is per-user and lives behind RLS. Public routes (allowed without auth) live in `src/proxy.ts` (Next.js 16 renamed `middleware` → `proxy`): `/login`, `/auth/*`, `/api/cron/*`, `/api/admin/*`, `/api/auth/*`. (`/api/admin/*` is past the proxy but self-gated by `isAgencyAdminRequest()`; the `/admin/*` *pages* stay behind proxy auth.)

## Deployment

Live and healthy on Vercel (Hobby plan), auto-deploying from `main`. Production domain `hub.ridgelinedigitalmarketing.com`, live once the steps in `docs/HUB-DOMAIN-SETUP.md` are done (CNAME `hub` → Vercel on Cloudflare, DNS only); `ridgeline-client-portal.vercel.app` keeps working.

1. **Daily refresh is driven by Vercel Cron**, from the `crons` block in `vercel.json` (09:00 UTC; Hobby runs each cron job at most once a day, landing somewhere in the scheduled hour). Vercel sends `Authorization: Bearer ${CRON_SECRET}` automatically. The route logs `[cron/refresh] triggered by <user-agent>`, so the Vercel function logs confirm the caller. This is the only scheduler for the refresh (the other cron entries are `/api/cron/local` at 10:00 UTC, the Local SEO job, and `/api/cron/notify` at 11:00 UTC, the client email notices): `.github/workflows/cron.yml` used to be one, but GitHub disabled its schedule after 60 days of repo inactivity (last run 2026-08-05) and it's now `workflow_dispatch` only, for forcing a refresh by hand. Don't add a second schedule: it would double-pull.
2. **What the cron does**: loops all workspaces in-process (`src/lib/jobs/pulls.ts`), re-pulling a rolling 7-day window (upserts are idempotent, so a missed day self-heals), then writes the `workspace_daily_series` grid rollup and `workspace_health_daily`. It's a single sequential loop under a 60s budget (`maxDuration = 60`), fine for a handful of clients. Per-workspace fan-out is the scaling path if the client count grows.
3. **Env vars** must all be set in Vercel (Production). Missing `CRON_SECRET` → cron 401. Missing `SUPABASE_SERVICE_ROLE_KEY` → cron 500. Missing Google vars → connectors fail per workspace, with no build error. Preview env vars are not set.
4. **`SUPABASE_SERVICE_ROLE_KEY` is server-only**, read only via `src/lib/supabase/admin.ts` (see its authorized-importer list).
5. **Google refresh token** (`GOOGLE_REFRESH_TOKEN`) is long-lived but can be revoked. There's no retry/recovery or alerting in the cron path, so failures are silent.
6. **No build-time env access** is required, so `next build` shouldn't fail on missing secrets. If it does, something reads `process.env.*` at module top level.

`next.config.ts` is empty. No edge runtime declarations anywhere.

## Env vars

From `.env.example`:
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` — browser-safe
- `SUPABASE_SERVICE_ROLE_KEY` — **server-only**, RLS bypass
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `GOOGLE_REFRESH_TOKEN` — agency-wide Google auth
- `AHREFS_API_KEY` — agency-wide
- `CRON_SECRET` — Bearer token for cron endpoint auth
- `GOOGLE_SERVICE_ACCOUNT_JSON` — service-account key for the GSC bulk export (optional)

## Supabase

Migrations live in `supabase/`. Core: `workspaces`, `workspace_members`, legacy `metric_snapshots`. Dimensional fact tables (per phase): `gsc_{query,page,query_page,device,country}_daily`, `ga4_{page,source,device}_daily`, `ahrefs_{domain_daily,organic_keywords,top_pages}`. Rollups: `workspace_health_daily` (overview) and `workspace_daily_series` (all-clients grid sparklines). Agency-pivot tables: `agency_admins`, `workspace_favorites`, `workspace_layouts`, `backfill_jobs`, plus `workspaces.tags`. Every table has RLS; each dimensional/rollup table uses a composite natural-key PK so the cron upserts are idempotent. `backfill_jobs` has RLS enabled with no policy (service-role only).
