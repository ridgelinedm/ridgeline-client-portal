"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Info } from "lucide-react";
import { GLOSSARY, type GlossaryKey } from "@/lib/glossary";

// A metric name with a short plain-language description. The description
// opens on hover or keyboard focus (on the small info button), stays open
// while the pointer is over it, and closes with Escape. It is positioned
// with `fixed` so table cards with overflow scrolling can't clip it. The
// description element is always in the DOM (hidden when closed) so screen
// readers get it through aria-describedby.
export function MetricTip({
  term,
  children,
  name,
  className = "",
}: {
  term: GlossaryKey;
  children?: ReactNode;
  // The metric's name for screen readers when there are no text children.
  name?: string;
  className?: string;
}) {
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const wrap = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; above: boolean } | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback(() => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const width = 256;
    const left = Math.min(Math.max(8, r.left + r.width / 2 - width / 2), window.innerWidth - width - 8);
    const above = r.bottom + 120 > window.innerHeight;
    setPos({ top: above ? r.top - 6 : r.bottom + 6, left, above });
  }, []);
  const hideSoon = useCallback(() => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setPos(null), 120);
  }, []);
  const hide = useCallback(() => setPos(null), []);

  useEffect(() => {
    if (!pos) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && hide();
    // Safari doesn't focus buttons on click, so blur can't be relied on to
    // close a tapped tooltip: close on any press outside it.
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) hide();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [pos, hide]);

  useEffect(() => () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }, []);

  return (
    <span ref={wrap} className={className} onMouseEnter={show} onMouseLeave={hideSoon}>
      {children}
      <button
        ref={btn}
        type="button"
        aria-describedby={id}
        aria-label={`What does ${name ?? (typeof children === "string" ? children : "this")} mean?`}
        onFocus={show}
        onBlur={hide}
        onClick={(e) => {
          // A tap (touch screens have no hover) opens the description;
          // tapping anywhere else closes it. It never
          // triggers a sort link or card around it.
          e.preventDefault();
          e.stopPropagation();
          show();
        }}
        className={`${children ? "ml-1" : ""} inline-flex cursor-help rounded-full align-[-2px] text-zinc-500 hover:text-oxford focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-rust print:hidden`}
      >
        <Info className="h-3.5 w-3.5" strokeWidth={2} aria-hidden />
      </button>
      <span
        id={id}
        role="tooltip"
        hidden={!pos}
        onMouseEnter={show}
        onMouseLeave={hideSoon}
        style={pos ? { top: pos.top, left: pos.left, transform: pos.above ? "translateY(-100%)" : undefined } : undefined}
        className="fixed z-50 w-64 rounded-lg bg-oxford px-3 py-2 text-left text-xs font-normal normal-case leading-relaxed tracking-normal text-white shadow-lg print:hidden"
      >
        {GLOSSARY[term]}
      </span>
    </span>
  );
}
