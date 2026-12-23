"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";

// A select that updates one query parameter (and clears the ones listed in
// `reset`) when changed.
export function ParamSelect({
  name,
  label,
  value,
  options,
  reset = [],
}: {
  name: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  reset?: string[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (
    <label className="flex items-center gap-2 text-xs text-zinc-500">
      <span>{label}</span>
      <select
        value={value}
        onChange={(e) => {
          const next = new URLSearchParams(params.toString());
          if (e.target.value) next.set(name, e.target.value);
          else next.delete(name);
          for (const r of reset) next.delete(r);
          router.push(`${pathname}?${next.toString()}`);
        }}
        className="rounded-md border border-ash bg-white px-2 py-1 text-sm text-oxford"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
