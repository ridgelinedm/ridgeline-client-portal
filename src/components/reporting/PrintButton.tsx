"use client";

import { useEffect } from "react";
import { Printer } from "lucide-react";

// Charts size themselves to the on-screen width, which is wider than paper.
// Narrowing the page to paper width first (html.printing, see globals.css)
// lets them re-measure before the print snapshot.
function enterPrintLayout() {
  document.documentElement.classList.add("printing");
  window.dispatchEvent(new Event("resize"));
}
function exitPrintLayout() {
  document.documentElement.classList.remove("printing");
  window.dispatchEvent(new Event("resize"));
}

export function PrintButton() {
  useEffect(() => {
    // Also covers Cmd/Ctrl+P (best effort: there's no time to wait a frame).
    window.addEventListener("beforeprint", enterPrintLayout);
    window.addEventListener("afterprint", exitPrintLayout);
    return () => {
      window.removeEventListener("beforeprint", enterPrintLayout);
      window.removeEventListener("afterprint", exitPrintLayout);
    };
  }, []);

  return (
    <button
      type="button"
      onClick={() => {
        enterPrintLayout();
        // Two frames for the charts' resize observers to re-render.
        requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
      }}
      className="flex items-center gap-1.5 rounded-lg border border-ash bg-white px-3 py-1.5 text-sm text-oxford hover:border-oxford print:hidden"
    >
      <Printer className="h-4 w-4" strokeWidth={1.75} aria-hidden />
      Print or save as PDF
    </button>
  );
}
