"use client";

/* Modern-look pieces of the clients page. State and data stay in page.tsx. */

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { clsx } from "clsx";
import { CalendarDays, Database, HardDrive, Infinity as InfinityIcon, RotateCcw, Search, SlidersHorizontal, Smartphone, Users, Wifi, X } from "lucide-react";
import { formatBytes, formatDate } from "@/lib/format";
import { useT } from "@/i18n";
import {
  M_FOCUS,
  M_INK,
  M_MUTED,
  MAvatar,
  MBar,
  MFigure,
  MHero,
  MPills,
  MRing,
  MSearch,
  MStatusPill,
  MSurface,
  type MTone,
} from "@/components/modern/kit";

const DAY = 86_400_000;

export function clientStatus(c: { enable: boolean; up: string; down: string; total: string; expiryTime: string }, online: boolean) {
  const used = Number(c.up) + Number(c.down);
  const cap = Number(c.total);
  const exp = Number(c.expiryTime);
  if (!c.enable) return "disabled" as const;
  if (cap > 0 && used >= cap) return "depleted" as const;
  if (exp > 0 && exp < Date.now()) return "expired" as const;
  if (online) return "online" as const;
  return "active" as const;
}

export function ModernClientsTop({
  totalItems,
  actions,
  status,
  onStatus,
  counts,
  search,
  onSearch,
  selects,
  canReset,
  onReset,
  compactActions,
}: {
  totalItems: number | null;
  actions: React.ReactNode;
  /** Small buttons for the phone header (falls back to `actions`). */
  compactActions?: React.ReactNode;
  status: string;
  onStatus: (next: string) => void;
  counts: Partial<Record<"online" | "traffic-low" | "expiring-soon" | "disabled" | "expired" | "depleted", number>>;
  search: string;
  onSearch: (next: string) => void;
  selects: React.ReactNode;
  canReset: boolean;
  onReset: () => void;
}) {
  const t = useT();
  const options = [
    { id: "", label: t("clients.filterAll"), count: totalItems },
    { id: "online", label: t("clients.filterOnline"), count: counts.online ?? null, dot: "bg-emerald-500" },
    { id: "expiring-soon", label: t("clients.filterExpiringSoon"), count: counts["expiring-soon"] ?? null, dot: "bg-amber-500" },
    { id: "traffic-low", label: t("clients.filterLowTraffic"), count: counts["traffic-low"] ?? null, dot: "bg-orange-500" },
    { id: "depleted", label: t("clients.filterNoTraffic"), count: counts.depleted ?? null, dot: "bg-rose-500" },
    { id: "expired", label: t("clients.filterExpired"), count: counts.expired ?? null, dot: "bg-rose-400" },
    { id: "disabled", label: t("clients.filterDisabled"), count: counts.disabled ?? null, dot: "bg-zinc-400" },
  ];

  return (
    <>
    <ClientsMobileHeader
      totalItems={totalItems}
      actions={compactActions ?? actions}
      status={status}
      onStatus={onStatus}
      options={options}
      search={search}
      onSearch={onSearch}
      selects={selects}
      canReset={canReset}
      onReset={onReset}
    />
    <div className="hidden space-y-4 md:block">
      <MHero
        title={t("clients.title")}
        subtitle={totalItems != null ? t(totalItems === 1 ? "clients.subtitle" : "clients.subtitle_plural", { count: totalItems }) : undefined}
        actions={actions}
      />
      <MSurface className="space-y-3 p-3">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <MSearch
            value={search}
            onChange={onSearch}
            placeholder={t("clients.searchExtendedPlaceholder")}
            className="min-w-0 flex-1"
          />
          <div className="flex flex-wrap items-center gap-2 [&>select]:min-w-0 [&>select]:flex-1 lg:[&>select]:flex-none">
            {selects}
            {canReset ? (
              <button
                type="button"
                onClick={onReset}
                className={clsx(
                  "flex h-11 cursor-pointer items-center gap-1.5 rounded-full px-4 text-xs font-semibold text-[var(--hm-accent)] hover:bg-[var(--hm-accent-soft)]",
                  M_FOCUS,
                )}
              >
                <RotateCcw size={14} aria-hidden /> {t("clients.resetFilters")}
              </button>
            ) : null}
          </div>
        </div>
        <MPills value={status} onChange={onStatus} options={options} label={t("clients.filtersLabel")} />
      </MSurface>
    </div>
    </>
  );
}

