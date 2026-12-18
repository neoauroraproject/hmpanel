import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { calculateAdminTrafficSummary } from '../common/utils/traffic.util';
import { PrismaService } from '../prisma/prisma.service';
import { PanelsService } from '../panels/panels.service';
import { AdminQuotaService } from '../traffic/admin-quota.service';
import { EXTERNAL_PANEL_TYPES } from '../panels/native/native-panel-capabilities';
import * as os from 'os';
import * as fs from 'fs';

const XUI_PANEL_WHERE = { panelType: { notIn: [...EXTERNAL_PANEL_TYPES] } };

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
/** Dashboard reads at most the current month / last 30 days. */
const SYSTEM_STATS_RETENTION_DAYS = 90;

@Injectable()
export class StatsService {
  private readonly logger = new Logger(StatsService.name);

  constructor(
    private prisma: PrismaService,
    private panelsService: PanelsService,
    private adminQuota: AdminQuotaService,
  ) {}

  /**
   * Aggregate super-admin income, split per currency (never mixed):
   * admin recharge + own store orders (VPN / digital) + wallet top-ups.
   * Wallet-paid orders and PAYG usage are excluded — that money is already
   * counted once as a wallet deposit.
   */
  private async aggregateRevenue() {
    type Bucket = { toman: number; usd: number };
    const empty = (): Bucket => ({ toman: 0, usd: 0 });
    const add = (b: Bucket, amount: number, currency?: string | null) => {
      const n = Number(amount || 0);
      if (!Number.isFinite(n) || n <= 0) return;
      const c = String(currency || '').toUpperCase();
      if (['TOMAN', 'IRT', 'IRR', 'TMN'].includes(c)) b.toman += n;
      else b.usd += n;
    };
    const result = {
      recharge: empty(),
      store: empty(),
      digital: empty(),
      wallet: empty(),
      total: empty(),
    };
    const db = this.prisma as any;

    try {
      const supers = await this.prisma.admin.findMany({
        where: { role: 'SUPER_ADMIN' },
        select: { id: true },
      });
      const superIds = supers.map((a) => a.id);

      const [recharge, orders, deposits] = await Promise.all([
        db.adminRechargeOrder
          ?.groupBy({
            by: ['currency'],
            where: { status: 'APPROVED' },
            _sum: { amount: true },
          })
          .catch(() => []) ?? [],
        superIds.length && db.storeOrder
          ? db.storeOrder
              .findMany({
                where: {
                  store: { adminId: { in: superIds } },
                  status: { in: ['ACTIVE', 'RENEWED'] },
                  isTest: false,
                  OR: [
                    { payment: null },
                    {
                      payment: {
                        status: 'APPROVED',
                        method: { not: 'WALLET' },
                      },
                    },
                  ],
                },
                select: {
                  amount: true,
                  currency: true,
                  product: { select: { kind: true } },
                },
              })
              .catch(() => [])
          : [],
        superIds.length && db.storeWalletDeposit
          ? db.storeWalletDeposit
              .groupBy({
                by: ['currency'],
                where: { adminId: { in: superIds }, status: 'APPROVED' },
                _sum: { amount: true },
              })
              .catch(() => [])
          : [],
      ]);

      for (const row of recharge as any[]) {
        add(result.recharge, row._sum?.amount, row.currency);
      }
      for (const row of orders as any[]) {
        const kind = String(row.product?.kind || 'VPN').toUpperCase();
        if (kind === 'PAYG') continue;
        add(kind === 'DIGITAL' ? result.digital : result.store, row.amount, row.currency);
      }
      for (const row of deposits as any[]) {
        add(result.wallet, row._sum?.amount, row.currency);
      }
    } catch {
      /* commerce tables may be absent on Community-only installs */
    }

    for (const key of ['recharge', 'store', 'digital', 'wallet'] as const) {
      result.total.toman += result[key].toman;
      result.total.usd += result[key].usd;
    }
    return result;
  }

