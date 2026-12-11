// Date helpers for driving /api/admin/backfill one calendar month at a time
// (shared by the onboarding form, client settings, and mirrored by
// scripts/backfill-workspace.mjs).

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addMonths(d: Date, n: number): Date {
  const c = new Date(d);
  c.setUTCMonth(c.getUTCMonth() + n);
  return c;
}

export function addDays(d: Date, n: number): Date {
  const c = new Date(d);
  c.setUTCDate(c.getUTCDate() + n);
  return c;
}

// Split [start, end] into adjacent calendar-month windows (mirrors
// scripts/backfill-workspace.mjs so the onboarding UI and the script behave the
// same against /api/admin/backfill).
export function monthlyWindows(
  startIso: string,
  endIso: string,
): { start: string; end: string }[] {
  const start = new Date(`${startIso}T00:00:00Z`);
  const end = new Date(`${endIso}T00:00:00Z`);
  const out: { start: string; end: string }[] = [];
  let cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
  while (cursor <= end) {
    const next = addMonths(cursor, 1);
    const winStart = cursor < start ? start : cursor;
    const winEnd = addDays(next, -1) > end ? end : addDays(next, -1);
    out.push({ start: isoDate(winStart), end: isoDate(winEnd) });
    cursor = next;
  }
  return out;
}
