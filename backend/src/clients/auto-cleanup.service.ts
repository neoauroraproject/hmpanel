import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { RedisLockService } from '../common/utils/redis-lock.service';
import { ClientsService } from './clients.service';
import {
  AUTO_CLEANUP_BATCH,
  AUTO_CLEANUP_CONFIRM_WORD,
  AUTO_CLEANUP_SETTING_KEY,
  AutoCleanupSettings,
  autoCleanupCutoff,
  normalizeAutoCleanup,
} from './auto-cleanup.util';

/**
 * Hourly removal of clients that expired more than N days ago (v3.1). Uses the same
 * path as the manual cleanup page: panel delete, no refund, a CLIENT_CLEANUP log entry
 * with the client's last state. Off by default; turning it on needs a typed confirmation.
 */
@Injectable()
export class AutoCleanupService {
  private readonly logger = new Logger(AutoCleanupService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clients: ClientsService,
    private readonly lock: RedisLockService,
  ) {}

  async get(): Promise<AutoCleanupSettings & { dueNow: number }> {
    const s = await this.read();
    const dueNow = await this.prisma.client.count({
      where: { expiryTime: { gt: 0n, lt: autoCleanupCutoff(Date.now(), s.daysAfterExpiry) }, isDeleting: false },
    });
    return { ...s, dueNow };
  }

  async update(adminId: string, body: { enabled?: boolean; daysAfterExpiry?: number; confirm?: string }) {
    const cur = await this.read();
    const next = normalizeAutoCleanup({ ...cur, ...(body.daysAfterExpiry != null ? { daysAfterExpiry: body.daysAfterExpiry } : {}) });
    if (body.enabled === true && !cur.enabled) {
      if (String(body.confirm || '').trim().toUpperCase() !== AUTO_CLEANUP_CONFIRM_WORD) {
        throw new BadRequestException(`Type ${AUTO_CLEANUP_CONFIRM_WORD} to turn on automatic cleanup`);
      }
      next.enabled = true;
      next.enabledBy = adminId;
      next.enabledAt = new Date().toISOString();
    } else if (body.enabled === false) {
      next.enabled = false;
    }
    await this.write(next);
    await this.prisma.auditLog
      .create({
        data: {
          action: 'AUTO_CLEANUP_SETTINGS',
          entity: 'SystemSetting',
          entityId: AUTO_CLEANUP_SETTING_KEY,
          adminId,
          details: { enabled: next.enabled, daysAfterExpiry: next.daysAfterExpiry },
        },
      })
      .catch(() => undefined);
    return this.get();
  }

  @Cron(CronExpression.EVERY_HOUR)
  async tick() {
    const s = await this.read().catch(() => null);
    if (!s?.enabled || !s.enabledBy) return;
    if (!(await this.lock.acquireLock('clients:auto-cleanup', 30 * 60_000))) return;
    try {
      const due = await this.prisma.client.findMany({
        where: { expiryTime: { gt: 0n, lt: autoCleanupCutoff(Date.now(), s.daysAfterExpiry) }, isDeleting: false },
        select: { id: true },
        orderBy: { expiryTime: 'asc' },
        take: AUTO_CLEANUP_BATCH,
      });
      let deleted = 0;
      if (due.length) {
        const res = await this.clients.bulk(s.enabledBy, 'SUPER_ADMIN', {
          ids: due.map((c) => c.id),
          action: 'cleanup',
        } as any);
        deleted = Number(res?.affected || 0);
        this.logger.log(`Auto cleanup removed ${deleted}/${due.length} clients expired > ${s.daysAfterExpiry}d`);
      }
      const latest = await this.read();
      await this.write({
        ...latest,
        lastRunAt: new Date().toISOString(),
        lastDeleted: deleted,
        totalDeleted: latest.totalDeleted + deleted,
      });
    } catch (err: any) {
      this.logger.error(`Auto cleanup failed: ${err?.message || err}`);
    } finally {
      await this.lock.releaseLock('clients:auto-cleanup');
    }
  }

  private async read(): Promise<AutoCleanupSettings> {
    const row = await this.prisma.systemSetting.findUnique({ where: { key: AUTO_CLEANUP_SETTING_KEY } });
    try {
      return normalizeAutoCleanup(row ? JSON.parse(row.value) : null);
    } catch {
      return normalizeAutoCleanup(null);
    }
  }

  private async write(s: AutoCleanupSettings) {
    const value = JSON.stringify(s);
    await this.prisma.systemSetting.upsert({
      where: { key: AUTO_CLEANUP_SETTING_KEY },
      update: { value },
      create: { key: AUTO_CLEANUP_SETTING_KEY, value },
    });
  }
}
