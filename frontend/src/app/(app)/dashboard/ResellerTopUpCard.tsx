"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Wallet, Zap } from "lucide-react";
import { clsx } from "clsx";
import { api } from "@/lib/api";
import { formatBytes } from "@/lib/format";
import { useT } from "@/i18n";
import { TOPUP_HREF } from "@/components/TopUpNavButton";
import { LOW_TRAFFIC_BYTES } from "./reseller-alerts";

type Catalog = { autoApprove?: boolean };

/**
 * Reseller dashboard: account top-up front and center — what is left and one big button
 * into the top-up flow (v3.1: no plan shortcuts here; the top-up page shows the plans of
 * the service the reseller already has). Turns red below 200 GB.
 */
export function ResellerTopUpCard({ account: a, pending }: { account: any; pending: number }) {
  const t = useT();
  const { data } = useQuery<Catalog>({
    queryKey: ["admin-recharge-catalog"],
    queryFn: async () => (await api.get<Catalog>("/premium-modules/admin-recharge/catalog")).data,
    retry: false,
    staleTime: 60_000,
  });
  const used = Number(a?.usedTraffic || 0);
  const available = Math.max(0, Number(a?.availableTraffic || 0));
  const total = used + available;
  const pct = a?.unlimitedTraffic || total <= 0 ? null : Math.round((available / total) * 100);
  const low = !a?.unlimitedTraffic && available < LOW_TRAFFIC_BYTES;

  return (
    <section
      className={clsx(
        "overflow-hidden rounded-3xl border p-5",
        low
          ? "border-rose-300/60 bg-gradient-to-br from-rose-50 to-white dark:border-rose-900/50 dark:from-rose-950/30 dark:to-zinc-900"
          : "border-blue-200/70 bg-gradient-to-br from-blue-50 to-white dark:border-blue-900/40 dark:from-blue-950/30 dark:to-zinc-900",
      )}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 font-semibold text-zinc-700 dark:text-zinc-200">
              <Wallet size={14} aria-hidden /> {t("dashboard.topUp.title")}
            </span>
            {data?.autoApprove ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
                <Zap size={12} aria-hidden /> {t("dashboard.topUp.instant")}
              </span>
            ) : null}
            {pending > 0 ? (
              <span className="rounded-full bg-blue-500/10 px-2 py-0.5 font-medium text-blue-700 dark:text-blue-300">
                {t("dashboard.topUp.pending", { count: pending })}
              </span>
            ) : null}
          </div>
          <div
            className={clsx(
              "mt-2 text-2xl font-bold tabular-nums",
              low ? "text-rose-600 dark:text-rose-400" : "text-zinc-900 dark:text-zinc-50",
            )}
            dir="ltr"
          >
            {a?.unlimitedTraffic ? "∞" : formatBytes(available)}
          </div>
          <div className={clsx("text-xs", low ? "flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400" : "text-zinc-500")}>
            {low ? <AlertTriangle size={13} aria-hidden /> : null}
            {low ? t("dashboard.topUp.lowGb", { gb: 200 }) : t("dashboard.topUp.left")}
          </div>
          {pct != null ? (
            <div className="mt-2 h-1.5 max-w-sm overflow-hidden rounded-full bg-zinc-200/80 dark:bg-zinc-800">
              <div
                className={clsx("h-full rounded-full", low ? "bg-rose-500" : pct < 35 ? "bg-amber-500" : "bg-emerald-500")}
                style={{ width: `${pct}%` }}
              />
            </div>
          ) : null}
        </div>
        <Link
          href={TOPUP_HREF}
          className={clsx(
            "inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-2xl px-6 text-sm font-bold text-white shadow-lg transition active:scale-[0.98]",
            low ? "bg-rose-600 shadow-rose-600/25 hover:bg-rose-500" : "bg-blue-600 shadow-blue-600/25 hover:bg-blue-500",
          )}
        >
          <Wallet size={17} aria-hidden /> {t("dashboard.topUp.button")}
        </Link>
      </div>

    </section>
  );
}
