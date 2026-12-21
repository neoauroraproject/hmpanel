"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, ChevronUp, Inbox, Settings2, Trash2, X } from "lucide-react";
import { api } from "@/lib/api";
import { formatBytes, formatDateTime } from "@/lib/format";
import { useT } from "@/i18n";
import { useToast } from "@/components/toast";

type RefundRequest = {
  id: string;
  adminId: string;
  adminUsername: string | null;
  panelName: string | null;
  clientEmail: string;
  amount: string;
  reason: "expired" | "expiring" | "low_traffic" | string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  snapshot?: { total?: string; used?: string; expiryTime?: string } | null;
  decidedByUsername: string | null;
  decidedAt: string | null;
  createdAt: string;
};

type Settings = { enabled: boolean; daysLeft: number; remainingGb: number };

const STATUSES = ["PENDING", "APPROVED", "REJECTED", "ALL"] as const;

/**
 * Main admin: traffic refunds from clients a reseller deleted near (or after) the end,
 * waiting for approval (v3.1). Also holds the rules for when approval is needed.
 */
export function RefundRequestsPanel() {
  const t = useT();
  const qc = useQueryClient();
  const toast = useToast((s) => s.push);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("PENDING");
  const [page, setPage] = useState(1);
  const [showSettings, setShowSettings] = useState(false);

  const count = useQuery({
    queryKey: ["refund-requests", "count"],
    queryFn: async () => (await api.get<{ pending: number }>("/traffic/refund-requests/count")).data,
    refetchInterval: 60_000,
  });
  const list = useQuery({
    queryKey: ["refund-requests", status, page],
    queryFn: async () =>
      (
        await api.get<{ items: RefundRequest[]; total: number; pending: number; pageSize: number }>(
          `/traffic/refund-requests?status=${status}&page=${page}&pageSize=10`,
        )
      ).data,
    enabled: open,
  });
  const settings = useQuery({
    queryKey: ["refund-requests", "settings"],
    queryFn: async () => (await api.get<Settings>("/traffic/refund-requests/settings")).data,
    enabled: open,
  });

  const [draft, setDraft] = useState<Settings | null>(null);
  useEffect(() => {
    if (settings.data) setDraft(settings.data);
  }, [settings.data]);

  const saveSettings = useMutation({
    mutationFn: async (s: Settings) => (await api.put<Settings>("/traffic/refund-requests/settings", s)).data,
    onSuccess: (s) => {
      qc.setQueryData(["refund-requests", "settings"], s);
      toast(t("refundRequests.settingsSaved"), "success");
    },
    onError: () => toast(t("common.actionFailed"), "error"),
  });

  const decide = useMutation({
    mutationFn: async ({ id, approve }: { id: string; approve: boolean }) =>
      (await api.post(`/traffic/refund-requests/${id}/${approve ? "approve" : "reject"}`, {})).data,
    onSuccess: (_d, v) => {
      toast(t(v.approve ? "refundRequests.approved" : "refundRequests.rejected"), "success");
      qc.invalidateQueries({ queryKey: ["refund-requests"] });
      qc.invalidateQueries({ queryKey: ["traffic"] });
    },
    onError: (err: any) => toast(err.response?.data?.message || t("common.actionFailed"), "error"),
  });

  const pending = count.data?.pending ?? 0;
  const totalPages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1;

  return (
    <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/50">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 p-4 text-start"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400">
          <Trash2 size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-50">
            {t("refundRequests.title")}
            {pending > 0 ? (
              <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[11px] font-bold text-white tabular-nums">{pending}</span>
            ) : null}
          </span>
          <span className="block text-xs text-zinc-500">{t("refundRequests.subtitle")}</span>
        </span>
        {open ? <ChevronUp size={18} className="text-zinc-400" /> : <ChevronDown size={18} className="text-zinc-400" />}
      </button>

      {open ? (
        <div className="space-y-4 border-t border-zinc-200 p-4 dark:border-zinc-800">
          <div className="flex flex-wrap items-center gap-2">
            <div className="hide-scrollbar flex gap-1 overflow-x-auto rounded-full bg-zinc-100 p-1 dark:bg-zinc-800/60">
              {STATUSES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setStatus(s);
                    setPage(1);
                  }}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                    status === s
                      ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-white"
                      : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                  }`}
                >
                  {t(`refundRequests.status.${s}`)}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowSettings((v) => !v)}
              className="ms-auto inline-flex items-center gap-1.5 rounded-full border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <Settings2 size={14} /> {t("refundRequests.rules")}
            </button>
          </div>

          {showSettings && draft ? (
            <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950/40">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
                  className="mt-0.5 size-4 rounded border-zinc-400 text-blue-600"
                />
                <span>
                  <span className="block text-sm font-medium text-zinc-800 dark:text-zinc-100">{t("refundRequests.enable")}</span>
                  <span className="block text-xs text-zinc-500">{t("refundRequests.enableHint")}</span>
                </span>
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-xs text-zinc-500">{t("refundRequests.daysLeft")}</span>
                  <input
                    type="number"
                    min={0}
                    max={365}
                    value={draft.daysLeft}
                    disabled={!draft.enabled}
                    onChange={(e) => setDraft({ ...draft, daysLeft: Number(e.target.value) })}
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs text-zinc-500">{t("refundRequests.remainingGb")}</span>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={draft.remainingGb}
                    disabled={!draft.enabled}
                    onChange={(e) => setDraft({ ...draft, remainingGb: Number(e.target.value) })}
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </label>
              </div>
              <p className="text-[11px] leading-relaxed text-zinc-500">{t("refundRequests.rulesHint")}</p>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => saveSettings.mutate(draft)}
                  disabled={saveSettings.isPending}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  {saveSettings.isPending ? t("common.saving") : t("common.save")}
                </button>
              </div>
            </div>
          ) : null}

          {list.isLoading ? (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-20 animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800/60" />
              ))}
            </div>
          ) : !list.data?.items.length ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-zinc-500">
              <Inbox size={28} className="text-zinc-300 dark:text-zinc-600" />
              {t("refundRequests.empty")}
            </div>
          ) : (
            <ul className="space-y-2">
              {list.data.items.map((r) => {
                const used = Number(r.snapshot?.used ?? 0);
                const total = Number(r.snapshot?.total ?? 0);
                const expiry = Number(r.snapshot?.expiryTime ?? 0);
                return (
                  <li
                    key={r.id}
                    className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-3 sm:flex-row sm:items-center dark:border-zinc-800"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-mono text-sm font-semibold text-zinc-800 dark:text-zinc-100" dir="ltr">
                          {r.clientEmail}
                        </span>
                        <span className="rounded-full bg-amber-500/12 px-2 py-0.5 text-[10.5px] font-semibold text-amber-700 dark:text-amber-300">
                          {t(`refundRequests.reason.${r.reason}`)}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-zinc-500">
                        <span>
                          {t("refundRequests.reseller")}: <b className="font-semibold text-zinc-700 dark:text-zinc-300">{r.adminUsername ?? "—"}</b>
                        </span>
                        {r.panelName ? <span>{r.panelName}</span> : null}
                        {total > 0 ? (
                          <span dir="ltr">
                            {formatBytes(used)} / {formatBytes(total)}
                          </span>
                        ) : null}
                        {expiry > 0 ? <span>{t("refundRequests.expiry", { date: formatDateTime(expiry) })}</span> : null}
                        <span>{formatDateTime(r.createdAt)}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 sm:justify-end">
                      <span className="me-auto text-sm font-bold text-emerald-600 tabular-nums sm:me-2 dark:text-emerald-400" dir="ltr">
                        +{formatBytes(Number(r.amount))}
                      </span>
                      {r.status === "PENDING" ? (
                        <>
                          <button
                            type="button"
                            disabled={decide.isPending}
                            onClick={() => {
                              if (confirm(t("refundRequests.rejectConfirm", { email: r.clientEmail }))) decide.mutate({ id: r.id, approve: false });
                            }}
                            className="inline-flex h-9 items-center gap-1 rounded-lg border border-zinc-200 px-3 text-xs font-semibold text-zinc-600 hover:bg-rose-500/10 hover:text-rose-600 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300"
                          >
                            <X size={14} /> {t("refundRequests.reject")}
                          </button>
                          <button
                            type="button"
                            disabled={decide.isPending}
                            onClick={() => decide.mutate({ id: r.id, approve: true })}
                            className="inline-flex h-9 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                          >
                            <Check size={14} /> {t("refundRequests.approve")}
                          </button>
                        </>
                      ) : (
                        <span
                          className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                            r.status === "APPROVED"
                              ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                              : "bg-zinc-500/12 text-zinc-600 dark:text-zinc-300"
                          }`}
                          title={r.decidedByUsername ? `${r.decidedByUsername} · ${r.decidedAt ? formatDateTime(r.decidedAt) : ""}` : undefined}
                        >
                          {t(`refundRequests.status.${r.status}`)}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {totalPages > 1 ? (
            <div className="flex items-center justify-center gap-2 text-xs text-zinc-500">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded-lg border border-zinc-200 px-3 py-1.5 disabled:opacity-40 dark:border-zinc-700"
              >
                {t("common.previous")}
              </button>
              <span className="tabular-nums">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-zinc-200 px-3 py-1.5 disabled:opacity-40 dark:border-zinc-700"
              >
                {t("common.next")}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
