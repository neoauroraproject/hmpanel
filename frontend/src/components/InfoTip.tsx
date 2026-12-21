"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Info } from "lucide-react";
import { clsx } from "clsx";

/**
 * Small ⓘ next to a label: the explanation shows on hover (desktop) or tap (phone)
 * instead of a paragraph under every option. Safe inside a <label>: tapping it never
 * toggles the checkbox.
 */
export function InfoTip({ text, className }: { text: React.ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <span
      ref={ref}
      className={clsx("relative inline-flex align-middle", className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={typeof text === "string" ? text : undefined}
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="flex size-5 cursor-help items-center justify-center rounded-full text-zinc-400 transition-colors hover:text-blue-500 focus-visible:text-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
      >
        <Info size={14} aria-hidden />
      </button>
      {open ? (
        <span
          id={id}
          role="tooltip"
          className="absolute -start-2 top-full z-50 mt-1.5 w-64 max-w-[calc(100vw-3rem)] rounded-xl bg-zinc-900 px-3 py-2 text-start text-xs font-normal leading-relaxed text-white shadow-xl dark:bg-zinc-800"
        >
          {text}
        </span>
      ) : null}
    </span>
  );
}
