import Link from "next/link";
import { CheckCircle2, Circle, CircleDashed, AlertCircle } from "lucide-react";

// Per-client setup checklist at the top of Client settings (server component).
// Each item is computed from what's actually configured and arriving.

export type SetupItem = {
  label: string;
  state: "done" | "warn" | "todo" | "optional";
  detail: string;
  href: string;
};

const ICON = {
  done: <CheckCircle2 className="size-4 text-fern" aria-hidden />,
  warn: <AlertCircle className="size-4 text-[#8A6D1F]" aria-hidden />,
  todo: <Circle className="size-4 text-zinc-500" aria-hidden />,
  optional: <CircleDashed className="size-4 text-zinc-500" aria-hidden />,
};
const STATE_LABEL = { done: "Done", warn: "Needs a look", todo: "To do", optional: "Optional" };

export function SetupChecklist({ items }: { items: SetupItem[] }) {
  const required = items.filter((i) => i.state !== "optional");
  const done = required.filter((i) => i.state === "done").length;
  return (
    <section aria-labelledby="setup-heading" className="mt-6 rounded-2xl border border-ash/60 bg-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="setup-heading" className="text-sm font-semibold text-oxford">
          Setup checklist
        </h2>
        <span className="text-xs text-zinc-500">
          {done} of {required.length} done
        </span>
      </div>
      <div
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-100"
        role="progressbar"
        aria-label="Setup progress"
        aria-valuemin={0}
        aria-valuemax={required.length}
        aria-valuenow={done}
      >
        <div className="h-full rounded-full bg-fern" style={{ width: `${required.length ? (done / required.length) * 100 : 0}%` }} />
      </div>
      <ul className="mt-4 divide-y divide-ash/40">
        {items.map((i) => (
          <li key={i.label} className="flex items-start gap-3 py-2.5 text-sm">
            <span className="mt-0.5 shrink-0">{ICON[i.state]}</span>
            <span className="min-w-0 flex-1">
              <Link href={i.href} className="font-medium text-oxford hover:text-rust hover:underline">
                {i.label}
              </Link>
              <span className="block text-xs text-zinc-500">{i.detail}</span>
            </span>
            <span className="sr-only">{STATE_LABEL[i.state]}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