  /** Super-admin KPI cards. */
  async overview() {
    const now = Date.now();
    const startToday = new Date(new Date().setHours(0, 0, 0, 0));
    const startMonth = new Date();
    startMonth.setDate(1);
    startMonth.setHours(0, 0, 0, 0);

    const [
      panelsTotal,
      panelsOnline,
      adminsTotal,
      adminsActive,
      adminsDisabled,
      clientsTotal,
      clientsEnabled,
      clientsExpired,
      trafficSold,
      trafficActualUsed,
      totalAdminBalance,
      thresholdSetting,
    ] = await Promise.all([
      this.prisma.panel.count({ where: XUI_PANEL_WHERE }),
      this.prisma.panel.count({ where: { ...XUI_PANEL_WHERE, status: 'online' } }),
      this.prisma.admin.count(),
      this.prisma.admin.count({ where: { status: 'active' } }),
      this.prisma.admin.count({ where: { status: 'disabled' } }),
      this.prisma.panel.aggregate({ _sum: { clientCount: true } }),
      this.prisma.client.count({
        where: { enable: true, adminId: { not: null } },
      }),
      this.prisma.client.count({
        where: {
          expiryTime: { gt: 0n, lt: BigInt(now) },
          adminId: { not: null },
        },
      }),
      // Total traffic ever sold/credited to admins
      this.prisma.trafficTransaction.aggregate({
        _sum: { amount: true },
        where: { type: 'CREDIT' },
      }),
      // Actual usage charged (USAGE_CHARGE) — reliable even after migration
      this.prisma.trafficTransaction.aggregate({
        _sum: { amount: true },
        where: { type: 'USAGE_CHARGE' },
      }),
      // Sum of current admin balances (= allocated - deducted)
      this.prisma.admin.aggregate({ _sum: { balance: true } }),
      this.prisma.systemSetting.findUnique({
        where: { key: 'cleanup_threshold_days' },
      }),
    ]);

    const thresholdDays = thresholdSetting
      ? Number(thresholdSetting.value.replace(/"/g, '')) || 30
      : 30;
    const thresholdMs = thresholdDays * 24 * 60 * 60 * 1000;

    const cleanupCandidates = await this.prisma.client.count({
      where: {
        expiryTime: { gt: 0n, lt: BigInt(now - thresholdMs) },
        adminId: { not: null },
      },
    });

    // Remaining = sum of all admin balances (most accurate: reflects all deductions/refunds)
    const remaining = BigInt(
      Math.round(Math.max(0, totalAdminBalance._sum.balance ?? 0)),
    );
    // Total assigned = sum of all CREDIT transactions ever
    const trafficSoldTotal = trafficSold._sum.amount ?? 0n;
    // Actual usage from USAGE_CHARGE transactions (for USAGE mode admins)
    const trafficUsedFromTx = trafficActualUsed._sum.amount ?? 0n;
    // For display: use the allocated-remaining as "used" (covers both ALLOCATION and USAGE modes)
    const trafficUsed =
      trafficSoldTotal > remaining ? trafficSoldTotal - remaining : 0n;

    // SystemStats gains a row per panel per minute; sum in the database rather
    // than loading the whole month into memory.
    const [monthNet, todayNet] = await Promise.all([
      this.prisma.systemStats.aggregate({
        where: { recordedAt: { gte: startMonth } },
        _sum: { netUp: true, netDown: true },
      }),
      this.prisma.systemStats.aggregate({
        where: { recordedAt: { gte: startToday } },
        _sum: { netUp: true, netDown: true },
      }),
    ]);
    const monthlyUsage =
      (monthNet._sum.netUp ?? 0n) + (monthNet._sum.netDown ?? 0n);
    const todayUsage =
      (todayNet._sum.netUp ?? 0n) + (todayNet._sum.netDown ?? 0n);

    const revenue = await this.aggregateRevenue();

    return {
      revenue,
      panels: {
        total: panelsTotal,
        online: panelsOnline,
        offline: panelsTotal - panelsOnline,
      },
      admins: {
        total: adminsTotal,
        active: adminsActive,
        disabled: adminsDisabled,
        /** @deprecated use disabled — kept for older frontends */
        suspended: adminsDisabled,
      },
      clients: {
        total: clientsTotal._sum?.clientCount ?? 0,
        active: clientsEnabled,
        expired: clientsExpired,
        cleanupCandidates,
      },
      usage: {
        today: todayUsage.toString(),
        monthly: monthlyUsage.toString(),
      },
      traffic: {
        sold: trafficSoldTotal,
        used: trafficUsed,
        remaining,
      },
    };
  }

  async resellerOverview(adminId: string, panelId?: string) {
    const admin = await this.prisma.admin.findUnique({
      where: { id: adminId },
      select: {
        balance: true,
        maxClients: true,
        expiryTime: true,
        totalAssigned: true,
        trafficMode: true,
        unlimitedTraffic: true,
        gracePeriodStart: true,
        role: true,
      },
    });

    if (!admin) throw new Error('Admin not found');

    const whereClause: any = { adminId };
    if (panelId === 'eylan' || panelId === 'pasarguard') {
      whereClause.panel = { panelType: panelId };
    } else if (panelId === '3x-ui' || panelId === '3xui') {
      whereClause.panel = { NOT: { panelType: { in: ['eylan', 'pasarguard'] } } };
    } else if (panelId) {
      whereClause.panelId = panelId;
    }

    const clients = await this.prisma.client.findMany({
      where: whereClause,
      select: {
        id: true,
        email: true,
        remark: true,
        up: true,
        down: true,
        total: true,
        expiryTime: true,
        enable: true,
        flow: true,
        limitIp: true,
        // No inbounds here: each Inbound.settings holds that inbound's whole
        // client list, so including it per client grows with clients² and
        // ran the backend out of heap. Inbounds are loaded below for the
        // few priority clients only.
      },
    });

    const thresholdSetting = await this.prisma.systemSetting.findUnique({
      where: { key: 'cleanup_threshold_days' },
    });
    const thresholdDays = thresholdSetting
      ? Number(thresholdSetting.value.replace(/"/g, '')) || 30
      : 30;
    const thresholdMs = thresholdDays * 24 * 60 * 60 * 1000;

    let todayUsage = 0n;
    let monthlyUsage = 0n;

    const startToday = new Date(new Date().setHours(0, 0, 0, 0));
    const startMonth = new Date();
    startMonth.setDate(1);
    startMonth.setHours(0, 0, 0, 0);

    const usageWhere = {
      type: 'USAGE_CHARGE' as const,
      client: { adminId },
    };
    const [monthAgg, todayAgg] = await Promise.all([
      this.prisma.trafficTransaction.aggregate({
        where: { ...usageWhere, createdAt: { gte: startMonth } },
        _sum: { amount: true },
      }),
      this.prisma.trafficTransaction.aggregate({
        where: { ...usageWhere, createdAt: { gte: startToday } },
        _sum: { amount: true },
      }),
    ]);
    monthlyUsage = monthAgg._sum.amount ?? 0n;
    todayUsage = todayAgg._sum.amount ?? 0n;

    const now = Date.now();
    const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;

    let trafficLowCount = 0;
    let expiringSoonCount = 0;
    let disabledCount = 0;
    let depletedCount = 0;
    let cleanupCandidatesCount = 0;

    const attentionClients = [];

    for (const c of clients) {
      const used = Number(c.up) + Number(c.down);
      const total = Number(c.total);
      const isDepleted = total > 0 && used >= total;
      const isTrafficLow = total > 0 && !isDepleted && used / total >= 0.8;
      const isExpiringSoon =
        c.expiryTime > 0n &&
        c.expiryTime > BigInt(now) &&
        c.expiryTime <= BigInt(now + SEVEN_DAYS);
      const isExpired = c.expiryTime > 0n && c.expiryTime <= BigInt(now);
      const isCleanupCandidate =
        c.expiryTime > 0n && c.expiryTime <= BigInt(now - thresholdMs);
      const isDisabled = !c.enable;

      if (isDepleted) depletedCount++;
      if (isDisabled) disabledCount++;
      if (isTrafficLow) trafficLowCount++;
      if (isExpiringSoon) expiringSoonCount++;
      if (isCleanupCandidate) cleanupCandidatesCount++;

      if (
        isDepleted ||
        isDisabled ||
        isTrafficLow ||
        isExpiringSoon ||
        isExpired
      ) {
        attentionClients.push({
          id: c.id,
          email: c.email,
          remark: c.remark,
          up: Number(c.up),
          down: Number(c.down),
          used,
          total,
          expiryTime: Number(c.expiryTime),
          enable: c.enable,
          flow: c.flow,
          limitIp: c.limitIp,
          inbounds: [] as unknown[],
          reasons: {
            depleted: isDepleted,
            disabled: isDisabled,
            trafficLow: isTrafficLow,
            expiringSoon: isExpiringSoon,
            expired: isExpired,
          },
        });
      }
    }

    // Sort priority
    attentionClients.sort((a, b) => {
      // depleted / expired > trafficLow > expiringSoon > disabled
      const score = (c: any) => {
        let s = 0;
        if (c.reasons.depleted || c.reasons.expired) s += 100;
        if (c.reasons.trafficLow) s += 50;
        if (c.reasons.expiringSoon) s += 25;
        if (c.reasons.disabled) s += 10;
        return s;
      };
      return score(b) - score(a);
    });

    const priorityClients = attentionClients.slice(0, 5);
    if (priorityClients.length > 0) {
      const withInbounds = await this.prisma.client.findMany({
        where: { id: { in: priorityClients.map((c) => c.id) } },
        select: {
          id: true,
          inbounds: { include: { inbound: { include: { panel: true } } } },
        },
      });
      const byId = new Map(withInbounds.map((c) => [c.id, c.inbounds]));
      for (const c of priorityClients) c.inbounds = byId.get(c.id) ?? [];
    }

    const summary = calculateAdminTrafficSummary(
      admin.totalAssigned,
      admin.balance,
    );

    const quotaOverview = await this.adminQuota.buildResellerOverview(
      adminId,
      panelId,
    );

    const unlimitedTraffic =
      admin.unlimitedTraffic === true ||
      admin.role === 'SUPER_ADMIN' ||
      quotaOverview.unlimitedTraffic;
    const anyPanelUnlimited = (quotaOverview.panels ?? []).some(
      (panel) => panel.unlimitedTraffic === true,
    );

    let panelClientCap = 0;
    for (const panel of quotaOverview.panels ?? []) {
      panelClientCap += Number(panel.maxClients || 0);
    }

    return {
      admin: {
        unlimitedTraffic,
        quotaMode: quotaOverview.quotaMode,
        availableTraffic: unlimitedTraffic ? 0 : quotaOverview.availableTraffic,
        allTimeTraffic: unlimitedTraffic ? 0 : quotaOverview.allTimeTraffic,
        clientCapacity: admin.maxClients > 0 ? admin.maxClients : panelClientCap,
        expiryTime: Number(admin.expiryTime),
        trafficMode: admin.trafficMode,
        usedTraffic: unlimitedTraffic ? 0 : quotaOverview.usedTraffic,
        gracePeriodStart:
          unlimitedTraffic ||
          anyPanelUnlimited ||
          quotaOverview.availableTraffic > 0
            ? null
            : admin.gracePeriodStart,
        panelQuotas:
          quotaOverview.quotaMode === 'PER_PANEL'
            ? quotaOverview.panels
            : unlimitedTraffic
              ? []
              : quotaOverview.panels,
      },
      usage: {
        today: todayUsage.toString(),
        monthly: monthlyUsage.toString(),
      },
      attention: {
        trafficLow: trafficLowCount,
        expiringSoon: expiringSoonCount,
        disabled: disabledCount,
        depleted: depletedCount,
        cleanupCandidates: cleanupCandidatesCount,
      },
      priorityClients,
      clientEmails: clients.map((c) => c.email),
    };
  }

  /** Each panel adds a SystemStats row per minute; nothing else ever deletes them. */
  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async pruneSystemStats() {
    const cutoff = new Date(Date.now() - SYSTEM_STATS_RETENTION_DAYS * DAY);
    try {
      const { count } = await this.prisma.systemStats.deleteMany({
        where: { recordedAt: { lt: cutoff } },
      });
      if (count > 0) {
        this.logger.log(
          `Pruned ${count} SystemStats row(s) older than ${SYSTEM_STATS_RETENTION_DAYS} days`,
        );
      }
    } catch (err: any) {
      this.logger.warn(`SystemStats prune failed: ${err?.message || err}`);
    }
  }

  /** Traffic volume time-series over a window, bucketed for charting. */
  async trafficSeries(range: '24h' | '7d' | '30d') {
    const now = Date.now();
    const cfg = {
      '24h': {
        since: now - DAY,
        bucket: HOUR,
        fmt: (d: Date) => `${d.getHours()}:00`,
      },
      '7d': {
        since: now - 7 * DAY,
        bucket: DAY,
        fmt: (d: Date) => d.toLocaleDateString(undefined, { weekday: 'short' }),
      },
      '30d': {
        since: now - 30 * DAY,
        bucket: DAY,
        fmt: (d: Date) =>
          d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      },
    }[range] ?? {
      since: now - DAY,
      bucket: HOUR,
      fmt: (d: Date) => `${d.getHours()}:00`,
    };

    // Same epoch-aligned buckets as before, grouped by Postgres. recordedAt is
    // stored as UTC without a zone, so its epoch equals Date.getTime().
    const bucket = cfg.bucket;
    const rows = await this.prisma.$queryRaw<
      Array<{ bucket: bigint; bytes: bigint | null }>
    >`
      SELECT (floor(extract(epoch FROM "recordedAt") * 1000 / ${bucket}::numeric) * ${bucket}::numeric)::bigint AS bucket,
             SUM("netUp" + "netDown")::bigint AS bytes
      FROM "SystemStats"
      WHERE "recordedAt" >= (${new Date(cfg.since).toISOString()}::timestamptz AT TIME ZONE 'UTC')
      GROUP BY 1
      ORDER BY 1`;

    return rows.map((r) => ({
      label: cfg.fmt(new Date(Number(r.bucket))),
      bytes: Number(r.bytes ?? 0n),
    }));
  }

  /** Trend datasets for the dashboard charts. */
  async trends() {
    const since30d = new Date(Date.now() - 30 * DAY);
    const since24h = new Date(Date.now() - 24 * HOUR);

    const clients = await this.prisma.client.findMany({
      where: { adminId: { not: null } },
      select: {
        up: true,
        down: true,
        createdAt: true,
        admin: { select: { username: true, trafficMode: true, id: true } },
        inbounds: {
          select: {
            inbound: {
              select: {
                tag: true,
                remark: true,
                panel: { select: { name: true } },
              },
            },
          },
        },
      },
    });

    const mappedClients = clients.map((c) => ({
      ...c,
      inbound: c.inbounds?.[0]?.inbound || null,
    }));

    // New clients per day (last 30d)
    const byDay = new Map<string, number>();
    for (const c of mappedClients) {
      if (c.createdAt < since30d) continue;
      const key = c.createdAt.toISOString().slice(0, 10);
      byDay.set(key, (byDay.get(key) ?? 0) + 1);
    }
    const newClients = [...byDay.entries()].sort().map(([date, count]) => ({
      date: new Date(date).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
      }),
      count,
    }));

    const aggTop10 = (m: Map<string, number>) => {
      const sorted = [...m.entries()].sort((a, b) => b[1] - a[1]);
      const top10 = sorted
        .slice(0, 10)
        .map(([name, bytes]) => ({ name, bytes }));
      const othersBytes = sorted
        .slice(10)
        .reduce((sum, [, bytes]) => sum + bytes, 0);
      if (othersBytes > 0) {
        top10.push({ name: 'Other', bytes: othersBytes });
      }
      return top10;
    };

    const aggAllTime = (
      keyFn: (c: (typeof mappedClients)[number]) => string,
    ) => {
      const m = new Map<string, number>();
      for (const c of mappedClients) {
        const used = Number(c.up) + Number(c.down);
        m.set(keyFn(c), (m.get(keyFn(c)) ?? 0) + used);
      }
      return aggTop10(m);
    };

    const inboundLabel = (c: (typeof mappedClients)[number]) =>
      c.inbound?.remark || c.inbound?.tag || 'Unknown';

    // Last 24h: ALLOCATION (DEBIT) + USAGE charges. Skip manual admin deductions.
    const tx24h = await this.prisma.trafficTransaction.findMany({
      where: {
        createdAt: { gte: since24h },
        type: { in: ['DEBIT', 'USAGE_CHARGE'] },
        OR: [{ action: null }, { action: { not: 'ADMIN_DEDUCTION' } }],
      },
      select: {
        amount: true,
        panelId: true,
        admin: { select: { username: true, trafficMode: true } },
        client: {
          select: {
            inbounds: {
              select: {
                inbound: {
                  select: {
                    tag: true,
                    remark: true,
                    panel: { select: { name: true } },
                  },
                },
              },
            },
          },
        },
      },
    });

    const txPanelIds = [
      ...new Set(
        tx24h.map((tx) => tx.panelId).filter((id): id is string => !!id),
      ),
    ];
    const txPanels = txPanelIds.length
      ? await this.prisma.panel.findMany({
          where: { id: { in: txPanelIds } },
          select: { id: true, name: true },
        })
      : [];
    const txPanelName = new Map(txPanels.map((p) => [p.id, p.name]));

    const admin24hMap = new Map<string, number>();
    const inbound24hMap = new Map<string, number>();
    const panel24hMap = new Map<string, number>();
    const mode24hMap = new Map<string, number>();

    for (const tx of tx24h) {
      const bytes = Number(tx.amount);
      const adminKey = tx.admin
        ? `${tx.admin.username} (${tx.admin.trafficMode})`
        : 'Unassigned';
      admin24hMap.set(adminKey, (admin24hMap.get(adminKey) ?? 0) + bytes);
      const modeKey = tx.admin?.trafficMode || 'Unassigned';
      mode24hMap.set(modeKey, (mode24hMap.get(modeKey) ?? 0) + bytes);

      const inbound = tx.client?.inbounds?.[0]?.inbound;
      const inboundKey = inbound
        ? inbound.remark || inbound.tag || 'Unknown'
        : tx.panelId
          ? txPanelName.get(tx.panelId) || 'Unknown'
          : 'Unknown';
      inbound24hMap.set(inboundKey, (inbound24hMap.get(inboundKey) ?? 0) + bytes);

      const panelKey =
        inbound?.panel?.name ||
        (tx.panelId ? txPanelName.get(tx.panelId) : null) ||
        'Unknown';
      panel24hMap.set(panelKey, (panel24hMap.get(panelKey) ?? 0) + bytes);
    }

    return {
      allTime: {
        newClients,
        byAdmin: aggAllTime((c) =>
          c.admin
            ? `${c.admin.username} (${c.admin.trafficMode})`
            : 'Unassigned',
        ),
        byInbound: aggAllTime(inboundLabel),
        byPanel: aggAllTime((c) => c.inbound?.panel?.name || 'Unknown'),
        byTrafficMode: aggAllTime((c) => c.admin?.trafficMode || 'Unassigned'),
      },
      last24h: {
        byAdmin: aggTop10(admin24hMap),
        byInbound: aggTop10(inbound24hMap),
        byPanel: aggTop10(panel24hMap),
        byTrafficMode: aggTop10(mode24hMap),
      },
    };
  }

  /** Live monitoring snapshot from stored system stats (no synthetic metrics). */
  async monitoring() {
    const servers = await this.prisma.server.findMany({
      select: { id: true, name: true },
    });
    const serverStats = await Promise.all(
      servers.map(async (s) => {
        const latest = await this.prisma.systemStats.findFirst({
          where: { serverId: s.id },
          orderBy: { recordedAt: 'desc' },
        });
        return {
          server: s.name,
          cpu: latest?.cpuUsage ?? 0,
          ram: latest?.ramUsage ?? 0,
          disk: latest?.diskUsage ?? 0,
          netUp: latest?.netUp ?? 0n,
          netDown: latest?.netDown ?? 0n,
          recordedAt: latest?.recordedAt ?? null,
        };
      }),
    );

    const panels = await this.prisma.panel.findMany({
      where: XUI_PANEL_WHERE,
      select: { name: true, status: true, panelType: true },
    });
    const [lastSync, failedJobs] = await Promise.all([
      this.prisma.syncState.findFirst({
        orderBy: { lastSync: 'desc' },
        select: { lastSync: true },
      }),
      this.prisma.syncState.count({
        where: { status: 'failure', panel: XUI_PANEL_WHERE },
      }),
    ]);

    return {
      servers: serverStats,
      xray: panels.map((p) => ({
        panel: p.name,
        status: p.status === 'online' ? 'running' : 'stopped',
        panelType: p.panelType || '3x-ui',
      })),
      lastSync: lastSync?.lastSync ?? null,
      pendingJobs: 0,
      failedJobs,
    };
  }

  /** Quick action: run a real sync across all panels. */
  async runSync() {
    const panels = await this.prisma.panel.findMany({
      where: XUI_PANEL_WHERE,
      select: { id: true },
    });
    let synced = 0;
    for (const p of panels) {
      try {
        await this.panelsService.sync(p.id);
        synced++;
      } catch (err) {
        console.error(`Sync failed for panel ${p.id}:`, err);
      }
    }
    return { synced };
  }

  /** Quick action: restart Xray across all online panels. */
  async restartXray() {
    const panels = await this.prisma.panel.findMany({
      where: { ...XUI_PANEL_WHERE, status: 'online' },
      select: { id: true },
    });
    let restarted = 0;
    for (const p of panels) {
      try {
        await this.panelsService.restartXray(p.id);
        restarted++;
      } catch (err) {
        console.error(`Restart failed for panel ${p.id}:`, err);
      }
    }
    return {
      restarted,
      message: `Xray restart issued on ${restarted} online panel(s)`,
    };
  }

  /** Real-time system diagnostics without any mock data. */
  async getDiagnostics() {
    const diagnostics = {
      database: { status: 'offline', latencyMs: 0 },
      redis: { status: 'offline', latencyMs: 0 },
      panels: [] as any[],
      stats: {
        connectedPanels: 0,
        importedInbounds: 0,
        importedClients: 0,
      },
    };

    // 1. Check Database (PostgreSQL)
    const dbStart = Date.now();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      diagnostics.database.status = 'online';
      diagnostics.database.latencyMs = Date.now() - dbStart;
    } catch (err) {
      diagnostics.database.status = 'offline';
    }

    // 2. Check Redis (Bull/ioredis dependency check)
    const redisStart = Date.now();
    try {
      const Redis = require('ioredis');
      const redis = new Redis(
        process.env.REDIS_URL || 'redis://localhost:6379',
        { maxRetriesPerRequest: 1, connectTimeout: 2000 },
      );
      await redis.ping();
      diagnostics.redis.status = 'online';
      diagnostics.redis.latencyMs = Date.now() - redisStart;
      redis.disconnect();
    } catch (err) {
      diagnostics.redis.status = 'offline';
    }

    // 3. Fetch Real Stats
    const panels = await this.prisma.panel.findMany({
      where: XUI_PANEL_WHERE,
      select: {
        id: true,
        name: true,
        version: true,
        status: true,
        inboundCount: true,
        clientCount: true,
        syncState: {
          select: {
            lastSync: true,
            latencyMs: true,
            status: true,
            errorLogs: true,
          },
        },
      },
    });

    diagnostics.panels = panels.map((p) => ({
      name: p.name,
      version: p.version || 'unknown',
      status: p.status,
      lastSync: p.syncState?.lastSync || null,
      lastLatency: p.syncState?.latencyMs || 0,
      syncResult: p.syncState?.status || 'unknown',
      errorLogs: p.syncState?.errorLogs || null,
    }));

    diagnostics.stats.connectedPanels = panels.filter(
      (p) => p.status === 'online',
    ).length;
    diagnostics.stats.importedInbounds = await this.prisma.inbound.count();
    diagnostics.stats.importedClients = await this.prisma.client.count();

    return diagnostics;
  }

  /** Live CPU, RAM, and Disk usage of the host machine running the panel */
  async systemResources() {
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;
    const ramUsagePercent = totalMem > 0 ? (usedMem / totalMem) * 100 : 0;

    const cpus = os.cpus();
    let user = 0,
      nice = 0,
      sys = 0,
      idle = 0,
      irq = 0;
    for (const cpu of cpus) {
      user += cpu.times.user;
      nice += cpu.times.nice;
      sys += cpu.times.sys;
      idle += cpu.times.idle;
      irq += cpu.times.irq;
    }
    const total = user + nice + sys + idle + irq;
    const active = total - idle;
    const cpuUsagePercent = total > 0 ? (active / total) * 100 : 0;

    let diskUsagePercent = 0;
    let totalDisk = 0;
    let usedDisk = 0;
    try {
      // In Node 19.6.0+, statfsSync returns filesystem stats
      const statfs = fs.statfsSync('/');
      totalDisk = statfs.blocks * statfs.bsize;
      const freeDisk = statfs.bfree * statfs.bsize;
      usedDisk = totalDisk - freeDisk;
      diskUsagePercent = totalDisk > 0 ? (usedDisk / totalDisk) * 100 : 0;
    } catch (e) {
      // Ignore fallback
    }

    return {
      cpu: cpuUsagePercent,
      ram: ramUsagePercent,
      disk: diskUsagePercent,
      totalMem,
      usedMem,
      totalDisk,
      usedDisk,
    };
  }
}
