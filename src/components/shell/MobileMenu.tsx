"use client";

import { useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";

// Small-screen nav drawer. Closes itself whenever the route changes.
export function MobileMenu({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [openFor, setOpenFor] = useState<string | null>(null);
  const open = openFor === pathname;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpenFor(open ? null : pathname)}
        aria-expanded={open}
        aria-controls="mobile-nav"
        aria-label={open ? "Close menu" : "Open menu"}
        className="rounded-lg p-2 text-ash hover:bg-white/10 hover:text-white"
      >
        {open ? (
          <X className="h-5 w-5" strokeWidth={1.75} />
        ) : (
          <Menu className="h-5 w-5" strokeWidth={1.75} />
        )}
      </button>
      {open && (
        <div
          id="mobile-nav"
          className="absolute inset-x-0 top-full z-40 border-t border-white/10 bg-oxford px-4 pb-6 pt-4 shadow-lg"
        >
          {children}
        </div>
      )}
    </>
  );
}
