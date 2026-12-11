import {
  addDays,
  differenceInDays,
  format,
  isValid,
  parseISO,
  subDays,
  subMonths,
  subYears,
} from "date-fns";

// Date-range model shared by the reporting page, the explorers, and the CSV
// exports. URL params: range=28d|3m|12m|all|custom, start, end (custom),
// compare=prev|yoy|none.

export const PRESETS = [
  { key: "28d", label: "28 days" },
  { key: "3m", label: "3 months" },
  { key: "12m", label: "12 months" },
  { key: "all", label: "All time" },
] as const;

export type PresetKey = (typeof PRESETS)[number]["key"] | "custom";
export type CompareMode = "prev" | "yoy" | "none";

export const COMPARE_MODES: { key: CompareMode; label: string }[] = [
  { key: "prev", label: "Previous period" },
  { key: "yoy", label: "Year over year" },
  { key: "none", label: "No comparison" },
];

export type ResolvedRange = {
  preset: PresetKey;
  start: string;
  end: string;
  days: number;
  compare: CompareMode;
  // Null when compare is "none".
  cmpStart: string | null;
  cmpEnd: string | null;
};

export type RangeParams = {
  range?: string;
  start?: string;
  end?: string;
  compare?: string;
};

const ISO = "yyyy-MM-dd";
const fmt = (d: Date) => format(d, ISO);

function validDate(s: string | undefined): s is string {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && isValid(parseISO(s));
}

// `latest` = the newest date with Search Console data (GSC runs 2–3 days
// behind, so presets end there instead of today). `earliest` = the first
// stored date, used for "All time".
export function resolveRange(
  sp: RangeParams,
  latest: string,
  earliest: string,
  defaultPreset: PresetKey = "28d",
): ResolvedRange {
  let preset: PresetKey =
    sp.range && ["28d", "3m", "12m", "all", "custom"].includes(sp.range)
      ? (sp.range as PresetKey)
      : validDate(sp.start) && validDate(sp.end)
        ? "custom"
        : defaultPreset;

  let start: string;
  let end: string;
  const latestD = parseISO(latest);

  if (preset === "custom" && validDate(sp.start) && validDate(sp.end)) {
    start = sp.start;
    end = sp.end;
    if (start > end) [start, end] = [end, start];
  } else {
    if (preset === "custom") preset = defaultPreset;
    end = latest;
    if (preset === "28d") start = fmt(subDays(latestD, 27));
    else if (preset === "3m") start = fmt(addDays(subMonths(latestD, 3), 1));
    else if (preset === "12m") start = fmt(addDays(subMonths(latestD, 12), 1));
    else start = earliest;
  }

  const days = differenceInDays(parseISO(end), parseISO(start)) + 1;

  // "All time" has nothing earlier to compare against.
  let compare: CompareMode =
    sp.compare === "yoy" || sp.compare === "none" || sp.compare === "prev"
      ? sp.compare
      : "prev";
  if (preset === "all") compare = "none";

  let cmpStart: string | null = null;
  let cmpEnd: string | null = null;
  if (compare === "prev") {
    const ce = subDays(parseISO(start), 1);
    cmpEnd = fmt(ce);
    cmpStart = fmt(subDays(ce, days - 1));
  } else if (compare === "yoy") {
    cmpStart = fmt(subYears(parseISO(start), 1));
    cmpEnd = fmt(subYears(parseISO(end), 1));
  }

  return { preset, start, end, days, compare, cmpStart, cmpEnd };
}

// Query-string params that reproduce a resolved range.
export function rangeQuery(r: ResolvedRange): Record<string, string> {
  const q: Record<string, string> = { range: r.preset };
  if (r.preset === "custom") {
    q.start = r.start;
    q.end = r.end;
  }
  if (r.compare !== "prev") q.compare = r.compare;
  return q;
}

export function compareLabel(r: ResolvedRange): string {
  if (r.compare === "none" || !r.cmpStart || !r.cmpEnd) return "";
  return r.compare === "yoy" ? "vs. same period last year" : "vs. previous period";
}

export function makeQs(params: Record<string, string | undefined | null>): string {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) u.set(k, v);
  return u.toString();
}

// Placeholder comparison window for RPCs when comparison is off (matches no
// rows, so every prior_* value comes back as 0).
export const NO_PRIOR = "1900-01-01";
