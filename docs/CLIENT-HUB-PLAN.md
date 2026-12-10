# Ridgeline Client Hub: Build Plan

Written 2026-12-10. This plan turns the existing Ridgeline Client Portal (this repo) into the **Client Hub**, a sign-in-only area for Ridgeline clients at **hub.ridgelinedigitalmarketing.com**, linked from the marketing site.

The work goes in phases. Each phase gets its own branch and a pull request for Zach to review. Don't start the next phase until the current one is merged, unless Zach says to.

---

## 1. Context for the agent

### Who and what
- Ridgeline Digital Marketing is a **one-person business** (Zach Pace, Greenville, SC). Never imply a team in UI copy ("our team," "we'll have someone…"). Prefer "I," or neutral product wording.
- UI copy uses the **Oxford comma**. Avoid "X, not Y" framing, and never describe the work as easy or quick.
- The Hub replaces sharing over Google Drive and replaces **BrightLocal**. **Ahrefs stays** and keeps feeding in through its API.

### What this repo already has (read CLAUDE.md first)
- Next.js 16 App Router + React 19, Supabase (sign-in by emailed link, row-level security per workspace), and Vercel.
- Daily connectors: GSC, GA4, and Ahrefs (`src/lib/connectors/*`), and a GBP connector that's only a stub.
- Daily dimensional tables for GSC and GA4, Ahrefs tables, and the `workspace_health_daily` and `workspace_daily_series` rollups.
- A 16-month backfill (`/api/admin/backfill`, `scripts/backfill-workspace.mjs`), an agency dashboard (`/admin`), onboarding, per-workspace layouts and branding, and CSV export.
- Workspaces as of 2026-12-10: `ridgeline` (sc-domain:ridgelinedigitalmarketing.com) and `kfit`. BM Industrial still needs to be added.
- Supabase project ref `fptyhucpnjxkyjmfjiid`. Credentials are in `.env.local`. This project is on a different Supabase account from the claude.ai Supabase connector, so use the Supabase CLI or REST with `.env.local`.

### Something to sort out first
- Daily data is still arriving (`workspace_daily_series.fetched_at` was 2026-12-10 09:08 UTC). However, the GitHub Actions workflow (`.github/workflows/cron.yml`) last ran on **2026-08-05**: GitHub turns off scheduled workflows after 60 days with no repo activity. Something else is calling `/api/cron/refresh`, probably Vercel Cron, which would mean the project is now on Pro.
- **Confirm what triggers the pull** before relying on it. Then keep one trigger and document it in CLAUDE.md.
- CLAUDE.md still calls deployment "the current pain point." Check whether the Vercel deployment is healthy and update that section.

### Brand (Ridgeline design system)
- Colors: Oxford Blue `#01172F` (primary and dark surfaces), Rust `#AF4319` (accent and calls to action), Fern Green `#65743A` (positive and secondary), Ash Grey `#BAC1B8` (borders and muted surfaces).
- Font: **DM Sans** only.
- Icons: outline style with rounded caps and joins. lucide-react is fine.
- Positive and negative changes in charts: Fern for gains, Rust for losses. Use neutral greys elsewhere, and avoid a rainbow of chart colors.
- The style reference is the live marketing site, www.ridgelinedigitalmarketing.com (repo `~/Projects/Websites/RDM Clone`).

---

## 2. Architecture decisions (already made)

| Decision | Choice | Why |
|---|---|---|
| Where it lives | Separate app (this repo) on `hub.ridgelinedigitalmarketing.com` | The marketing site is a static Astro build on Cloudflare Pages. The Hub needs sign-ins, a database, storage, and scheduled jobs, so a separate app protects the marketing site. |
| Hosting | Stay on Vercel | It already works. DNS is on Cloudflare: a CNAME record `hub` pointing to `cname.vercel-dns.com`, set to **DNS only (grey cloud)**. |
| Database, sign-in, and files | Supabase (Postgres, Auth, **Storage**) | Already in use. Storage covers the file library. |
| Search data | GSC API (existing) **and** GSC bulk export to BigQuery (new) | The API covers the last 16 months, and BigQuery keeps everything from the export start date onward. |
| Local and SERP data | **DataForSEO** (Zach is setting up and funding the account) | It replaces BrightLocal and is billed per request. |
| Billing data | QuickBooks Online API (read-only) | Zach already bills through QuickBooks. |

---

## 3. Phases

