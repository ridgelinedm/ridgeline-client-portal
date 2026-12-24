// Pure decisions for the client email notices (no I/O, tested in plan.test.ts).

export type MonthTotals = { month: string; clicks: number; impressions: number; partial: boolean };

// The month whose report should be announced on `today` (yyyy-MM-dd, UTC):
// the previous calendar month, once its data is complete, during the first
// 15 days of the month. Later than that the notice would be stale, so it is
// skipped. Returns null when nothing is due.
export function reportMonthDue(today: string, months: MonthTotals[], alreadySent: Set<string>): MonthTotals | null {
  const [y, m, d] = today.split("-").map(Number);
  if (d > 15) return null;
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  if (alreadySent.has(prev)) return null;
  const row = months.find((r) => r.month === prev);
  if (!row || row.partial) return null;
  return row;
}

// Percent change, or null when there is no usable base.
export function pctChange(now: number, before: number | undefined): number | null {
  if (before === undefined || before <= 0) return null;
  return ((now - before) / before) * 100;
}

// The activity window for a digest: from where the last digest of this kind
// stopped, but never more than `maxHours` back (so a client added later, or a
// long gap, doesn't get a pile of old files).
export function digestWindowStart(now: Date, lastEnd: string | null, maxHours = 72): Date {
  const floor = new Date(now.getTime() - maxHours * 3600_000);
  if (!lastEnd) return new Date(now.getTime() - 24 * 3600_000);
  const last = new Date(lastEnd);
  return last > floor ? last : floor;
}

export type Activity = {
  item_id: string | null;
  item_name: string;
  action: string;
  is_agency: boolean;
  created_at: string;
};

export type DigestLine = { item_id: string; name: string; isNewVersion: boolean; isLink: boolean };

// Collapses activity into one line per item (latest name wins; a new upload
// and a later version of the same item count once, as new). Only
// upload/new_version/link_add from the given side, and only items that still
// exist.
export function digestLines(rows: Activity[], fromAgency: boolean, existing: Set<string>): DigestLine[] {
  const byItem = new Map<string, DigestLine>();
  const sorted = [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at));
  for (const r of sorted) {
    if (r.is_agency !== fromAgency || !r.item_id || !existing.has(r.item_id)) continue;
    if (!["upload", "new_version", "link_add"].includes(r.action)) continue;
    const prev = byItem.get(r.item_id);
    byItem.set(r.item_id, {
      item_id: r.item_id,
      name: r.item_name,
      isLink: r.action === "link_add" || (prev?.isLink ?? false),
      isNewVersion: prev ? prev.isNewVersion && r.action === "new_version" : r.action === "new_version",
    });
  }
  return [...byItem.values()];
}
