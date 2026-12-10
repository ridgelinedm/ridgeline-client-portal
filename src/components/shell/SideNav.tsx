"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  FilePen,
  FolderOpen,
  LayoutDashboard,
  LayoutGrid,
  MapPin,
  Receipt,
  Settings,
  SlidersHorizontal,
  UserPlus,
  type LucideIcon,
} from "lucide-react";

// Icons are referenced by name so the server-rendered shell can pass plain,
// serializable nav data into this client component.
const ICONS = {
  overview: LayoutDashboard,
  reporting: BarChart3,
  local: MapPin,
  files: FolderOpen,
  agreements: FilePen,
  billing: Receipt,
  clients: LayoutGrid,
  onboarding: UserPlus,
  layout: SlidersHorizontal,
  settings: Settings,
} satisfies Record<string, LucideIcon>;

export type NavIcon = keyof typeof ICONS;

export type NavItem = {
  label: string;
  href: string;
  icon: NavIcon;
  // Path prefixes that also mark this item active (e.g. sub-pages).
  match?: string[];
  // Exact-match only (used for section roots such as the overview).
  exact?: boolean;
  soon?: boolean;
  children?: { label: string; href: string }[];
};

export type NavSection = { heading?: string; items: NavItem[] };

function isActive(pathname: string, item: NavItem): boolean {
  if (item.exact) return pathname === item.href;
  const prefixes = [item.href, ...(item.match ?? [])];
  return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function SideNav({ sections }: { sections: NavSection[] }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Main" className="flex flex-col gap-6">
      {sections.map((section, i) => (
        <div key={i}>
          {section.heading && (
            <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-ash/70">
              {section.heading}
            </p>
          )}
          <ul className="flex flex-col gap-0.5">
            {section.items.map((item) => {
              const active = isActive(pathname, item);
              const Icon = ICONS[item.icon];
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
                      active
                        ? "bg-white/10 font-semibold text-white"
                        : "text-ash hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    <Icon
                      className={`h-[18px] w-[18px] shrink-0 ${active ? "text-rust" : ""}`}
                      strokeWidth={1.75}
                      aria-hidden
                    />
                    <span className="flex-1">{item.label}</span>
                    {item.soon && (
                      <span className="rounded-full border border-white/15 px-1.5 py-px text-[10px] font-medium uppercase tracking-wide text-ash/70">
                        Soon
                      </span>
                    )}
                  </Link>
                  {active && item.children && (
                    <ul className="mb-1 ml-[2.4rem] mt-0.5 flex flex-col gap-0.5 border-l border-white/10 pl-3">
                      {item.children.map((c) => {
                        const childActive =
                          pathname === c.href || pathname.startsWith(`${c.href}/`);
                        return (
                          <li key={c.href}>
                            <Link
                              href={c.href}
                              aria-current={childActive ? "page" : undefined}
                              className={`block rounded-md px-2 py-1 text-[13px] ${
                                childActive
                                  ? "font-semibold text-white"
                                  : "text-ash hover:text-white"
                              }`}
                            >
                              {c.label}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