### Phase 0: Foundation and rebrand (branch `hub-foundation`)
1. Confirm what triggers the daily pull (see §1). Keep one trigger, and if it's GitHub Actions, add a keep-alive so GitHub doesn't turn it off.
2. Rename the product to **Client Hub** everywhere in the UI: page titles, header, login page, and emails.
3. Restyle with the Ridgeline brand: Tailwind theme tokens for the colors above, DM Sans through `next/font`, and the Ridgeline logo in the header. Keep per-workspace branding working for any client logos.
4. Build the app shell, with left nav sections for **Overview, Reporting, Local, Files, Proposals & Agreements, and Billing**. Sections that aren't built yet show a short "coming soon" state.
5. Set up the domain:
   - Add `hub.ridgelinedigitalmarketing.com` in Vercel and write down the Cloudflare DNS record for Zach to add (or add it through the API if credentials are available).
   - In Supabase Auth, set the Site URL to `https://hub.ridgelinedigitalmarketing.com` and add it to the allowed redirect URLs, keeping localhost for development.
   - Brand the sign-in email template.
6. Marketing-site link: this lives in a **different repo** (`~/Projects/Websites/RDM Clone`, Astro). Don't edit it from here. Write down the change for Zach: a "Client Login" link in the top bar pointing to `https://hub.ridgelinedigitalmarketing.com`. He'll make it in that repo.
7. Update CLAUDE.md (deployment, cron, and product name).

**Done when:** Zach can sign in at hub.ridgelinedigitalmarketing.com, sees the Ridgeline-branded shell, and the Ridgeline workspace shows its existing data.

### Phase 1: Reporting, with Ridgeline as the reference client (branch `hub-reporting`)
1. **BigQuery connector** (`src/lib/connectors/gsc-bigquery.ts`):
   - Read the bulk export tables `searchdata_site_impression` and `searchdata_url_impression` from the dataset configured per workspace.
   - New workspace columns: `bq_project`, `bq_dataset`.
   - Authenticate with a Google service account (new env var `GOOGLE_SERVICE_ACCOUNT_JSON`) that has **BigQuery Data Viewer** and **BigQuery Job User**.
   - Find Ridgeline's export project and dataset with the BigQuery MCP tools or ask Zach. Don't guess.
2. **How the two sources combine:** use the API data (the existing tables) for dates before the BigQuery export started. Use BigQuery from its first date onward, because BigQuery includes anonymized-query totals and has no row limits. Make the switchover date visible in the UI with a small "data source" note.
3. **Reporting views:**
   - Any date range, with presets for 28 days, 3 months, 12 months, and **All time**.
   - Comparisons against the previous period and against the same period last year.
   - Monthly summary view: a table of clicks, impressions, CTR, and position by month.
   - Query and page explorers, which already exist and should be extended to the new date ranges.
   - Branded and non-branded query split, with a brand regex set per workspace.
   - Keep the Ahrefs widgets.
4. **Monthly report snapshot:** a printable and PDF-friendly page per month (`/[workspace]/reports/2026-11`) for Zach to send or present.
5. **Setup docs:** write `docs/GSC-BULK-EXPORT-SETUP.md`, a per-client checklist Zach can follow for KFit, BM Industrial, and future clients:
   - In GSC, go to Settings → Bulk data export and pick the Google Cloud project. Use a unique dataset name per property, such as `searchconsole_kfit` or `searchconsole_bmindustrial`.
   - In that Google Cloud project, give `search-console-data-export@system.gserviceaccount.com` the **BigQuery Job User** and **BigQuery Data Editor** roles.
   - Exports start the day you set them up and **don't backfill** anything earlier. The API backfill covers the previous 16 months, so set up the export as soon as a client signs on.
   - Then fill in `bq_project` and `bq_dataset` on the client's workspace (add these fields to the admin onboarding form).

**Done when:** the Ridgeline workspace shows all-time GSC history (API backfill plus BigQuery), year-over-year comparisons, a monthly table, and a printable monthly report.

### Phase 2: Local SEO, replacing BrightLocal (branches `hub-local-grid`, `hub-local-rank`, `hub-gbp`, `hub-reviews`, `hub-citations`)
**Blocked until Zach has a funded DataForSEO account.** Env vars: `DATAFORSEO_LOGIN`, `DATAFORSEO_PASSWORD` (Basic auth). At the start, check current DataForSEO pricing and give Zach an estimated monthly cost per client for the planned grid sizes, keyword counts, and schedules before running anything on a schedule.

