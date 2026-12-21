"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertOctagon, Clock, Power, X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/i18n";
import { useToast } from "@/components/toast";

type AutoCleanup = {
  enabled: boolean;
  daysAfterExpiry: number;
  enabledAt: string | null;
  lastRunAt: string | null;
  lastDeleted: number;
  totalDeleted: number;
  dueNow: number;
};

const CONFIRM_WORD = "DELETE";

/** Main admin: hourly automatic cleanup of long-expired clients, behind a serious warning. */
export function AutoCleanupCard() {
  const t = useT();
  const qc = useQueryClient();
  const toast = useToast((s) => s.push);
  const [warnOpen, setWarnOpen] = useState(false);
  const [ack, setAck] = useState(false);
  const [typed, setTyped] = useState("");
  const [days, setDays] = useState("");

  const { data } = useQuery({
    queryKey: ["auto-cleanup"],
    queryFn: async () => (await api.get<AutoCleanup>("/cleanup/auto")).data,
  });
  useEffect(() => {
    if (data) setDays(String(data.daysAfterExpiry));
  }, [data]);

  const save = useMutation({
    mutationFn: async (body: { enabled?: boolean; daysAfterExpiry?: number; confirm?: string }) =>
      (await api.put<AutoCleanup>("/cleanup/auto", body)).data,
    onSuccess: (d) => {
      qc.setQueryData(["auto-cleanup"], d);
      toast(t(d.enabled ? "cleanup.auto.enabledToast" : "cleanup.auto.savedToast"), "success");
      setWarnOpen(false);
      setAck(false);
      setTyped("");
    },
    onError: (err: any) => toast(err.response?.data?.message || t("common.actionFailed"), "error"),
  });

  if (!data) return null;
  const daysNum = Math.max(1, Math.floor(Number(days) || 0));
  const daysChanged = daysNum !== data.daysAfterExpiry;

  return (
    <>
      <section
        className={`mb-6 rounded-2xl border p-4 sm:p-5 ${
          data.enabled
            ? "border-red-500/40 bg-red-500/[0.06]"
            : "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/50"
        }`}
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <span
            className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${
              data.enabled ? "bg-red-600 text-white" : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
            }`}
          >
            <Clock size={20} />
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">{t("cleanup.auto.title")}</h3>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  data.enabled ? "bg-red-600 text-white" : "bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                }`}
              >
                {data.enabled ? t("cleanup.auto.on") : t("cleanup.auto.off")}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {t("cleanup.auto.description", { days: data.daysAfterExpiry })}
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-xs text-zinc-500">
              <span>{t("cleanup.auto.dueNow", { count: data.dueNow })}</span>
              {data.lastRunAt ? (
                <span>{t("cleanup.auto.lastRun", { date: formatDateTime(data.lastRunAt), count: data.lastDeleted })}</span>
              ) : null}
              {data.totalDeleted ? <span>{t("cleanup.auto.total", { count: data.totalDeleted })}</span> : null}
            </div>
          </div>
          <div className="flex shrink-0 flex-col gap-2 sm:w-56">
            <label className="flex items-center gap-2 text-xs text-zinc-500">
              <span className="shrink-0">{t("cleanup.auto.daysLabel")}</span>
              <input
                type="number"
                min={1}
                max={3650}
                value={days}
                onChange={(e) => setDays(e.target.value)}
                className="h-9 w-full min-w-0 rounded-lg border border-zinc-300 bg-white px-2 text-sm text-zinc-900 outline-none focus:border-blue-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </label>
            {daysChanged ? (
              <button
                type="button"
                disabled={save.isPending}
                onClick={() => save.mutate({ daysAfterExpiry: daysNum })}
                className="h-9 rounded-lg border border-zinc-300 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                {t("common.save")}
              </button>
            ) : null}
            {data.enabled ? (
              <button
                type="button"
                disabled={save.isPending}
                onClick={() => save.mutate({ enabled: false })}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-zinc-900 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-900"
              >
                <Power size={15} /> {t("cleanup.auto.turnOff")}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setWarnOpen(true)}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-red-500/40 text-sm font-semibold text-red-600 hover:bg-red-500/10 dark:text-red-400"
              >
                <Power size={15} /> {t("cleanup.auto.turnOn")}
              </button>
            )}
          </div>
        </div>
      </section>

      <AnimatePresence>
        {warnOpen ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[110] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
            onClick={() => setWarnOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.95, y: 10 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 10 }}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="auto-cleanup-warn"
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border-2 border-red-500/60 bg-white shadow-2xl dark:bg-zinc-900"
            >
              <div className="flex items-start gap-3 bg-red-600 p-5 text-white">
                <AlertOctagon size={28} className="shrink-0" />
                <div className="min-w-0 flex-1">
                  <h2 id="auto-cleanup-warn" className="text-lg font-bold">{t("cleanup.auto.warnTitle")}</h2>
                  <p className="mt-1 text-sm text-white/90">{t("cleanup.auto.warnSubtitle")}</p>
                </div>
                <button type="button" onClick={() => setWarnOpen(false)} aria-label={t("common.close")} className="rounded-full p-1 hover:bg-white/15">
                  <X size={18} />
                </button>
              </div>
              <div className="space-y-4 p-5">
                <ul className="list-disc space-y-2 ps-5 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                  <li>{t("cleanup.auto.warn1", { days: daysNum })}</li>
                  <li className="font-semibold text-red-600 dark:text-red-400">{t("cleanup.auto.warn2")}</li>
                  <li>{t("cleanup.auto.warn3")}</li>
                  <li>{t("cleanup.auto.warn4")}</li>
                  <li>{t("cleanup.auto.warn5", { count: data.dueNow })}</li>
                </ul>
                <p className="rounded-xl bg-zinc-100 p-3 text-xs leading-relaxed text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                  {t("cleanup.auto.disclaimer")}
                </p>
                <label className="flex cursor-pointer items-start gap-3">
                  <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5 size-4 rounded border-zinc-400 text-red-600" />
                  <span className="text-sm font-medium text-zinc-800 dark:text-zinc-100">{t("cleanup.auto.ack")}</span>
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs text-zinc-500">{t("cleanup.auto.typeToConfirm", { word: CONFIRM_WORD })}</span>
                  <input
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                    dir="ltr"
                    autoComplete="off"
                    className="h-11 w-full rounded-lg border border-zinc-300 bg-white px-3 font-mono text-sm tracking-widest outline-none focus:border-red-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    placeholder={CONFIRM_WORD}
                  />
                </label>
                <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={() => setWarnOpen(false)}
                    className="h-11 rounded-lg px-4 text-sm font-semibold text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    {t("common.cancel")}
                  </button>
                  <button
                    type="button"
                    disabled={!ack || typed.trim().toUpperCase() !== CONFIRM_WORD || save.isPending}
                    onClick={() => save.mutate({ enabled: true, daysAfterExpiry: daysNum, confirm: typed.trim() })}
                    className="h-11 rounded-lg bg-red-600 px-5 text-sm font-bold text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {t("cleanup.auto.confirmOn")}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
