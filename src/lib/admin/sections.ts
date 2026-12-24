// Anchor ids for Client settings sections, shared by the form (client) and
// the setup checklist (server). "Data sources" → "data-sources".
export function sectionId(title: string) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

// A data source counts as arriving if its newest row is at most 5 days old.
export function isFresh(row: { date: string } | null) {
  return Boolean(row && Date.now() - Date.parse(row.date) < 5 * 86400000);
}
