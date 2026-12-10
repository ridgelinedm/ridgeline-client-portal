"use client";

import { Printer } from "lucide-react";

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="flex items-center gap-1.5 rounded-lg border border-ash bg-white px-3 py-1.5 text-sm text-oxford hover:border-oxford print:hidden"
    >
      <Printer className="h-4 w-4" strokeWidth={1.75} aria-hidden />
      Print or save as PDF
    </button>
  );
}
