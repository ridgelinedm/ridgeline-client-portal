import { createClient } from "@supabase/supabase-js";

// Service-role client. Bypasses RLS — use ONLY in server-side cron jobs and
// agency-admin paths, never in user-facing requests
// except after an explicit access check (see the file library below).
//
// Authorized importers (keep this list current; audit any addition):
//   - src/app/api/cron/refresh/route.ts   (daily refresh loop)
//   - src/app/api/admin/*                 (backfill, recompute-health, workspaces, bigquery/check,
//                                          members, email-test, local/*)
//   - src/app/admin/*                     (agency dashboard pages, client settings)
//   - src/lib/auth/admin.ts               (agencyScopedClient — gates on isAgencyAdmin first)
//   - src/lib/files.ts + src/app/api/[workspace]/files/*
//                                         (file library: Storage signing and writes, only after
//                                          resolveFilesAccess() confirms membership; mutations
//                                          other than client uploads also require isAdmin)
//   - src/lib/agreements.ts + src/app/api/[workspace]/agreements/* + src/app/[workspace]/agreements/*
//                                         (proposals/agreements: same gate; create/send/delete
//                                          require isAdmin, accept/decline/"viewed" require a
//                                          non-admin member and a non-draft row visible via RLS)
//   - src/lib/billing/server.ts + src/app/api/[workspace]/billing/*
//                                         (billing archive: same resolveFilesAccess() gate; every
//                                          write and upload requires isAdmin; PDF reads go through
//                                          RLS before the server signs a URL)
//   - src/app/api/cron/notify/route.ts    (daily client email notices; lib/notify/run.ts takes the
//                                          client as a parameter and never creates one)
//   - src/app/api/cron/local/route.ts     (daily local SEO job; lib/local/scan.ts takes the
//                                          client as a parameter and never creates one)
// (src/app/api/admin/local/* and src/app/admin/[workspace]/local are covered above.)
// Every admin path MUST gate on requireAgencyAdmin()/isAgencyAdminRequest()
// (src/lib/auth/admin.ts) BEFORE using this client; cron paths are gated by the
// CRON_SECRET bearer.
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
