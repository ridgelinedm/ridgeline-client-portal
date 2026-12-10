# Search Console bulk export: per-client setup

The Search Console API only reaches back 16 months and caps how many rows it
returns. The **bulk data export** writes every day's full data into BigQuery,
including totals for anonymized queries, and keeps it for as long as you
like. The Hub copies it in daily and uses it from each client's first export
date onward. Before that date it uses the API data it has already stored.

**Exports start the day you turn them on and never backfill earlier dates.**
Set one up as soon as a client signs on.

## One-time: the Hub's service account

Do this once. Every client export can use the same Google Cloud project, or
each client can have their own.

1. In Google Cloud console, pick (or create) the project the exports will land
   in, e.g. `ridgeline-gsc-export`. Enable the **BigQuery API** if it isn't on.
2. IAM & Admin → Service Accounts → **Create service account**, e.g.
   `client-hub-reader`. Skip the optional role steps.
3. IAM & Admin → IAM → **Grant access** to that service account's email, with
   both roles:
   - **BigQuery Data Viewer**
   - **BigQuery Job User**
   (If a client's export lives in a different project, grant the same two roles
   in that project too.)
4. Service account → Keys → **Add key → JSON**. A file downloads.
5. Add it to Vercel as `GOOGLE_SERVICE_ACCOUNT_JSON` (Production), pasting the
   whole file contents as the value. Put the same value in `.env.local` for
   local development, on one line. Then redeploy.

## Per client

1. **Search Console** → the client's property → Settings → **Bulk data
   export**.
2. Enter the Google Cloud project ID (e.g. `ridgeline-gsc-export`).
3. Set a **dataset name unique to this property**, e.g.
   `searchconsole_ridgeline`, `searchconsole_kfit`, or
   `searchconsole_bmindustrial`. If two properties share a dataset, their
   data mixes together.
4. Pick a dataset location (US is fine) and continue. Search Console checks
   that it can write to the project.
5. In that Google Cloud project, IAM → **Grant access** to
   `search-console-data-export@system.gserviceaccount.com` with:
   - **BigQuery Job User**
   - **BigQuery Data Editor**
   Search Console usually prompts for this. If setup reports a permissions
   error, this is the fix.
6. In the Hub: **Agency → the client → Client settings**. Fill in the project
   ID and dataset, and save. New clients can enter these on the onboarding
   form instead.
7. The first export usually lands within a day or two. Then, on Client
   settings, click **Check connection**. It shows the first and last export
   dates. Click **Import export history** once to copy everything exported so
   far. After that, the daily refresh keeps it current.

## What changes in the Hub

- Reporting, the explorers, and monthly reports switch to export data from
  the first export date onward. A note under each report shows the
  switchover date.
- Totals for those dates include clicks on anonymized queries. In the API
  data these were partly missing from query-level views.
- Query and page lists from those dates have no row limit.

## Status (keep current)

| Client | Export project | Dataset | Export started | Hub settings saved |
|---|---|---|---|---|
| Ridgeline | not confirmed | not confirmed | not confirmed | no |
| KFit | – | – | not set up | no |
| BM Industrial | – | – | not set up | no |
