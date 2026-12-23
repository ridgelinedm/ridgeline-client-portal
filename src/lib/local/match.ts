// Matching a business in Maps results (Phase 2a). Prefer the Google place_id
// or CID; fall back to a normalized name when neither is configured or the
// result is missing both.

export type BusinessRef = {
  name: string;
  place_id?: string | null;
  cid?: string | null;
};

export type ResultRef = {
  title?: string | null;
  place_id?: string | null;
  cid?: string | null;
};

const SUFFIXES = new Set([
  "llc", "inc", "incorporated", "co", "company", "corp", "corporation", "ltd", "pllc", "pc", "lp", "llp",
]);

export function normalizeName(name: string): string {
  const words = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  while (words.length > 1 && SUFFIXES.has(words[words.length - 1])) words.pop();
  if (words.length > 1 && words[0] === "the") words.shift();
  return words.join(" ");
}

export function isSameBusiness(target: BusinessRef, item: ResultRef): boolean {
  if (target.place_id && item.place_id) return target.place_id === item.place_id;
  if (target.cid && item.cid) return String(target.cid) === String(item.cid);
  if (!item.title || !target.name) return false;
  return normalizeName(target.name) === normalizeName(item.title);
}

// A stable key for grouping a competitor across grid points.
export function businessKey(item: ResultRef): string {
  if (item.place_id) return `p:${item.place_id}`;
  if (item.cid) return `c:${item.cid}`;
  return `n:${normalizeName(item.title ?? "")}`;
}
