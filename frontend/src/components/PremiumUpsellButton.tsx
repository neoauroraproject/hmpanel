"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Crown, X } from "lucide-react";
import { clsx } from "clsx";
import { useT } from "@/i18n";
import { useAuth } from "@/store/auth";
import { useAppNav } from "@/hooks/useAppNav";
import { LicenseSettingsCard } from "@/components/LicenseSettingsCard";

const PERKS = ["store", "payg", "marketing", "resellers", "panels"] as const;

/**
 * Community panels only: a clear "Get Premium" entry in the menu that opens the
 * license dialog (activate a key, or contact support to buy one). Hidden once
 * Premium is active, and for resellers, who cannot manage the license.
 */
export function PremiumUpsellButton({
  variant,
  onOpen,
}: {
  variant: "block" | "pill";
  onOpen?: () => void;
}) {
  const t = useT();
  const admin = useAuth((s) => s.admin);
  const { isPremium } = useAppNav();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (isPremium) setOpen(false);
  }, [isPremium]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (isPremium || admin?.role !== "SUPER_ADMIN") return null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          onOpen?.();
          setOpen(true);
        }}
        className={clsx(
          "group relative flex shrink-0 items-center gap-2.5 font-semibold text-white outline-none transition",
          "bg-gradient-to-l from-amber-500 to-orange-500 shadow-md shadow-amber-500/25 hover:from-amber-400 hover:to-orange-400 active:scale-[0.98]",
          "focus-visible:ring-2 focus-visible:ring-amber-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-zinc-950",
          variant === "block" ? "min-h-12 w-full rounded-xl px-3.5 text-sm" : "h-11 rounded-full px-4 text-sm",
        )}
      >
        <span
          className={clsx(
            "flex shrink-0 items-center justify-center bg-white/20",
            variant === "block" ? "h-8 w-8 rounded-lg" : "h-7 w-7 rounded-full",
          )}
          aria-hidden
        >
          <Crown size={variant === "block" ? 17 : 15} />
        </span>
        <span className="min-w-0 flex-1 truncate text-start leading-tight">
          {t("nav.getPremium")}
          {variant === "block" ? (
            <span className="block text-[11px] font-normal text-white/80">{t("premiumUpsell.short")}</span>
          ) : null}
        </span>
      </button>

      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-black/50 p-4 pt-[6vh] backdrop-blur-sm"
              onClick={() => setOpen(false)}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="premium-upsell-title"
                onClick={(e) => e.stopPropagation()}
                className="hm-pop w-full max-w-xl overflow-hidden rounded-[28px] border border-[var(--hm-line)] bg-[var(--hm-surface)] shadow-[0_30px_80px_-28px_rgb(0_0_0/0.55)]"
              >
                <div className="relative bg-gradient-to-br from-amber-500 to-orange-600 px-6 pb-5 pt-6 text-white">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label={t("common.close")}
                    className="absolute end-4 top-4 grid h-8 w-8 place-items-center rounded-lg bg-white/15 outline-none transition hover:bg-white/25 focus-visible:ring-2 focus-visible:ring-white/70"
                  >
                    <X size={16} />
                  </button>
                  <span className="grid h-11 w-11 place-items-center rounded-2xl bg-white/20" aria-hidden>
                    <Crown size={22} />
                  </span>
                  <h2 id="premium-upsell-title" className="mt-3 text-lg font-bold">
                    {t("premiumUpsell.title")}
                  </h2>
                  <p className="mt-1 text-[13px] text-white/85">{t("premiumUpsell.subtitle")}</p>
                  <ul className="mt-4 grid gap-1.5 sm:grid-cols-2">
                    {PERKS.map((p) => (
                      <li key={p} className="flex items-start gap-2 text-[13px]">
                        <Check size={15} className="mt-0.5 shrink-0" aria-hidden />
                        <span>{t(`premiumUpsell.perks.${p}`)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="p-3 [&>div]:border-0 [&>div]:shadow-none">
                  <LicenseSettingsCard />
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
