import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AdminQuotaService } from '../traffic/admin-quota.service';
import {
  REFUND_APPROVAL_SETTING_KEY,
  RefundApprovalReason,
  RefundApprovalSettings,
  normalizeRefundApproval,
} from './refund-approval.util';

type Tx = Prisma.TransactionClient;

/** Pending traffic refunds from deleted clients, decided by the main admin (v3.1). */
@Injectable()
export class RefundRequestsService {
  private readonly logger = new Logger(RefundRequestsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly adminQuota: AdminQuotaService,
  ) {}

  async getSettings(tx?: Tx): Promise<RefundApprovalSettings> {
    const db = tx ?? this.prisma;
    const row = await db.systemSetting.findUnique({ where: { key: REFUND_APPROVAL_SETTING_KEY } });
    let raw: unknown = null;
    try {
      raw = row ? JSON.parse(row.value) : null;
    } catch {
      raw = null;
    }
    return normalizeRefundApproval(raw);
  }

  async updateSettings(body: unknown): Promise<RefundApprovalSettings> {
    const next = normalizeRefundApproval({ ...(await this.getSettings()), ...(body as object) });
    const value = JSON.stringify(next);
    await this.prisma.systemSetting.upsert({
      where: { key: REFUND_APPROVAL_SETTING_KEY },
      update: { value },
      create: { key: REFUND_APPROVAL_SETTING_KEY, value },
    });
    return next;
  }

  /** Called inside the delete transaction instead of crediting the refund. */
  async createPending(
    tx: Tx,
    input: {
      adminId: string;
      panelId: string | null;
      clientId: string;
      clientUuid: string;
      clientEmail: string;
      amount: bigint;
      reason: RefundApprovalReason;
      snapshot: Record<string, unknown>;
      requestedBy?: string | null;
    },
  ) {
    return tx.clientRefundRequest.create({
      data: {
        adminId: input.adminId,
        panelId: input.panelId,
        clientId: input.clientId,
        clientUuid: input.clientUuid,
        clientEmail: input.clientEmail,
        amount: input.amount,
        reason: input.reason,
        snapshot: input.snapshot as Prisma.InputJsonValue,
        requestedBy: input.requestedBy ?? null,
      },
    });
  }

  async list(status?: string, page = 1, pageSize = 20) {
    const where = status && status !== 'ALL' ? { status } : {};
    const take = Math.min(Math.max(pageSize, 1), 100);
    const skip = (Math.max(page, 1) - 1) * take;
    const [rows, total, pending] = await Promise.all([
      this.prisma.clientRefundRequest.findMany({ where, orderBy: { createdAt: 'desc' }, take, skip }),
      this.prisma.clientRefundRequest.count({ where }),
      this.prisma.clientRefundRequest.count({ where: { status: 'PENDING' } }),
    ]);
    const adminIds = [...new Set(rows.flatMap((r) => [r.adminId, r.decidedBy].filter(Boolean) as string[]))];
    const panelIds = [...new Set(rows.map((r) => r.panelId).filter(Boolean) as string[])];
    const [admins, panels] = await Promise.all([
      adminIds.length
        ? this.prisma.admin.findMany({ where: { id: { in: adminIds } }, select: { id: true, username: true } })
        : [],
      panelIds.length
        ? this.prisma.panel.findMany({ where: { id: { in: panelIds } }, select: { id: true, name: true } })
        : [],
    ]);
    const adminName = new Map(admins.map((a) => [a.id, a.username]));
    const panelName = new Map(panels.map((p) => [p.id, p.name]));
    return {
      total,
      pending,
      page: Math.max(page, 1),
      pageSize: take,
      items: rows.map((r) => ({
        ...r,
        amount: r.amount.toString(),
        adminUsername: adminName.get(r.adminId) ?? null,
        decidedByUsername: r.decidedBy ? adminName.get(r.decidedBy) ?? null : null,
        panelName: r.panelId ? panelName.get(r.panelId) ?? null : null,
      })),
    };
  }

  async pendingCount() {
    return { pending: await this.prisma.clientRefundRequest.count({ where: { status: 'PENDING' } }) };
  }

  async decide(id: string, decidedBy: string, approve: boolean, note?: string) {
    return this.prisma.$transaction(async (tx) => {
      const req = await tx.clientRefundRequest.findUnique({ where: { id } });
      if (!req) throw new NotFoundException('Request not found');
      if (req.status !== 'PENDING') throw new BadRequestException('Request already decided');
      // Claim the row first so a double click never credits twice.
      const claimed = await tx.clientRefundRequest.updateMany({
        where: { id, status: 'PENDING' },
        data: {
          status: approve ? 'APPROVED' : 'REJECTED',
          decidedBy,
          decidedAt: new Date(),
          note: note ? String(note).slice(0, 500) : null,
        },
      });
      if (!claimed.count) throw new BadRequestException('Request already decided');
      if (approve && req.amount > 0n) {
        const admin = await tx.admin.findUnique({
          where: { id: req.adminId },
          select: {
            id: true,
            role: true,
            balance: true,
            totalAssigned: true,
            trafficMode: true,
            unlimitedTraffic: true,
            quotaMode: true,
          },
        });
        if (!admin) throw new BadRequestException('Admin no longer exists');
        await this.adminQuota.credit(tx, admin as any, req.panelId, req.amount, {
          clientId: req.clientId,
          targetClientUuid: req.clientUuid,
          action: 'CLIENT_DELETION_REFUND',
          description: `Client Deletion Refund (${req.clientEmail}) — approved`,
        });
      }
      await tx.auditLog.create({
        data: {
          action: approve ? 'REFUND_REQUEST_APPROVED' : 'REFUND_REQUEST_REJECTED',
          entity: 'Client',
          entityId: req.clientId,
          adminId: decidedBy,
          details: {
            clientEmail: req.clientEmail,
            amount: req.amount.toString(),
            targetAdminId: req.adminId,
            reason: req.reason,
            ...(note ? { note } : {}),
          },
        },
      });
      this.logger.log(`Refund request ${id} ${approve ? 'approved' : 'rejected'} by ${decidedBy}`);
      return { ok: true, status: approve ? 'APPROVED' : 'REJECTED' };
    });
  }
}
