"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Download, X } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/store/auth";
import { useT } from "@/i18n";

type UpdateInfo = { hasUpdate?: boolean; latestVersion?: string; currentVersion?: string };

const SNOOZE_KEY = "hm-update-snooze";
const SNOOZE_MS = 24 * 60 * 60 * 1000;

function snoozed(version: string) {
  try {
    const raw = JSON.parse(localStorage.getItem(SNOOZE_KEY) || "null") as { v?: string; until?: number } | null;
    return !!raw && raw.v === version && Number(raw.until) > Date.now();
  } catch {
    return false;
  }
}

/**
 * v3.1: when a newer panel version is out, ask the main admin once a day whether to
 * update. "Update" opens Settings → About, where the one-click update button lives.
 */
export function UpdateAvailableModal() {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const isSuper = useAuth((s) => s.admin?.role === "SUPER_ADMIN");
  const [dismissed, setDismissed] = useState<string | null>(null);

  const { data } = useQuery<UpdateInfo>({
    queryKey: ["check-update"],
    queryFn: async () => (await api.get<UpdateInfo>("/settings/check-update")).data,
    enabled: isSuper,
    staleTime: 30 * 60_000,
    refetchInterval: 60 * 60_000,
    retry: false,
  });

  const version = data?.latestVersion || "";
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const open =
    ready &&
    isSuper &&
    !!data?.hasUpdate &&
    !!version &&
    dismissed !== version &&
    !pathname?.startsWith("/settings") &&
    !snoozed(version);

  const later = () => {
    try {
      localStorage.setItem(SNOOZE_KEY, JSON.stringify({ v: version, until: Date.now() + SNOOZE_MS }));
    } catch {
      /* private mode: dismiss for this session only */
    }
    setDismissed(version);
  };
  const update = () => {
    setDismissed(version);
    router.push("/settings?tab=about");
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && later();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          className="fixed inset-0 z-[85] flex items-end justify-center bg-black/50 p-4 backdrop-blur-sm sm:items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={later}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="update-available-title"
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.25, ease: [0.2, 0.8, 0.2, 1] }}
            className="relative w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl dark:bg-zinc-950"
          >
            <div className="relative overflow-hidden bg-gradient-to-br from-blue-600 to-indigo-700 px-6 pb-6 pt-7 text-white">
              <div className="pointer-events-none absolute -end-10 -top-10 h-40 w-40 rounded-full bg-white/15 blur-2xl" aria-hidden />
              <button
                type="button"
                onClick={later}
                aria-label={t("common.close")}
                className="absolute end-3 top-3 grid h-9 w-9 place-items-center rounded-full text-white/80 hover:bg-white/15"
              >
                <X size={16} />
              </button>
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/15">
                <Download size={22} aria-hidden />
              </span>
              <h2 id="update-available-title" className="mt-4 text-xl font-bold">
                {t("updateModal.title")}
              </h2>
              <p className="mt-1 text-sm text-white/85">{t("updateModal.subtitle")}</p>
              <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-sm font-semibold tabular-nums" dir="ltr">
                {data?.currentVersion ? <span className="opacity-75">v{String(data.currentVersion).replace(/^v/, "")}</span> : null}
                <ArrowRight size={14} aria-hidden />
                <span>{version}</span>
              </div>
            </div>
            <div className="space-y-4 p-6">
              <p className="text-sm leading-7 text-zinc-600 dark:text-zinc-300">{t("updateModal.body")}</p>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={later}
                  className="h-11 rounded-xl px-4 text-sm font-semibold text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900"
                >
                  {t("updateModal.later")}
                </button>
                <button
                  type="button"
                  autoFocus
                  onClick={update}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-bold text-white shadow-lg shadow-blue-600/25 hover:bg-blue-500"
                >
                  <Download size={16} aria-hidden /> {t("updateModal.update")}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
