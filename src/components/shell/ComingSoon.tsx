import type { LucideIcon } from "lucide-react";

// Placeholder for Hub sections that aren't built yet.
export function ComingSoon({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: LucideIcon;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto max-w-7xl px-6 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <div className="mt-8 flex flex-col items-start gap-4 rounded-2xl border border-ash/60 bg-white p-8 sm:flex-row sm:items-center">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-ash-100 text-oxford">
          <Icon className="h-6 w-6" strokeWidth={1.75} aria-hidden />
        </span>
        <div>
          <span className="inline-block rounded-full bg-rust-50 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-rust">
            Coming soon
          </span>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-zinc-600">{children}</p>
        </div>
      </div>
    </main>
  );
}
