import Link from "next/link";
import {
  COMPARE_MODES,
  PRESETS,
  makeQs,
  type ResolvedRange,
} from "@/lib/reporting/range";

const seg = "rounded-md px-2.5 py-1 text-xs font-medium";
const on = "bg-oxford text-white";
const off = "text-zinc-600 hover:text-oxford";

// Preset, custom-date, and comparison controls. Server-rendered links plus a
// plain GET form, so it works without client JS. `keep` carries other params
// (search, brand, metric…) across range changes.
export function RangeControls({
  basePath,
  range,
  keep = {},
}: {
  basePath: string;
  range: ResolvedRange;
  keep?: Record<string, string | undefined>;
}) {
  const href = (p: Record<string, string | undefined>) => `${basePath}?${makeQs({ ...keep, ...p })}`;
  const cmpParam = range.compare === "prev" ? undefined : range.compare;
  const custom =
    range.preset === "custom" ? { range: "custom", start: range.start, end: range.end } : { range: range.preset };

  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <div className="flex rounded-lg border border-ash bg-white p-0.5">
        {PRESETS.map((p) => (
          <Link
            key={p.key}
            href={href({ range: p.key, compare: cmpParam })}
            className={`${seg} ${range.preset === p.key ? on : off}`}
          >
            {p.label}
          </Link>
        ))}
      </div>

      <form action={basePath} className="flex items-center gap-1.5 rounded-lg border border-ash bg-white px-2 py-0.5">
        {Object.entries(keep).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
        <input type="hidden" name="range" value="custom" />
        {cmpParam && <input type="hidden" name="compare" value={cmpParam} />}
        <input
          type="date"
          name="start"
          defaultValue={range.start}
          aria-label="Start date"
          className={`bg-transparent py-0.5 text-xs ${range.preset === "custom" ? "font-semibold text-oxford" : "text-zinc-600"}`}
        />
        <span className="text-xs text-zinc-400">to</span>
        <input
          type="date"
          name="end"
          defaultValue={range.end}
          aria-label="End date"
          className={`bg-transparent py-0.5 text-xs ${range.preset === "custom" ? "font-semibold text-oxford" : "text-zinc-600"}`}
        />
        <button type="submit" className="rounded px-1.5 py-0.5 text-xs font-medium text-rust hover:bg-rust-50">
          Apply
        </button>
      </form>

      {range.preset !== "all" && (
        <div className="flex rounded-lg border border-ash bg-white p-0.5">
          {COMPARE_MODES.map((c) => (
            <Link
              key={c.key}
              href={href({ ...custom, compare: c.key === "prev" ? undefined : c.key })}
              className={`${seg} ${range.compare === c.key ? on : off}`}
            >
              {c.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