/**
 * Phone header (v3.1): one compact row — title, a search icon that slides open, and the
 * actions side by side — then the panel/inbound pickers and three clear filter chips.
 * Less common statuses sit behind a small "more" select.
 */
function ClientsMobileHeader({
  totalItems,
  actions,
  status,
  onStatus,
  options,
  search,
  onSearch,
  selects,
  canReset,
  onReset,
}: {
  totalItems: number | null;
  actions: React.ReactNode;
  status: string;
  onStatus: (next: string) => void;
  options: { id: string; label: string; count: number | null; dot?: string }[];
  search: string;
  onSearch: (next: string) => void;
  selects: React.ReactNode;
  canReset: boolean;
  onReset: () => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(!!search);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);
  const primary = options.filter((o) => o.id === "" || o.id === "online" || o.id === "expiring-soon");
  const rest = options.filter((o) => !primary.includes(o));
  const restActive = rest.some((o) => o.id === status);

  return (
    <div className="space-y-3 md:hidden">
      <div className="flex h-11 items-center gap-2">
        <AnimatePresence initial={false} mode="wait">
          {open ? (
            <motion.div
              key="search"
              initial={{ opacity: 0, scaleX: 0.6 }}
              animate={{ opacity: 1, scaleX: 1 }}
              exit={{ opacity: 0, scaleX: 0.6 }}
              transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
              style={{ transformOrigin: "var(--hm-search-origin, right)" }}
              className="relative flex min-w-0 flex-1 items-center [--hm-search-origin:right] rtl:[--hm-search-origin:left]"
            >
              <Search size={16} className="pointer-events-none absolute start-3.5 text-zinc-400" aria-hidden />
              <input
                ref={inputRef}
                type="search"
                value={search}
                onChange={(e) => onSearch(e.target.value)}
                placeholder={t("clients.searchExtendedPlaceholder")}
                aria-label={t("clients.searchExtendedPlaceholder")}
                className="h-11 w-full rounded-full border border-[var(--hm-line)] bg-[var(--hm-surface)] ps-10 pe-11 text-[16px] text-zinc-900 outline-none placeholder:text-[13px] placeholder:text-zinc-400 focus:border-[var(--hm-accent)] dark:text-zinc-50 [&::-webkit-search-cancel-button]:hidden"
              />
              <button
                type="button"
                onClick={() => {
                  onSearch("");
                  setOpen(false);
                }}
                aria-label={t("common.close")}
                className={clsx("absolute end-1.5 flex size-8 cursor-pointer items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-900/[0.06] dark:hover:bg-white/10", M_FOCUS)}
              >
                <X size={16} />
              </button>
            </motion.div>
          ) : (
            <motion.div
              key="title"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex min-w-0 flex-1 items-center gap-2"
            >
              <div className="min-w-0 flex-1">
                <h1 className={clsx("truncate text-[19px] font-semibold leading-tight", M_INK)}>{t("clients.title")}</h1>
                {totalItems != null ? (
                  <p className={clsx("text-[11.5px]", M_MUTED)}>
                    {t(totalItems === 1 ? "clients.subtitle" : "clients.subtitle_plural", { count: totalItems })}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => setOpen(true)}
                aria-label={t("common.search")}
                className={clsx(
                  "relative flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--hm-line)] bg-[var(--hm-surface)] text-zinc-600 dark:text-zinc-300",
                  M_FOCUS,
                )}
              >
                <Search size={17} />
                {search ? <span className="absolute end-1.5 top-1.5 size-2 rounded-full bg-[var(--hm-accent)]" /> : null}
              </button>
              <div className="flex shrink-0 items-center gap-1.5">{actions}</div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="hide-scrollbar -mx-1 flex items-center gap-2 overflow-x-auto px-1 [&>select]:min-w-36 [&>select]:max-w-[60vw] [&>select]:flex-none">
        {selects}
        {canReset ? (
          <button
            type="button"
            onClick={onReset}
            className={clsx("flex h-10 shrink-0 cursor-pointer items-center gap-1 rounded-full px-3 text-xs font-semibold text-[var(--hm-accent)]", M_FOCUS)}
          >
            <RotateCcw size={13} aria-hidden /> {t("clients.resetFilters")}
          </button>
        ) : null}
      </div>

      <div className="flex items-center gap-1.5" role="tablist" aria-label={t("clients.filtersLabel")}>
        {primary.map((o) => {
          const active = status === o.id;
          return (
            <button
              key={o.id || "all"}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onStatus(o.id)}
              className={clsx(
                "flex h-9 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full border px-2 text-[12.5px] font-semibold transition-colors",
                M_FOCUS,
                active
                  ? "border-transparent bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
                  : "border-[var(--hm-line)] bg-[var(--hm-surface)] text-zinc-600 dark:text-zinc-300",
              )}
            >
              {o.dot ? <span className={clsx("size-1.5 shrink-0 rounded-full", o.dot, o.id === "online" && "animate-pulse")} /> : null}
              <span className="truncate">{o.label}</span>
              {o.count != null ? (
                <span className={clsx("tabular-nums text-[11px]", active ? "opacity-70" : "text-zinc-400")}>{o.count}</span>
              ) : null}
            </button>
          );
        })}
        {rest.length ? (
          <label
            className={clsx(
              "relative flex h-9 shrink-0 cursor-pointer items-center justify-center rounded-full border px-3",
              restActive
                ? "border-transparent bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
                : "border-[var(--hm-line)] bg-[var(--hm-surface)] text-zinc-600 dark:text-zinc-300",
            )}
            title={t("clients.moreFilters")}
          >
            <SlidersHorizontal size={15} aria-hidden />
            <span className="sr-only">{t("clients.moreFilters")}</span>
            <select
              value={restActive ? status : ""}
              onChange={(e) => onStatus(e.target.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
              aria-label={t("clients.moreFilters")}
            >
              <option value="">{t("clients.moreFilters")}</option>
              {rest.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                  {o.count != null ? ` (${o.count})` : ""}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
    </div>
  );
}

export type Destination = { id: string; name: string; note?: string; count?: number };

/** Destination switcher (panels / provider types) + the caller's account card. */
export function ModernClientsRail({
  destinations,
  panelId,
  onSelect,
  extraSlot,
  account,
}: {
  destinations: Destination[];
  panelId: string;
  onSelect: (id: string) => void;
  extraSlot?: React.ReactNode;
  account: React.ReactNode;
}) {
  const t = useT();
  return (
    <aside className="space-y-4 xl:sticky xl:top-2">
      {destinations.length > 0 || extraSlot ? (
        <MSurface className="p-2">
          <div className={clsx("hidden px-3 pb-2 pt-2 text-xs font-semibold xl:block", M_MUTED)}>{t("clients.panelSelectorLabel")}</div>
          <div className="hide-scrollbar flex gap-1 overflow-x-auto xl:flex-col xl:overflow-visible">
            {destinations.map((d) => {
              const active = d.id === panelId;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onSelect(d.id)}
                  aria-pressed={active}
                  className={clsx(
                    "flex min-h-10 shrink-0 cursor-pointer items-center gap-2 rounded-full px-2.5 py-1.5 text-start transition-colors duration-150 xl:min-h-12 xl:w-full xl:gap-3 xl:rounded-[1.1rem] xl:px-3 xl:py-2",
                    M_FOCUS,
                    active ? "hm-ink" : "hover:bg-zinc-900/[0.05] dark:hover:bg-white/[0.06]",
                  )}
                >
                  <span
                    className={clsx(
                      "flex size-7 shrink-0 items-center justify-center rounded-full xl:size-8",
                      active ? "bg-white/15" : "bg-zinc-900/[0.06] text-zinc-600 dark:bg-white/[0.08] dark:text-zinc-300",
                    )}
                  >
                    <Database size={15} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={clsx("block truncate text-[13px] font-semibold", !active && M_INK)} dir="auto">
                      {d.name}
                    </span>
                    {d.note ? (
                      <span className={clsx("hidden truncate text-[11px] xl:block", active ? "opacity-70" : M_MUTED)}>{d.note}</span>
                    ) : null}
                  </span>
                </button>
              );
            })}
            {extraSlot}
          </div>
        </MSurface>
      ) : null}
      {account}
    </aside>
  );
}

/** Dark account card: what the caller can still sell. */
export function ModernAccountCard({
  admin,
  clientCount,
  onlineCount,
  isSuperAdmin,
  expiryLabel,
}: {
  admin: {
    unlimitedTraffic?: boolean;
    availableTraffic: number;
    allTimeTraffic?: number;
    clientCapacity: number;
    expiryTime: number;
    quotaMode?: string;
  };
  clientCount: number;
  onlineCount: number;
  isSuperAdmin: boolean;
  expiryLabel: string;
}) {
  const t = useT();
  const unlimited = !!admin.unlimitedTraffic;
  const total = Number(admin.allTimeTraffic || 0);
  const available = Math.max(0, Number(admin.availableTraffic || 0));
  const usedPct = unlimited || total <= 0 ? null : ((total - available) / total) * 100;
  const capPct = admin.clientCapacity > 0 ? (clientCount / admin.clientCapacity) * 100 : null;

  return (
    <div className="hm-ink-card hidden rounded-[1.625rem] p-5 xl:block">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-white/60">
            <HardDrive size={13} aria-hidden /> {t("clients.availableTraffic")}
          </div>
          <div className="mt-2 text-3xl">
            {unlimited ? (
              <InfinityIcon size={40} strokeWidth={1.5} aria-label={t("common.unlimited")} />
            ) : (
              <MFigure value={formatBytes(available)} className="!text-white [&>span]:!text-white/55" />
            )}
          </div>
          <div className="mt-1 text-[11px] text-white/55">
            {unlimited ? t("common.unlimited") : t("clients.outOf", { total: formatBytes(total) })}
          </div>
        </div>
        {unlimited ? null : <MRing pct={usedPct} size={58} stroke={5} tone="onDark" />}
      </div>

      <div className="mt-5 space-y-4">
        <div>
          <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-white/60">
            <span className="flex items-center gap-1.5">
              <Users size={13} aria-hidden /> {t("clients.clientCapacity")}
            </span>
            <span className="text-white" dir="ltr">
              {clientCount} / {admin.clientCapacity > 0 ? admin.clientCapacity : "∞"}
            </span>
          </div>
          <MBar pct={capPct ?? 0} onDark tone={capPct == null ? "ink" : "auto"} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-white/[0.07] px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] text-white/55">
              <Wifi size={12} aria-hidden /> {t("clients.onlineClients")}
            </div>
            <div className="mt-1 text-lg font-semibold tabular-nums">
              {onlineCount}
              {isSuperAdmin ? <span className="ms-1 text-[10px] font-normal text-white/50">{t("clients.global")}</span> : null}
            </div>
          </div>
          <div className="rounded-2xl bg-white/[0.07] px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] text-white/55">
              <CalendarDays size={12} aria-hidden /> {t("clients.subscriptionExpiry")}
            </div>
            <div className="mt-1 truncate text-lg font-semibold">{expiryLabel}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Registered HWID devices vs the client's device limit (0 = unlimited). */
export function HwidBadge({
  count,
  limit,
  onClick,
}: {
  count: number;
  limit: number;
  onClick: (e: React.MouseEvent) => void;
}) {
  const t = useT();
  const full = limit > 0 && count >= limit;
  return (
    <button
      type="button"
      onClick={onClick}
      dir="ltr"
      className={clsx(
        "inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-full px-1.5 py-px text-[10px] font-semibold tabular-nums transition-colors",
        full
          ? "bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 dark:text-amber-300"
          : "bg-indigo-500/12 text-indigo-700 hover:bg-indigo-500/20 dark:text-indigo-300",
        M_FOCUS,
      )}
      title={limit > 0 ? t("clients.hwidTitle", { count, limit }) : t("clients.hwidTitleUnlimited", { count })}
    >
      <Smartphone size={10} aria-hidden />
      {limit > 0 ? `${count}/${limit}` : count}
    </button>
  );
}

/**
 * One presence chip for a client: a user icon with how many are connected (IPs) and a
 * blinking dot when online. Offline clients with registered HWID devices show the device
 * count in grey. Tapping opens the details (connected IPs + HWID devices).
 */
export function PresenceBadge({
  online,
  ipCount,
  hwid,
  onClick,
}: {
  online: boolean;
  ipCount: number;
  hwid?: { count: number; limit: number } | null;
  onClick: (e: React.MouseEvent) => void;
}) {
  const t = useT();
  const devices = hwid?.count ?? 0;
  if (!online && ipCount <= 0 && devices <= 0) return null;
  const users = online ? Math.max(ipCount, 1) : devices;
  const full = !!hwid && hwid.limit > 0 && hwid.count >= hwid.limit;
  const title = [
    online ? t("clients.ipsConnected", { count: Math.max(ipCount, 1) }) : t("common.offline"),
    hwid ? (hwid.limit > 0 ? t("clients.hwidTitle", { count: hwid.count, limit: hwid.limit }) : t("clients.hwidTitleUnlimited", { count: hwid.count })) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <button
      type="button"
      onClick={onClick}
      dir="ltr"
      title={title}
      aria-label={title}
      className={clsx(
        "inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums transition-colors",
        online
          ? "bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
          : "bg-zinc-900/[0.06] text-zinc-500 hover:bg-zinc-900/10 dark:bg-white/[0.08] dark:text-zinc-400",
        full && "ring-1 ring-amber-400/60",
        M_FOCUS,
      )}
    >
      <span className="relative flex size-1.5">
        {online ? <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" /> : null}
        <span className={clsx("relative inline-flex size-1.5 rounded-full", online ? "bg-emerald-500" : "bg-zinc-400")} />
      </span>
      <Users size={11} aria-hidden />
      {users}
      {hwid && hwid.limit > 0 ? <span className="font-medium opacity-60">/{hwid.limit}</span> : null}
    </button>
  );
}

export function ClientIdentity({
  name,
  remark,
  online,
  ipCount,
  hwid,
  onSessions,
  panelName,
}: {
  name: string;
  remark?: string | null;
  online: boolean;
  ipCount: number;
  hwid?: { count: number; limit: number } | null;
  onSessions: (e: React.MouseEvent) => void;
  panelName?: string | null;
}) {
  const t = useT();
  return (
    <div className="flex min-w-0 items-center gap-3">
      <MAvatar name={name} online={online} size={38} />
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className={clsx("truncate text-[13.5px] font-semibold", M_INK)} dir="ltr">
            {name}
          </span>
          <PresenceBadge online={online} ipCount={ipCount} hwid={hwid} onClick={onSessions} />
        </div>
        {remark || panelName ? (
          <div className={clsx("mt-0.5 flex min-w-0 items-center gap-1.5 text-[11.5px]", M_MUTED)}>
            {remark ? (
              <span className="truncate" dir="auto" title={remark}>
                {remark}
              </span>
            ) : null}
            {panelName ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-zinc-900/[0.05] px-1.5 py-px text-[10px] dark:bg-white/[0.07]">
                <Database size={9} aria-hidden /> {panelName}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function ClientUsage({ up, down, total }: { up: string; down: string; total: string }) {
  const t = useT();
  const used = Number(up) + Number(down);
  const cap = Number(total);
  const pct = cap > 0 ? (used / cap) * 100 : null;
  return (
    <div className="flex items-center gap-3">
      <MRing pct={pct} size={38} stroke={4} />
      <div className="min-w-0 leading-tight">
        <div className={clsx("text-[13px] font-semibold tabular-nums", M_INK)} dir="ltr">
          {formatBytes(used)}
        </div>
        <div className={clsx("text-[11px] tabular-nums", M_MUTED)} dir="ltr">
          / {cap > 0 ? formatBytes(cap) : t("common.unlimited")}
        </div>
      </div>
    </div>
  );
}

export function ClientExpiry({ expiryTime }: { expiryTime: string }) {
  const t = useT();
  const [now] = useState(() => Date.now());
  const ms = Number(expiryTime);
  if (!ms) {
    return <span className={clsx("text-[13px]", M_MUTED)}>{t("common.never")}</span>;
  }
  if (ms < 0) {
    const days = Math.ceil(Math.abs(ms) / DAY);
    return (
      <div className="leading-tight">
        <div className={clsx("text-[13px] font-semibold", M_INK)}>{t("common.days", { count: days })}</div>
        <div className={clsx("text-[11px]", M_MUTED)}>{t("modernClients.firstUse")}</div>
      </div>
    );
  }
  const days = Math.ceil((ms - now) / DAY);
  const tone: MTone = days < 0 ? "bad" : days <= 3 ? "warn" : "off";
  return (
    <div className="flex items-center gap-2.5 leading-tight">
      <span
        className={clsx(
          "flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-2xl",
          tone === "bad" && "bg-rose-500/12 text-rose-700 dark:text-rose-300",
          tone === "warn" && "bg-amber-500/14 text-amber-700 dark:text-amber-300",
          tone === "off" && "bg-zinc-900/[0.05] text-zinc-700 dark:bg-white/[0.07] dark:text-zinc-200",
        )}
      >
        <span className="text-[14px] font-semibold tabular-nums leading-none" dir="ltr">
          {days < 0 ? "!" : days}
        </span>
        {days >= 0 ? <span className="mt-0.5 text-[8.5px] font-medium leading-none opacity-75">{t("modernClients.daysShort")}</span> : null}
      </span>
      <span className={clsx("text-[12px]", days < 0 ? "font-medium text-rose-700 dark:text-rose-300" : M_MUTED)}>
        {days < 0 ? t("common.expired") : formatDate(ms)}
      </span>
    </div>
  );
}

export function ClientStatus({
  status,
  ipCount,
  onSessions,
}: {
  status: ReturnType<typeof clientStatus>;
  ipCount: number;
  onSessions: (e: React.MouseEvent) => void;
}) {
  const t = useT();
  if (status === "online") {
    return (
      <button type="button" onClick={onSessions} className={clsx("cursor-pointer rounded-full", M_FOCUS)}>
        <MStatusPill tone="live" pulse>
          {t("common.online")}
          {ipCount > 0 ? ` · ${ipCount}` : ""}
        </MStatusPill>
      </button>
    );
  }
  if (status === "disabled") return <MStatusPill tone="off">{t("common.disabled")}</MStatusPill>;
  if (status === "depleted") return <MStatusPill tone="bad">{t("clients.noTraffic")}</MStatusPill>;
  if (status === "expired") return <MStatusPill tone="bad">{t("common.expired")}</MStatusPill>;
  return <MStatusPill tone="ok">{t("common.active")}</MStatusPill>;
}

export function OwnerChip({ name }: { name?: string | null }) {
  const t = useT();
  if (!name) {
    return <span className={clsx("text-[12px]", M_MUTED)}>{t("clients.directPanel")}</span>;
  }
  return (
    <span className="inline-flex max-w-full items-center gap-2">
      <MAvatar name={name} size={24} />
      <span className={clsx("truncate text-[12.5px] font-medium", M_INK)} dir="ltr">
        {name}
      </span>
    </span>
  );
}
