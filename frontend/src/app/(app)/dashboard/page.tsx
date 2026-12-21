"use client";

import { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { EditClientModal } from "../clients/page";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AreaChart, Area, BarChart, Bar,
  PieChart, Pie, Cell, Legend,
  XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from "recharts";
import {
  Server, UserCog, Users, HardDrive, CalendarDays, DollarSign,
  Activity, Wifi, Bell, AlertTriangle, DatabaseBackup, ArchiveX
} from "lucide-react";

import type { Overview, SeriesPoint, Trends, Monitoring } from "@/lib/types";
import { formatBytes, formatDateTime } from "@/lib/format";
import { Card, Spinner, ErrorBox, Badge } from "@/components/ui";
import { PluginSlot } from "@/components/PluginSlot";
import { CommunityAdsCard } from "@/components/CommunityAdsCard";
import { useToast } from "@/components/toast";
import { useAuth } from "@/store/auth";
import { useLicenseActivation } from "@/hooks/useLicenseActivation";
import { useT } from "@/i18n";
import { io } from "socket.io-client";
import { useUiStyle } from "@/store/uiStyle";
import { ModernSuperDashboard, ModernResellerHero } from "./ModernDashboard";
import { ResellerTopUpCard } from "./ResellerTopUpCard";
import { resellerAlerts } from "./reseller-alerts";
import { useAppNav } from "@/hooks/useAppNav";

const GB = 1024 ** 3;
const tip = {
  contentStyle: { background: "#18181b", border: "1px solid #3f3f46", borderRadius: 8, color: "#fafafa", fontSize: 12 },
  labelStyle: { color: "#a1a1aa" },
};

function Kpi({
  icon: Icon, tone, label, value, parts,
}: {
  icon: typeof Server; tone: string; label: string; value: React.ReactNode;
  parts?: { label: string; value: React.ReactNode; tone?: string }[];
}) {
  return (
    <Card>
      <div className="flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400">
        <Icon size={16} className={tone} /> {label}
      </div>
      <div className="mt-2 text-2xl font-semibold text-zinc-900 dark:text-zinc-50">{value}</div>
      {parts && (
        <div className="mt-3 flex gap-4 text-xs">
          {parts.map((p) => (
            <span key={p.label} className={p.tone ?? "text-zinc-500 dark:text-zinc-400"}>
              <span className="font-medium text-zinc-700 dark:text-zinc-200">{p.value}</span> {p.label}
            </span>
          ))}
        </div>
      )}
    </Card>
  );
}

type RevenueBucket = { toman: number; usd: number };
type RevenueSummary = {
  recharge: RevenueBucket;
  store: RevenueBucket;
  digital: RevenueBucket;
  wallet: RevenueBucket;
  total: RevenueBucket;
};

function RevenueCard({ revenue }: { revenue?: RevenueSummary }) {
  const t = useT();
  const money = (b?: RevenueBucket) => {
    const toman = Number(b?.toman || 0);
    const usd = Number(b?.usd || 0);
    const parts: string[] = [];
    if (toman > 0 || usd <= 0) parts.push(t("dashboard.revenueToman", { n: Math.round(toman).toLocaleString() }));
    if (usd > 0) parts.push(t("dashboard.revenueUsd", { n: usd.toLocaleString(undefined, { maximumFractionDigits: 2 }) }));
    return parts.join(" · ");
  };
  const rows: { key: keyof RevenueSummary; label: string; dot: string }[] = [
    { key: "recharge", label: t("dashboard.revenueRecharge"), dot: "bg-amber-400" },
    { key: "store", label: t("dashboard.revenueStore"), dot: "bg-blue-400" },
    { key: "digital", label: t("dashboard.revenueDigital"), dot: "bg-violet-400" },
    { key: "wallet", label: t("dashboard.revenueWallet"), dot: "bg-emerald-400" },
  ];
  return (
    <Card className="border-emerald-500/25 bg-gradient-to-br from-emerald-500/[0.06] to-transparent sm:col-span-2">
      <div className="flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400">
        <DollarSign size={16} className="text-emerald-400" /> {t("dashboard.revenueTotal")}
      </div>
      <div className="mt-2 text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-50" dir="ltr">
        {money(revenue?.total)}
      </div>
      <div className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-2">
        {rows.map((r) => (
          <div key={r.key} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-zinc-500 dark:text-zinc-400">
              <span className={`h-1.5 w-1.5 rounded-full ${r.dot}`} />
              {r.label}
            </span>
            <span className="font-medium tabular-nums text-zinc-700 dark:text-zinc-200" dir="ltr">
              {money(revenue?.[r.key])}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-zinc-400">{t("dashboard.revenueHint")}</p>
    </Card>
  );
}

/** Premium → aggregate revenue; Community → sponsored ad strip (no revenue module). */
function RevenueOrAdsSlot({ revenue }: { revenue?: RevenueSummary }) {
  const { licenseQuery } = useLicenseActivation();
  const isPremium =
    licenseQuery.data?.edition === "PREMIUM" &&
    licenseQuery.data?.status !== "community" &&
    licenseQuery.data?.mode !== "disabled";

  if (!licenseQuery.data && (licenseQuery.isLoading || licenseQuery.isFetching)) {
    return (
      <div
        className="sm:col-span-2 h-[7.5rem] animate-pulse rounded-2xl border border-zinc-200/80 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/40"
        aria-hidden
      />
    );
  }

  if (isPremium) return <RevenueCard revenue={revenue} />;
  return <CommunityAdsCard />;
}

function MetricBar({ label, pct }: { label: string; pct: number }) {
  const color = pct > 85 ? "bg-red-500" : pct > 65 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs">
        <span className="text-zinc-500 dark:text-zinc-400">{label}</span>
        <span className="text-zinc-600 dark:text-zinc-300">{pct.toFixed(0)}%</span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-zinc-100 dark:bg-zinc-800">
        <div className={`h-1.5 rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function isExternalPanelAlert(x: { panelType?: string }) {
  return x.panelType === "eylan" || x.panelType === "pasarguard";
}

function AlertsSection({ monData }: { monData: Monitoring | undefined }) {
  const t = useT();
  const offlinePanels = (monData?.xray ?? []).filter(
    (x) => x.status !== "running" && !isExternalPanelAlert(x),
  );
  const failedJobs = monData?.failedJobs ?? 0;
  const hasAlerts = offlinePanels.length > 0 || failedJobs > 0;

  return (
    <Card>
      <div className="flex items-center gap-2">
        <Bell size={18} className={hasAlerts ? "text-red-400 animate-pulse" : "text-zinc-500 dark:text-zinc-400"} />
        <h2 className="font-medium text-zinc-800 dark:text-zinc-100">{t("dashboard.alertsTitle")}</h2>
      </div>
      <div className="mt-4 space-y-3">
        {offlinePanels.map((p) => (
          <div key={p.panel} className="flex items-center justify-between rounded-lg bg-red-500/10 border border-red-500/20 p-3 text-sm text-red-200">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="text-red-400" />
              <span>
              {t("dashboard.panelOffline", { panel: p.panel })}
            </span>
            </div>
            <Badge tone="red">{t("common.offline")}</Badge>
          </div>
        ))}
        {failedJobs > 0 && (
          <div className="flex items-center justify-between rounded-lg bg-amber-500/10 border border-amber-500/20 p-3 text-sm text-amber-200">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="text-amber-400" />
              <span>{t("dashboard.failedSyncJobs", { count: failedJobs })}</span>
            </div>
            <Badge tone="red">{t("dashboard.failedCount", { count: failedJobs })}</Badge>
          </div>
        )}
        {!hasAlerts && (
          <div className="flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400 p-1">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            {t("dashboard.allSystemsNormal")}
          </div>
        )}
      </div>
    </Card>
  );
}

export default function DashboardPage() {
  const admin = useAuth((s) => s.admin);
  const isSuper = admin?.role === "SUPER_ADMIN";
  if (!isSuper) return <ResellerDashboard />;
  return <SuperDashboard />;
}

function SuperDashboard() {
  const t = useT();
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast((s) => s.push);
  const [range, setRange] = useState<"24h" | "7d" | "30d">("24h");
  const [pieRange, setPieRange] = useState<"allTime" | "24h">("allTime");
  const admin = useAuth((s) => s.admin);
  const { modern } = useUiStyle();

  const overview = useQuery({ queryKey: ["overview"], queryFn: async () => (await api.get<any>("/stats/overview")).data });
  const series = useQuery({ queryKey: ["series", range], queryFn: async () => (await api.get<SeriesPoint[]>(`/stats/traffic-series?range=${range}`)).data });
  const trends = useQuery({ queryKey: ["trends"], queryFn: async () => (await api.get<Trends>("/stats/trends")).data });
  const mon = useQuery({ queryKey: ["monitoring"], queryFn: async () => (await api.get<Monitoring>("/stats/monitoring")).data, refetchInterval: 15000 });
  const sysQuery = useQuery({ queryKey: ["system"], queryFn: async () => (await api.get<any>("/stats/system")).data, refetchInterval: 5000 });

  const [livePanels, setLivePanels] = useState<any[]>([]);

  useEffect(() => {
    const socket = io({ transports: ["websocket"], path: "/socket.io/" });
    socket.on("live-speed", (data) => {
      if (Array.isArray(data)) {
        // Stable sort by panelName to prevent reordering on each broadcast
        setLivePanels([...data].sort((a, b) =>
          String(a.panelName).localeCompare(String(b.panelName))
        ));
      }
    });
    return () => { socket.disconnect(); };
  }, []);

  if (overview.isLoading) return <Spinner />;
  if (overview.error) return <ErrorBox message={t("dashboard.loadFailed")} />;
  const o = overview.data!;

  const seriesData = (series.data ?? []).map((p) => ({ label: p.label, bytes: p.bytes }));
  
  const processPieData = (data: any[], max: number = 5) => {
    const raw = data.map((d: any) => ({ name: d.name.replace("inbound-", ""), bytes: d.bytes })).sort((a, b) => b.bytes - a.bytes);
    if (raw.length <= max) return raw;
    const top = raw.slice(0, max);
    const other = raw.slice(max).reduce((sum, d) => sum + d.bytes, 0);
    return [...top, { name: t("dashboard.other"), bytes: other }];
  };

  const trendsData = trends.data?.[pieRange === "24h" ? "last24h" : "allTime"];
  const adminData = processPieData(trendsData?.byAdmin ?? []);
  const inboundData = processPieData(trendsData?.byInbound ?? []);
  const modeData = processPieData(trendsData?.byTrafficMode ?? []);
  
  const sys = sysQuery.data;

  const totalRangeTraffic = seriesData.reduce((sum, p) => sum + p.bytes, 0);

  if (modern) {
    return (
      <ModernSuperDashboard
        username={admin?.username ?? ""}
        overview={o}
        sys={sys}
        mon={mon.data}
        seriesData={seriesData}
        totalRangeTraffic={totalRangeTraffic}
        range={range}
        setRange={setRange}
        pieRange={pieRange}
        setPieRange={setPieRange}
        adminData={adminData}
        inboundData={inboundData}
        newClients={trends.data?.allTime?.newClients ?? []}
        livePanels={livePanels}
        revenueSlot={<RevenueOrAdsSlot revenue={o.revenue} />}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">{t("dashboard.title")}</h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{t("dashboard.superSubtitle")}</p>
        </div>
        
        {sys && (
          <div className="flex gap-5 items-center rounded-xl bg-white dark:bg-zinc-950/50 border border-zinc-200 dark:border-zinc-800/80 p-3.5 shadow-sm max-w-max">
            <div className="flex items-center gap-2 text-zinc-500 dark:text-zinc-400 border-r border-zinc-200 dark:border-zinc-800 pr-5">
              <Server size={18} />
              <span className="hidden sm:inline text-xs font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">{t("dashboard.hostNode")}</span>
            </div>
            <div className="flex items-center gap-6">
              <div className="flex flex-col gap-1.5 w-[72px]">
                <div className="flex justify-between text-[10px] text-zinc-500 font-medium"><span>{t("dashboard.cpu")}</span><span>{sys.cpu.toFixed(0)}%</span></div>
                <div className="h-1.5 w-full bg-zinc-100 dark:bg-zinc-900 rounded-full overflow-hidden"><div className="h-full bg-blue-500" style={{ width: `${sys.cpu}%` }} /></div>
              </div>
              <div className="flex flex-col gap-1.5 w-[72px]">
                <div className="flex justify-between text-[10px] text-zinc-500 font-medium"><span>{t("dashboard.ram")}</span><span>{sys.ram.toFixed(0)}%</span></div>
                <div className="h-1.5 w-full bg-zinc-100 dark:bg-zinc-900 rounded-full overflow-hidden"><div className="h-full bg-purple-500" style={{ width: `${sys.ram}%` }} /></div>
              </div>
              <div className="flex flex-col gap-1.5 w-[72px]">
                <div className="flex justify-between text-[10px] text-zinc-500 font-medium"><span>{t("dashboard.disk")}</span><span>{sys.disk.toFixed(0)}%</span></div>
                <div className="h-1.5 w-full bg-zinc-100 dark:bg-zinc-900 rounded-full overflow-hidden"><div className="h-full bg-amber-500" style={{ width: `${sys.disk}%` }} /></div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* System Alerts */}
      <AlertsSection monData={mon.data} />

      <div className="pt-6">
        <div className="mb-4 border-b border-zinc-200 dark:border-zinc-800 pb-2">
          <h2 className="text-lg font-semibold text-zinc-800 dark:text-zinc-100 flex items-center gap-2">
            <DollarSign size={18} className="text-blue-400" />
            {t("dashboard.businessAnalytics")}
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">{t("dashboard.businessAnalyticsHint")}</p>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi icon={Server} tone="text-amber-400" label={t("nav.panels")} value={o.panels.total}
          parts={[{ label: t("common.online"), value: o.panels.online, tone: "text-emerald-400" }, { label: t("common.offline"), value: o.panels.offline, tone: "text-red-400" }]} />
        <Kpi icon={UserCog} tone="text-emerald-400" label={t("nav.admins")} value={o.admins.total}
          parts={[{ label: t("common.active"), value: o.admins.active, tone: "text-emerald-400" }, { label: t("common.disabled"), value: o.admins.disabled ?? o.admins.suspended ?? 0, tone: "text-red-400" }]} />
        <Kpi icon={Users} tone="text-blue-400" label={t("nav.clients")} value={o.clients.total}
          parts={[{ label: t("common.active"), value: o.clients.active, tone: "text-emerald-400" }, { label: t("common.expired"), value: o.clients.expired, tone: "text-red-400" }]} />

        <Card className="border-red-500/30 bg-red-500/5">
          <div className="flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400">
            <ArchiveX size={16} className="text-red-400" /> {t("dashboard.cleanupReady")}
          </div>
          <div className="mt-2 flex items-end justify-between">
            <div className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">{o.clients.cleanupCandidates ?? 0}</div>
            <button onClick={() => router.push('/cleanup')} className="min-h-11 cursor-pointer px-1 text-xs font-semibold text-red-500 hover:text-red-400 hover:underline">{t("dashboard.cleanUp")}</button>
          </div>
        </Card>

        <Kpi icon={Activity} tone="text-cyan-400" label={t("dashboard.todaysUsage")} value={o.usage?.today != null ? formatBytes(Number(o.usage.today)) : t("dashboard.unknown")} />
        <Kpi icon={CalendarDays} tone="text-purple-400" label={t("dashboard.monthlyUsage")} value={o.usage?.monthly != null ? formatBytes(Number(o.usage.monthly)) : t("dashboard.unknown")} />
        <RevenueOrAdsSlot revenue={o.revenue} />
      </div>

      {/* Traffic chart with range toggle */}
      <Card>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="font-medium text-zinc-800 dark:text-zinc-100">{t("dashboard.trafficVolume")}</h2>
            <div className="mt-1 flex items-center gap-2">
              <span className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">{formatBytes(totalRangeTraffic)}</span>
              <span className="text-xs text-zinc-500 dark:text-zinc-400">{t("dashboard.totalInPeriod")}</span>
            </div>
          </div>
          <div className="flex gap-1 rounded-lg border border-zinc-200 dark:border-zinc-800 p-0.5">
            {(["24h", "7d", "30d"] as const).map((r) => (
              <button key={r} onClick={() => setRange(r)}
                className={`rounded-md px-3 py-1 text-xs ${range === r ? "bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"}`}>
                {r === "24h" ? t("dashboard.last24hLong") : r === "7d" ? t("dashboard.last7Days") : t("dashboard.last30Days")}
              </button>
            ))}
          </div>
        </div>
        <ResponsiveContainer width="100%" height={260}>
          <AreaChart data={seriesData} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
            <defs>
              <linearGradient id="colorBytes" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.4} />
                <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="#27272a" strokeOpacity={0.4} />
            <XAxis dataKey="label" tick={{ fill: "#71717a", fontSize: 11 }} axisLine={false} tickLine={false} dy={10} minTickGap={30} />
            <YAxis tickFormatter={(v) => formatBytes(Number(v))} tick={{ fill: "#71717a", fontSize: 11 }} axisLine={false} tickLine={false} dx={-10} width={80} />
            <Tooltip 
              formatter={(val: any) => [formatBytes(Number(val)), t("dashboard.traffic")]} 
              contentStyle={{ backgroundColor: "#18181b", borderColor: "#27272a", borderRadius: "8px", boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)", padding: "8px 12px" }}
              itemStyle={{ color: "#e4e4e7", fontWeight: 500 }}
              labelStyle={{ color: "#a1a1aa", marginBottom: "4px" }}
              cursor={{ stroke: '#3f3f46', strokeWidth: 1, strokeDasharray: '4 4' }}
            />
            <Area type="monotone" dataKey="bytes" stroke="#3b82f6" strokeWidth={3} fill="url(#colorBytes)" activeDot={{ r: 6, fill: "#3b82f6", stroke: "#fff", strokeWidth: 2 }} />
          </AreaChart>
        </ResponsiveContainer>
      </Card>

      {/* Trends row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 mb-8">
        <Card className="border-zinc-200 dark:border-zinc-800/60 shadow-sm">
          <div className="mb-6 flex items-center justify-between">
            <h2 className="font-semibold text-zinc-800 dark:text-zinc-100">{t("dashboard.newClients30d")}</h2>
            <div className="h-8 w-8 rounded-full bg-purple-500/10 flex items-center justify-center"><Users size={16} className="text-purple-500"/></div>
          </div>
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={trends.data?.allTime?.newClients ?? []} margin={{ top: 0, right: 0, left: -25, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#27272a" strokeOpacity={0.3} />
              <XAxis dataKey="date" tick={{ fill: "#71717a", fontSize: 10 }} axisLine={false} tickLine={false} dy={8} />
              <YAxis tick={{ fill: "#71717a", fontSize: 10 }} allowDecimals={false} axisLine={false} tickLine={false} />
              <Tooltip 
                cursor={{ fill: "#a855f7", opacity: 0.1 }} 
                contentStyle={{ backgroundColor: "#18181b", borderColor: "#27272a", borderRadius: "8px", padding: "8px 12px" }}
                itemStyle={{ color: "#e4e4e7", fontWeight: 500 }}
              />
              <Bar dataKey="count" name={t("nav.clients")} fill="#a855f7" radius={[4, 4, 0, 0]} maxBarSize={40} />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card className="border-zinc-200 dark:border-zinc-800/60 shadow-sm">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold text-zinc-800 dark:text-zinc-100 flex items-center gap-2">
              {t("dashboard.usageByAdmin")}
            </h2>
            <div className="flex gap-1 rounded-lg border border-zinc-200 dark:border-zinc-800 p-0.5">
              {(["allTime", "24h"] as const).map((r) => (
                <button key={r} onClick={() => setPieRange(r)}
                  className={`rounded-md px-2 py-0.5 text-[10px] ${pieRange === r ? "bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100" : "text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300"}`}>
                  {r === "allTime" ? t("dashboard.allTime") : t("dashboard.last24h")}
                </button>
              ))}
            </div>
          </div>
          {adminData.length === 0 ? (
            <div className="h-[280px] flex items-center justify-center text-zinc-500 text-sm">{t("dashboard.noData")}</div>
          ) : (
          <ResponsiveContainer width="100%" height={280}>
            <PieChart margin={{ top: 0, right: 0, left: 0, bottom: 0 }}>
              <Pie data={adminData} dataKey="bytes" nameKey="name" cx="50%" cy="45%" innerRadius={60} outerRadius={85} paddingAngle={2} stroke="none">
                {adminData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={['#10b981', '#3b82f6', '#8b5cf6', '#f59e0b', '#ef4444', '#ec4899'][index % 6]} />
                ))}
              </Pie>
              <Tooltip
                formatter={(val: any, name: any) => [formatBytes(Number(val)), name]}
                contentStyle={{ backgroundColor: "#18181b", borderColor: "#27272a", borderRadius: "8px", padding: "8px 12px" }}
                itemStyle={{ color: "#e4e4e7", fontWeight: 500 }}
              />
              <Legend
                iconType="circle"
                iconSize={8}
                formatter={(value) => <span style={{ color: '#a1a1aa', fontSize: 11 }}>{value}</span>}
              />
            </PieChart>
          </ResponsiveContainer>
          )}
        </Card>

        <Card className="border-zinc-200 dark:border-zinc-800/60 shadow-sm">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold text-zinc-800 dark:text-zinc-100">{t("dashboard.usageByInbound")}</h2>
            <div className="flex gap-1 rounded-lg border border-zinc-200 dark:border-zinc-800 p-0.5">
              {(["allTime", "24h"] as const).map((r) => (
                <button key={r} onClick={() => setPieRange(r)}
                  className={`rounded-md px-2 py-0.5 text-[10px] ${pieRange === r ? "bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100" : "text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300"}`}>
                  {r === "allTime" ? t("dashboard.allTime") : t("dashboard.last24h")}
                </button>
              ))}
            </div>
          </div>
          {inboundData.length === 0 ? (
            <div className="h-[280px] flex items-center justify-center text-zinc-500 text-sm">{t("dashboard.noData")}</div>
          ) : (
          <ResponsiveContainer width="100%" height={280}>
            <PieChart margin={{ top: 0, right: 0, left: 0, bottom: 0 }}>
              <Pie data={inboundData} dataKey="bytes" nameKey="name" cx="50%" cy="45%" innerRadius={60} outerRadius={85} paddingAngle={2} stroke="none">
                {inboundData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={['#f59e0b', '#ef4444', '#10b981', '#3b82f6', '#8b5cf6', '#06b6d4'][index % 6]} />
                ))}
              </Pie>
              <Tooltip
                formatter={(val: any, name: any) => [formatBytes(Number(val)), name]}
                contentStyle={{ backgroundColor: "#18181b", borderColor: "#27272a", borderRadius: "8px", padding: "8px 12px" }}
                itemStyle={{ color: "#e4e4e7", fontWeight: 500 }}
              />
              <Legend
                iconType="circle"
                iconSize={8}
                formatter={(value) => <span style={{ color: '#a1a1aa', fontSize: 11 }}>{value}</span>}
              />
            </PieChart>
          </ResponsiveContainer>
          )}
        </Card>
      </div>

      {/* Live monitoring directly from API via WebSockets */}
      <div className="pt-6">
        <div className="mb-4 border-b border-zinc-200 dark:border-zinc-800 pb-2">
          <h2 className="text-lg font-semibold text-zinc-800 dark:text-zinc-100 flex items-center gap-2">
            <Server size={18} className="text-emerald-400" />
            {t("dashboard.infraMonitoring")}
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">{t("dashboard.infraMonitoringHint")}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4">
        <Card>
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity size={18} className="text-emerald-400 animate-pulse" />
              <h2 className="font-medium text-zinc-800 dark:text-zinc-100">{t("dashboard.liveNodes")}</h2>
            </div>
            <span className="text-xs text-zinc-500">{t("dashboard.liveStreamHint")}</span>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {livePanels.map((p) => (
              <div key={p.panelId} className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-5 bg-white dark:bg-zinc-900/40 hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors shadow-lg shadow-black/20">
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                     <Server size={16} className={p.online ? "text-emerald-400" : "text-red-400"} />
                     <span className="font-semibold text-zinc-700 dark:text-zinc-200">{p.panelName}</span>
                     {p.latencyMs > 0 && <span className="text-[10px] text-zinc-400 bg-zinc-100 dark:bg-zinc-800 px-1.5 rounded-full ml-1">{p.latencyMs}ms</span>}
                  </div>
                  <Badge tone={p.online ? "green" : "red"}>{p.online ? t("common.online") : t("common.offline")}</Badge>
                </div>
                
                {p.online ? (
                  <>
                    <div className="space-y-3 mb-5">
                      <MetricBar label={t("dashboard.cpu")} pct={p.cpu} />
                      <MetricBar label={t("dashboard.ram")} pct={p.ram} />
                      <MetricBar label={t("dashboard.disk")} pct={p.disk} />
                    </div>
                    
                    <div className="flex flex-col gap-1.5 text-xs font-mono mb-4">
                      <div className="flex justify-between items-center bg-white dark:bg-zinc-900/50 p-2 rounded-lg border border-zinc-200 dark:border-zinc-800/80">
                        <span className="text-zinc-500 dark:text-zinc-400">↑ {t("common.upload")}</span>
                        <span className="text-emerald-400 font-semibold">{(p.up / (1024 * 1024)).toFixed(2)} MB/s</span>
                      </div>
                      <div className="flex justify-between items-center bg-white dark:bg-zinc-900/50 p-2 rounded-lg border border-zinc-200 dark:border-zinc-800/80">
                        <span className="text-zinc-500 dark:text-zinc-400">↓ {t("common.download")}</span>
                        <span className="text-blue-400 font-semibold">{(p.down / (1024 * 1024)).toFixed(2)} MB/s</span>
                      </div>
                    </div>

                    <div className="flex justify-between text-xs text-zinc-500 dark:text-zinc-400 pt-3 border-t border-zinc-200 dark:border-zinc-800/50">
                      <div className="flex gap-1.5 items-center">
                        <span>{t("dashboard.xray")}</span> 
                        <span className={p.xrayStatus === 'running' ? "text-emerald-400 font-medium" : "text-red-400 font-medium"}>{p.xrayStatus}</span>
                      </div>
                      <div>v{p.panelVersion}</div>
                    </div>
                  </>
                ) : (
                  <div className="py-12 text-center text-zinc-600 text-sm flex flex-col items-center gap-3">
                    <Wifi size={24} className="text-zinc-700/50" />
                    {t("dashboard.panelUnreachable")}
                  </div>
                )}
              </div>
            ))}
            {livePanels.length === 0 && (
              <div className="col-span-full py-16 text-center text-zinc-500 text-sm">
                <Spinner size={18} className="mx-auto mb-3" />
                {t("dashboard.connectingStream")}
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

/* Resellers Dashboard */
function ResellerDashboard() {
  const t = useT();
  const admin = useAuth((s) => s.admin);
  const router = useRouter();
  const [editing, setEditing] = useState<any>(null);
  const { modern } = useUiStyle();
  const { showTopUp, rechargePendingCount } = useAppNav();

  const inboundsQuery = useQuery({
    queryKey: ["inbounds-list"],
    queryFn: async () => (await api.get<any[]>("/inbounds")).data,
  });

  const overview = useQuery({
    queryKey: ["reseller-overview"],
    queryFn: async () => (await api.get<any>("/stats/reseller-overview")).data,
  });

  const extAccess = useQuery<{ providers?: Array<{ id: string }> }>({
    queryKey: ["external-panels-access"],
    queryFn: async () => (await api.get("/premium-modules/external-panels/access")).data,
    retry: false,
  });

  const xuiDestinations = useMemo(() => {
    const map = new Map<string, { id: string; name: string }>();
    for (const inbound of inboundsQuery.data || []) {
      const type = inbound.panel?.panelType || inbound.protocol;
      if (type === "eylan" || type === "pasarguard") continue;
      const id = inbound.panel?.id as string | undefined;
      if (!id) continue;
      if (!map.has(id)) map.set(id, { id, name: inbound.panel?.name || "3x-ui" });
    }
    return Array.from(map.values());
  }, [inboundsQuery.data]);

  const extraDestinations = extAccess.data?.providers?.length ?? 0;
  const showDestinations = xuiDestinations.length > 1 || extraDestinations > 0;

  if (overview.isLoading) return <Spinner />;
  if (overview.error) return <ErrorBox message={t("dashboard.resellerLoadFailed")} />;

  const { admin: a, usage, attention, priorityClients } = overview.data;

  const cleanupCandidates = attention.cleanupCandidates || 0;
  const totalAttentionCount = attention.trafficLow + attention.expiringSoon + attention.disabled + attention.depleted + cleanupCandidates;
  const clientCount = overview.data.clientEmails?.length || 0;
  const expiryLabel =
    a.expiryTime > 0
      ? t("common.days", { count: Math.max(0, Math.ceil((a.expiryTime - Date.now()) / (1000 * 60 * 60 * 24))) })
      : t("common.never");
  const statCard =
    "rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900";

  return (
    <div className="space-y-5">
      {modern ? (
        <ModernResellerHero
          username={admin?.username ?? ""}
          account={a}
          clientCount={clientCount}
          expiryLabel={expiryLabel}
        />
      ) : (
      <div>
        <h1 className="text-xl font-semibold text-zinc-900 sm:text-2xl dark:text-white">
          {t("dashboard.welcomeBack", { username: admin?.username ?? "" })}
        </h1>
        <p className="mt-1 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">{t("dashboard.resellerSubtitle")}</p>
      </div>
      )}

      {a?.gracePeriodStart && !a?.unlimitedTraffic && !(Number(a.availableTraffic) > 0) && (
        <div className="flex items-start gap-3 rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-red-600 dark:text-red-400">
          <AlertTriangle className="mt-0.5 shrink-0" size={18} />
          <div>
            <h3 className="text-sm font-semibold">{t("dashboard.gracePeriodTitle")}</h3>
            <p className="mt-1 text-xs leading-relaxed opacity-90">
              {t("dashboard.gracePeriodBody", { startedAt: new Date(a.gracePeriodStart).toLocaleString() })}
            </p>
          </div>
        </div>
      )}

      {(() => {
        // v3.1: fixed thresholds — under 200 GB of traffic or under 10 free client slots.
        const al = resellerAlerts(a, clientCount);
        if (!al.trafficLow && !al.capacityLow) return null;
        return (
          <div role="alert" className="flex items-start gap-3 rounded-2xl border border-rose-500/25 bg-rose-500/10 p-4 text-rose-700 dark:text-rose-300">
            <AlertTriangle className="mt-0.5 shrink-0" size={18} />
            <div className="space-y-1 text-sm">
              {al.trafficLow ? (
                <p className="font-semibold">
                  {t("dashboard.alerts.trafficLow", { amount: formatBytes(al.available), gb: 200 })}
                </p>
              ) : null}
              {al.capacityLow ? (
                <p className="font-semibold">{t("dashboard.alerts.capacityLow", { count: al.clientsLeft ?? 0 })}</p>
              ) : null}
            </div>
          </div>
        );
      })()}

      {showTopUp ? <ResellerTopUpCard account={a} pending={rechargePendingCount} /> : null}

      {!modern && (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <div className={`${statCard} col-span-2 lg:col-span-1`}>
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
            <HardDrive size={16} className="text-blue-500" /> {t("clients.availableTraffic")}
          </div>
          <div className={`mt-2 text-2xl font-semibold tracking-tight ${resellerAlerts(a, clientCount).trafficLow ? "text-rose-600 dark:text-rose-400" : "text-zinc-900 dark:text-white"}`}>
            {a.unlimitedTraffic ? <span className="text-emerald-500">∞</span> : formatBytes(a.availableTraffic)}
          </div>
          <div className="mt-1 text-xs leading-relaxed text-zinc-500">
            {a.unlimitedTraffic
              ? t("dashboard.unlimitedTrafficNote")
              : `${t("clients.outOf", { total: formatBytes(a.allTimeTraffic) })} · ${t("dashboard.usedOfQuota", { amount: formatBytes(a.usedTraffic || 0) })}`}
          </div>
          {!a.unlimitedTraffic && a.quotaMode === "GLOBAL" ? (
            <div className="mt-3 border-t border-zinc-200 pt-3 text-xs font-medium text-blue-600 dark:border-zinc-800 dark:text-blue-400">
              {t("dashboard.sharedPoolLabel")} · {t("dashboard.sharedPoolHint")}
            </div>
          ) : null}
          {!a.unlimitedTraffic && a.quotaMode === "PER_PANEL" && a.panelQuotas?.length > 1 && (
            <div className="mt-3 space-y-1 border-t border-zinc-200 pt-3 dark:border-zinc-800">
              {a.panelQuotas.map((p: { panelId: string; name: string; availableTraffic: number; unlimitedTraffic?: boolean }) => (
                <div key={p.panelId} className="flex justify-between gap-2 text-xs">
                  <span className="truncate text-zinc-500">{p.name}</span>
                  <span className="shrink-0 font-medium text-zinc-800 dark:text-zinc-200">
                    {p.unlimitedTraffic ? "∞" : formatBytes(p.availableTraffic)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={statCard}>
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
            <Users size={16} className="text-violet-500" /> {t("clients.clientCapacity")}
          </div>
          <div className={`mt-2 text-2xl font-semibold tracking-tight ${resellerAlerts(a, clientCount).capacityLow ? "text-rose-600 dark:text-rose-400" : "text-zinc-900 dark:text-white"}`}>
            {clientCount} / {a.clientCapacity === 0 ? "∞" : a.clientCapacity}
          </div>
          <div className="mt-1 text-xs text-zinc-500">{t("dashboard.totalAllowedClients")}</div>
        </div>

        <div className={statCard}>
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
            <CalendarDays size={16} className="text-amber-500" /> {t("clients.subscriptionExpiry")}
          </div>
          <div className="mt-2 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">{expiryLabel}</div>
          <div className="mt-1 text-xs text-zinc-500">{t("dashboard.untilAccountExpiration")}</div>
        </div>
      </div>
      )}

      {showDestinations && (
        <div>
          <h2 className="mb-2 text-sm font-semibold text-zinc-800 dark:text-zinc-200">{t("dashboard.destinations")}</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {xuiDestinations.map((p) => {
              const q = (a.panelQuotas || []).find((row: { panelId: string; unlimitedTraffic?: boolean }) => row.panelId === p.id);
              const panelUnlimited = a.unlimitedTraffic || q?.unlimitedTraffic === true;
              const sharedPool = a.quotaMode === "GLOBAL" && !a.unlimitedTraffic;
              const remaining = panelUnlimited
                ? null
                : Number(sharedPool ? a.availableTraffic : (q?.availableTraffic ?? a.availableTraffic ?? 0));
              const cap = sharedPool ? Number(a.clientCapacity || 0) : Number(q?.maxClients ?? 0);
              const days =
                a.expiryTime > 0
                  ? Math.max(0, Math.ceil((a.expiryTime - Date.now()) / (1000 * 60 * 60 * 24)))
                  : null;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => router.push(`/clients?panelId=${encodeURIComponent(p.id)}`)}
                  className="min-h-11 cursor-pointer rounded-2xl border border-zinc-200 bg-white p-4 text-start transition-colors hover:border-blue-400/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-zinc-800 dark:bg-zinc-900"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="truncate text-sm font-semibold text-zinc-900 dark:text-white">{p.name}</div>
                    <span className="shrink-0 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-600">
                      {t("dashboard.destinationActive")}
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-[11px] text-zinc-500">
                    <div>
                      <div className="uppercase tracking-wide">{t("dashboard.remainingTraffic")}</div>
                      <div className="mt-0.5 font-semibold text-zinc-800 dark:text-zinc-200">
                        {panelUnlimited ? "∞" : formatBytes(remaining || 0)}
                      </div>
                      {sharedPool ? (
                        <div className="mt-0.5 text-[10px] font-medium text-blue-600 dark:text-blue-400">
                          {t("dashboard.sharedPoolLabel")}
                        </div>
                      ) : null}
                    </div>
                    <div>
                      <div className="uppercase tracking-wide">{t("dashboard.clientCap")}</div>
                      <div className="mt-0.5 font-semibold text-zinc-800 dark:text-zinc-200">
                        {cap === 0 ? "∞" : cap}
                      </div>
                    </div>
                    <div>
                      <div className="uppercase tracking-wide">{t("clients.subscriptionExpiry")}</div>
                      <div className="mt-0.5 font-semibold text-zinc-800 dark:text-zinc-200">
                        {days == null ? t("common.never") : t("dashboard.daysLeft", { count: days })}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
            <PluginSlot
              name="dashboard.reseller.destinations"
              props={{
                panelQuotas: a.panelQuotas,
                quotaMode: a.quotaMode,
                availableTraffic: a.availableTraffic,
                clientCapacity: a.clientCapacity,
                unlimitedTraffic: a.unlimitedTraffic,
              }}
            />
          </div>
        </div>
      )}

      <div>
        <div className="mb-3 flex items-center gap-2">
          <AlertTriangle size={16} className={totalAttentionCount > 0 ? "text-red-500" : "text-zinc-400"} />
          <h2 className="text-sm font-semibold text-zinc-800 dark:text-white">{t("dashboard.attentionRequired")}</h2>
        </div>

        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <button type="button" onClick={() => router.push("/clients?filter=traffic-low")} className="flex min-h-11 cursor-pointer flex-col items-start rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500">
            <span className="text-2xl font-semibold text-amber-600 dark:text-amber-400">{attention.trafficLow}</span>
            <span className="mt-1 text-xs font-medium leading-snug text-zinc-600 dark:text-zinc-300">{t("dashboard.trafficLow")}</span>
          </button>
          <button type="button" onClick={() => router.push("/clients?filter=expiring-soon")} className="flex min-h-11 cursor-pointer flex-col items-start rounded-2xl border border-orange-500/20 bg-orange-500/5 p-4 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500">
            <span className="text-2xl font-semibold text-orange-600 dark:text-orange-400">{attention.expiringSoon}</span>
            <span className="mt-1 text-xs font-medium leading-snug text-zinc-600 dark:text-zinc-300">{t("clients.filterExpiringSoon")}</span>
          </button>
          <button type="button" onClick={() => router.push("/clients?filter=disabled")} className="flex min-h-11 cursor-pointer flex-col items-start rounded-2xl border border-zinc-500/20 bg-zinc-500/5 p-4 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500">
            <span className="text-2xl font-semibold text-zinc-600 dark:text-zinc-300">{attention.disabled}</span>
            <span className="mt-1 text-xs font-medium leading-snug text-zinc-600 dark:text-zinc-300">{t("common.disabled")}</span>
          </button>
          <button type="button" onClick={() => router.push("/clients?filter=depleted")} className="flex min-h-11 cursor-pointer flex-col items-start rounded-2xl border border-red-500/20 bg-red-500/5 p-4 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500">
            <span className="text-2xl font-semibold text-red-600 dark:text-red-400">{attention.depleted}</span>
            <span className="mt-1 text-xs font-medium leading-snug text-zinc-600 dark:text-zinc-300">{t("dashboard.trafficFinished")}</span>
          </button>
          {cleanupCandidates > 0 && (
            <button type="button" onClick={() => router.push("/cleanup")} className="col-span-2 flex min-h-11 cursor-pointer items-center justify-between rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 lg:col-span-2">
              <span className="flex items-center gap-2 text-sm font-semibold text-red-500"><ArchiveX size={16} /> {t("dashboard.cleanupCandidates")}</span>
              <span className="text-lg font-semibold text-red-400">{cleanupCandidates}</span>
            </button>
          )}
        </div>

        {priorityClients.length > 0 && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 }} className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
            <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex justify-between items-center">
              <h3 className="font-semibold text-zinc-700 dark:text-zinc-200">{t("dashboard.highestPriorityClients")}</h3>
              {totalAttentionCount > 5 && (
                <button onClick={() => router.push('/clients')} className="text-sm text-blue-400 hover:text-blue-300 transition-colors">
                  {t("dashboard.moreCount", { count: totalAttentionCount - 5 })}
                </button>
              )}
            </div>
            <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {priorityClients.map((c: any) => (
                <div key={c.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-zinc-100 dark:hover:bg-zinc-800/50 transition-colors">
                  <div>
                    <div className="font-semibold text-zinc-900 dark:text-white">{c.remark || c.email}</div>
                    <div className="flex gap-2 mt-1 flex-wrap">
                      {c.reasons.depleted && <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-red-500/10 text-red-400">{t("dashboard.depleted")}</span>}
                      {c.reasons.expired && <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-red-500/10 text-red-400">{t("common.expired")}</span>}
                      {c.reasons.trafficLow && <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-amber-500/10 text-amber-400">{t("dashboard.lowTraffic")}</span>}
                      {c.reasons.expiringSoon && <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-orange-500/10 text-orange-400">{t("clients.filterExpiringSoon")}</span>}
                      {c.reasons.disabled && <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-zinc-500/10 text-zinc-500 dark:text-zinc-400">{t("common.disabled")}</span>}
                    </div>
                  </div>
                  <div className="text-left sm:text-right">
                    <div className="text-sm font-mono text-zinc-600 dark:text-zinc-300">{formatBytes(c.used)} / {c.total === 0 ? "∞" : formatBytes(c.total)}</div>
                    <motion.button whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }} onClick={() => setEditing(c)} className="mt-2 sm:mt-2 text-xs font-semibold text-blue-400 hover:bg-blue-400/10 px-3 py-1 rounded-full transition-colors border border-blue-400/20 sm:border-0">
                      {t("dashboard.manageClient")}
                    </motion.button>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </div>

      <AnimatePresence>
        {editing && inboundsQuery.data && (
          <EditClientModal
            client={editing}
            inboundsList={inboundsQuery.data}
            onClose={() => setEditing(null)}
            onSaved={() => {
              setEditing(null);
              overview.refetch();
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