Use the **task_post / task_get (standard queue)** endpoints for scheduled work because they cost less than "live." Use live only for an on-demand "scan now" button. Keep a `dataforseo_usage` table (cost per task from the API response) and show monthly spend in `/admin`.

Build these in order:

**2a. Local search grid** (the most important piece)
- Config per workspace or location: business name, Google place_id or CID, center lat/lng, grid size (5×5, 7×7, 9×9), radius in miles, keywords, schedule (weekly, biweekly, or monthly), and tracked competitors.
- Each grid point is one Google Maps search request (`/v3/serp/google/maps/task_post`) with `location_coordinate` = "lat,lng,zoom". In the results, record the client's rank (match on place_id or CID, and fall back to a normalized name) and the top 20 businesses.
- Tables: `local_grid_configs`, `local_grid_scans` (one per run and keyword), `local_grid_points` (scan, row, col, lat, lng, rank, top results as JSON).
- Metrics per scan:
  - **ARP:** average rank where the business was found.
  - **ATRP:** average rank where not found counts as 21.
  - **SoLV:** share of points ranking in the top 3.
  - Found percentage.
- UI:
  - A map heatmap with each point colored by rank, Fern for ranks 1–3 shading to Rust for 11+ or not found. Use MapLibre GL with a tile provider whose free tier allows this use (for example MapTiler). Don't use the public OSM tile servers in production.
  - Click a point to see the full top-20 list there.
  - Compare scans side by side or with a date slider.
  - A competitor table showing each competitor's ARP and SoLV on the same grid.

**2b. Local rank tracker**
- Daily or weekly tracking of keyword plus location in Google organic results (`/v3/serp/google/organic/task_post`) and the local pack/Maps results. Locations use `location_name` or coordinates.
- Track rank over time, with best and current rank, and the URL that ranks.
- Show SERP features where available, including AI Overview presence and whether the client is cited in it.

**2c. Business Profile audit**
- Pull profile data for the client and competitors (DataForSEO Business Data API: `my_business_info`).
- Data: categories (primary and secondary), description, hours, attributes, photo count, rating and review count, website, phone, and posts or updates if available.
- Audit checklist with pass, warn, and fail, compared against the top 3 competitors from the grid. Example checks: whether the primary category matches the leaders, review count against the competitor median, and missing hours or attributes.
- Save a snapshot each month and show changes, such as a category changed or a description edited.
- The repo's GBP connector (owner-level Business Profile API) is still a stub. Leave it for now. If Google approves API access later, it can add first-party insights (calls, direction requests).

**2d. Reviews**
- Pull Google reviews regularly (`/v3/business_data/google/reviews/task_post`) for the client and tracked competitors.
- Show review count and average rating over time, and how often new reviews come in (per month) against competitors.
- Review feed: rating, text, date, whether the owner replied, and filters.
- Optional later: email alerts for new reviews of 3 stars or fewer.

