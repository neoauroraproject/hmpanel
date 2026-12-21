"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  ArrowRight,
  Bell,
  ChevronDown,
  ExternalLink,
  Gem,
  Gift,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  Trash2,
  Users,
  Wallet,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/store/auth";
import { useLocale, useT } from "@/i18n";
import { LATEST_HIGHLIGHTS, RELEASE_NOTES, type HighlightIcon } from "./whats-new-changelog";

type WhatsNew = { show: boolean; version?: string; from?: string | null };

const ICONS: Record<HighlightIcon, LucideIcon> = {
  bell: Bell,
  phone: Smartphone,
  users: Users,
  shield: ShieldCheck,
  broom: Trash2,
  wallet: Wallet,
  zap: Zap,
  store: Store,
  gift: Gift,
  activity: Activity,
};

/**
 * Release notes shown once to the panel owner after an update. The backend decides
 * (first boot on a new version, owner only); closing it in any way marks it seen.
 */
export function WhatsNewModal() {
  const t = useT();
  const qc = useQueryClient();
  const isOwner = useAuth((s) => s.admin?.isOwner === true);
  const startRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const { locale } = useLocale();
  const lang: "fa" | "en" = locale === "fa" ? "fa" : "en";
  const num = (n: number) => n.toLocaleString(lang === "fa" ? "fa-IR" : "en-US");
  const [tab, setTab] = useState<"latest" | "all">("latest");
  const [openVersion, setOpenVersion] = useState<string | null>(RELEASE_NOTES[1]?.version ?? null);

  const { data } = useQuery<WhatsNew>({
    queryKey: ["whats-new"],
    queryFn: async () => (await api.get<WhatsNew>("/settings/whats-new")).data,
    enabled: isOwner,
    staleTime: Infinity,
    retry: false,
  });
  const seen = useMutation({
    mutationFn: async () => (await api.post("/settings/whats-new/seen")).data,
    onSettled: () => qc.setQueryData(["whats-new"], { show: false }),
  });

  const open = !!data?.show;
  const close = () => {
    qc.setQueryData(["whats-new"], { show: false });
    seen.mutate();
  };

  useEffect(() => {
    if (!open) return;
    startRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // close only changes identity per render; the listener reads the latest one
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Each tab starts at its top.
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [tab]);

  const latest = RELEASE_NOTES[0];
  const totalChanges = RELEASE_NOTES.reduce((n, r) => n + r[lang].length, 0);
  const core = LATEST_HIGHLIGHTS.filter((h) => !h.premium);
  const premium = LATEST_HIGHLIGHTS.filter((h) => h.premium);
  const version = data?.version || latest.version;

  const tabs: { id: "latest" | "all"; label: string }[] = [
    { id: "latest", label: t("whatsNew.tabLatest", { version }) },
    { id: "all", label: t("whatsNew.tabAll", { count: num(RELEASE_NOTES.length) }) },
  ];

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-3 backdrop-blur-sm sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={close}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="whats-new-title"
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}
            className="relative grid h-[min(92dvh,720px)] w-full max-w-4xl overflow-clip rounded-[28px] bg-white shadow-[0_40px_120px_-30px_rgb(0_0_0/0.6)] md:grid-cols-[1fr_0.9fr] dark:bg-zinc-950"
          >
            <button
              type="button"
              onClick={close}
              aria-label={t("common.close")}
              className="absolute end-3 top-3 z-10 grid h-9 w-9 place-items-center rounded-full bg-black/5 text-zinc-600 outline-none transition-colors hover:bg-black/10 focus-visible:ring-2 focus-visible:ring-blue-500/60 dark:bg-white/10 dark:text-zinc-300 md:text-white md:hover:bg-white/20"
            >
              <X size={16} />
            </button>

            {/* Content column: header, scrolling body, fixed actions */}
            <div className="flex min-h-0 flex-col">
              <div className="shrink-0 px-6 pt-7 sm:px-8">
                <span className="inline-flex items-center gap-2 rounded-full bg-blue-500/10 px-3 py-1 text-[12px] font-semibold text-blue-700 dark:text-blue-300">
                  <Sparkles size={13} aria-hidden /> {t("whatsNew.badge")}
                  <span className="tabular-nums" dir="ltr">v{version}</span>
                </span>
                <h2 id="whats-new-title" className="mt-4 text-2xl font-bold leading-tight tracking-tight text-zinc-900 dark:text-zinc-50">
                  {t("whatsNew.title")}
                </h2>
                <p className="mt-2 text-[13.5px] leading-7 text-zinc-600 dark:text-zinc-400">{t("whatsNew.lead")}</p>

                <div className="mt-4 inline-flex rounded-xl bg-zinc-100 p-1 dark:bg-zinc-900" role="tablist">
                  {tabs.map((x) => (
                    <button
                      key={x.id}
                      type="button"
                      role="tab"
                      aria-selected={tab === x.id}
                      onClick={() => setTab(x.id)}
                      className={`rounded-lg px-3.5 py-1.5 text-[12.5px] font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/50 ${
                        tab === x.id
                          ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-50"
                          : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                      }`}
                    >
                      {x.label}
                    </button>
                  ))}
                </div>
              </div>

              <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5 sm:px-8">
                {tab === "latest" ? (
                  <div className="space-y-4">
                    <ul className="space-y-3.5">
                      {core.map((h) => {
                        const Icon = ICONS[h.icon];
                        return (
                          <li key={h.icon} className="flex gap-3">
                            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-zinc-900 text-white dark:bg-white dark:text-zinc-900">
                              <Icon size={16} aria-hidden />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-[14px] font-semibold text-zinc-900 dark:text-zinc-50">{h[lang][0]}</span>
                              <span className="mt-0.5 block text-[12.5px] leading-6 text-zinc-500 dark:text-zinc-400">{h[lang][1]}</span>
                            </span>
                          </li>
                        );
                      })}
                    </ul>

                    <div className="rounded-2xl bg-amber-500/10 p-3.5">
                      <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-amber-800 dark:text-amber-200">
                        <Gem size={14} aria-hidden /> {t("whatsNew.premiumHeading")}
                      </div>
                      <ul className="mt-2.5 space-y-2.5">
                        {premium.map((h) => {
                          const Icon = ICONS[h.icon];
                          return (
                            <li key={h.icon} className="flex gap-2.5">
                              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-amber-500/20 text-amber-800 dark:text-amber-200">
                                <Icon size={14} aria-hidden />
                              </span>
                              <span className="min-w-0 text-[12.5px] leading-6 text-amber-900/90 dark:text-amber-100/90">
                                <b className="font-semibold">{h[lang][0]}</b> — {h[lang][1]}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                      <p className="mt-2.5 text-[11.5px] leading-5 text-amber-800/80 dark:text-amber-200/80">{t("whatsNew.premium")}</p>
                    </div>
                  </div>
                ) : (
                  <ul className="divide-y divide-zinc-200 overflow-hidden rounded-2xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
                    {RELEASE_NOTES.map((rel, i) => {
                      const isOpen = openVersion === rel.version;
                      return (
                        <li key={rel.version}>
                          <button
                            type="button"
                            aria-expanded={isOpen}
                            onClick={() => setOpenVersion(isOpen ? null : rel.version)}
                            className="flex w-full items-center gap-2 px-3.5 py-2.5 text-start text-[13px] outline-none transition-colors hover:bg-zinc-50 focus-visible:bg-zinc-50 dark:hover:bg-zinc-900 dark:focus-visible:bg-zinc-900"
                          >
                            <span className="font-semibold tabular-nums text-zinc-900 dark:text-zinc-100" dir="ltr">v{rel.version}</span>
                            {i === 0 ? (
                              <span className="rounded-full bg-blue-500/10 px-2 py-0.5 text-[10.5px] font-semibold text-blue-700 dark:text-blue-300">
                                {t("whatsNew.current")}
                              </span>
                            ) : null}
                            <span className="text-[11.5px] tabular-nums text-zinc-400" dir="ltr">{rel.date}</span>
                            <span className="ms-auto text-[11.5px] text-zinc-500">{t("whatsNew.changesCount", { count: num(rel[lang].length) })}</span>
                            <ChevronDown size={15} className={`shrink-0 text-zinc-400 transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden />
                          </button>
                          {isOpen ? (
                            <ul className="space-y-1.5 px-3.5 pb-3">
                              {rel[lang].map((text) => (
                                <li key={text} className="flex gap-2 text-[12.5px] leading-6 text-zinc-600 dark:text-zinc-400">
                                  <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-400" aria-hidden />
                                  <span className="min-w-0">{text}</span>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-zinc-100 px-6 py-4 sm:px-8 dark:border-zinc-900">
                <button
                  ref={startRef}
                  type="button"
                  onClick={close}
                  className="group inline-flex h-11 items-center gap-2 rounded-xl bg-blue-600 px-5 text-[14px] font-semibold text-white outline-none transition-colors hover:bg-blue-500 focus-visible:ring-4 focus-visible:ring-blue-500/30"
                >
                  {t("whatsNew.start")}
                  <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5" aria-hidden />
                </button>
                {tab === "latest" ? (
                  <button
                    type="button"
                    onClick={() => setTab("all")}
                    className="inline-flex h-11 items-center gap-2 rounded-xl px-4 text-[13px] font-medium text-zinc-600 outline-none hover:bg-zinc-100 focus-visible:ring-2 focus-visible:ring-blue-500/50 dark:text-zinc-300 dark:hover:bg-zinc-900"
                  >
                    {t("whatsNew.changelog")}
                  </button>
                ) : (
                  <a
                    href="https://github.com/neoauroraproject/hmpanel/blob/main/CHANGELOG.md"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-11 items-center gap-2 rounded-xl px-4 text-[13px] font-medium text-zinc-600 outline-none hover:bg-zinc-100 focus-visible:ring-2 focus-visible:ring-blue-500/50 dark:text-zinc-300 dark:hover:bg-zinc-900"
                  >
                    <ExternalLink size={14} aria-hidden /> GitHub
                  </a>
                )}
              </div>
            </div>

            {/* Visual column */}
            <div className="relative hidden overflow-clip bg-zinc-950 md:block">
              <div className="pointer-events-none absolute -top-24 start-0 h-80 w-80 rounded-full bg-blue-600/40 blur-[90px]" aria-hidden />
              <div className="pointer-events-none absolute -bottom-24 end-0 h-80 w-80 rounded-full bg-cyan-400/25 blur-[90px]" aria-hidden />
              {/* eslint-disable-next-line @next/next/no-img-element -- static preview image */}
              <img
                src="/brand/v3-preview.webp"
                alt=""
                aria-hidden
                className="absolute start-10 top-16 w-[150%] max-w-none rounded-2xl border border-white/10 shadow-[0_40px_80px_-30px_rgb(0_0_0/0.9)]"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-zinc-950 via-zinc-950/85 to-transparent px-8 pb-8 pt-24 text-white">
                <div className="text-5xl font-black tracking-tight tabular-nums rtl:text-right" dir="ltr">v{version}</div>
                <div className="mt-2 text-[13px] text-zinc-400">
                  {t("whatsNew.statsLine", { versions: num(RELEASE_NOTES.length), changes: num(totalChanges) })}
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