**2e. Citations**
This is the hardest BrightLocal feature to reproduce, because DataForSEO has no ready-made citation tracker. Start with a **short research spike** and write up what you find before building.
- A likely approach: keep a curated list of about 40–60 directories (Yelp, BBB, Apple Maps, Bing Places, Facebook, Yellow Pages, Nextdoor, Angi, and others for the client's industry). For each, run a targeted search through DataForSEO organic SERP (`site:yelp.com "Business Name" City`) and use DataForSEO's on-page/content API to fetch the listing page and pull out the name, address, and phone.
- Score each listing as found and correct, found with wrong NAP, or not found.
- Show a citation table with the NAP mismatches highlighted, and a "to do" list.
- Store results so they can be compared over time. Run monthly at most, to keep costs down.

**Done when:** Ridgeline (Greenville, SC) has a working grid with weekly scans and competitors, plus rank tracking, a GBP audit, reviews, and a first citation report, covering the BrightLocal reports Zach uses. KFit and BM Industrial set up the same way.

### Phase 3: Files, proposals, and agreements (branches `hub-files`, `hub-agreements`)
**Files:**
- A Supabase Storage bucket `client-files`, **private**, with storage policies keyed on workspace membership. Downloads use short-lived signed URLs.
- Folders per workspace (folder table plus file table: name, size, mime type, uploaded_by, created_at, and a version number). Upload by drag and drop, with preview for PDFs and images, and download.
- **Link items**: Google Docs, Sheets, Slides, Looker Studio, or any URL, saved with a title, icon, and folder. Docs and Sheets stay in Google: the Hub organizes them and doesn't edit them.
- Zach (admin) can upload, rename, move, and delete. Clients can view and download, and optionally upload to an "Uploads from you" folder (a per-workspace setting).
- An activity log covering uploads, views, and downloads.

**Proposals & Agreements:**
- Document records: kind (proposal, agreement, or SOW), title, file (PDF in storage), status (draft, sent, viewed, accepted, or declined), and the date sent.
- "Viewed" is recorded the first time a client member opens it.
- **Accept** flow: the client types their full name and checks "I agree." Store the name, user id, email, timestamp, IP, user agent, and a SHA-256 hash of the exact PDF accepted.
- After acceptance, email a confirmation to both sides through **Resend** (Zach already uses Resend on the marketing site, so ask him for a key or a sending domain for the Hub).
- This counts as a simple click-to-accept signature. Note in the UI or docs that anything needing a formal e-signature should still go through a dedicated signing service.
- Admin can see what's waiting on each client.

**Done when:** Zach can share files, links, and a proposal with a client, and the client can open, download, and accept it, with the acceptance recorded.

### Phase 4: Billing (branch `hub-billing`)
- QuickBooks Online OAuth 2.0 app with read-only use of the **Invoice**, **Customer**, and **Payment** entities. Store the refresh token server-side (a table only the server key can read).
- Map each workspace to a QuickBooks customer (`qbo_customer_id`, chosen from a customer picker in admin).
- Sync daily, plus a "refresh" button. Show invoices (number, date, due date, amount, balance, and status: paid, open, or overdue), a payments list, and the total currently owed.
- A **Pay** button using the invoice's QuickBooks online payment link (`InvoiceLink` when online payments are on for the invoice).
- Download an invoice PDF through the QuickBooks API, served through a route that checks sign-in first.

**Done when:** a client sees their invoices and balance and can pay an open invoice through QuickBooks.

### Phase 5: Polish
- Overview page: one summary per client combining search trend, grid SoLV, review trend, open invoices, and items waiting on the client.
- Email notifications (Resend): new file shared, proposal sent, invoice due, and monthly report ready.
- Admin: client onboarding checklist (GSC access, bulk export, GA4, Ahrefs domain, grid config, and QuickBooks customer).
- Accessibility pass, a mobile pass (Zach checks on his phone), and empty states.

---

## 4. Security rules (non-negotiable)
- Every new table has row-level security turned on. Client-readable tables get a membership-based policy. Server-only tables (tokens, usage, raw API payloads) get **no policy** and are read only with the server key.
- Follow the existing gate pattern in CLAUDE.md: `requireAgencyAdmin()` for admin pages and `isAgencyAdminRequest()` for admin API routes. Add any new importers of the server key to the authorized-importer list in `src/lib/supabase/admin.ts`.
- Secrets live only in Vercel environment variables and `.env.local`, never in the repo. Add new variable names (without values) to `.env.example`.
- Storage downloads use signed URLs that expire within minutes. Never use public buckets.

## 5. New env vars (add to `.env.example` as each phase needs them)
`GOOGLE_SERVICE_ACCOUNT_JSON`, `DATAFORSEO_LOGIN`, `DATAFORSEO_PASSWORD`, `MAPTILER_KEY` (or chosen tile provider), `RESEND_API_KEY`, `HUB_FROM_EMAIL`, `QBO_CLIENT_ID`, `QBO_CLIENT_SECRET`, `QBO_REDIRECT_URI`, `QBO_ENVIRONMENT`.

## 6. Waiting on Zach
- [ ] Fund a DataForSEO account and add credentials to `.env.local` and Vercel (blocks Phase 2).
- [ ] Set up GSC bulk export for KFit and BM Industrial (follow `docs/GSC-BULK-EXPORT-SETUP.md` once Phase 1 writes it).
- [ ] Add the `hub` DNS record in Cloudflare (Phase 0 provides the exact value).
- [ ] Add the "Client Login" link on the marketing site (RDM Clone repo).
- [ ] Resend key or sending domain for Hub emails (Phase 3).
- [ ] Create the QuickBooks developer app, or approve creating it (Phase 4).

## 7. How to work
- One branch per phase (or sub-phase in Phase 2), with a PR to `main`. Zach reviews before merge.
- Database migrations go in `supabase/migrations/` with timestamped names, matching the existing pattern.
- Before writing non-trivial Next.js code, check `node_modules/next/dist/docs/` (Next 16 differs from older versions; see CLAUDE.md).
- Keep CLAUDE.md current as the architecture changes.
