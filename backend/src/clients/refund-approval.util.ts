/**
 * Deletion refunds that need the main admin's OK (v3.1).
 *
 * A reseller in ALLOCATION mode gets the unused traffic back when deleting a client.
 * For a client that already ran out of time, or is about to (few days / little traffic
 * left), deleting is mostly a way to pull traffic back, so the refund waits for approval.
 */

export const REFUND_APPROVAL_SETTING_KEY = 'clients.deletionRefundApproval';

export type RefundApprovalSettings = {
  enabled: boolean;
  /** Needs approval when this many days or fewer are left (expired always counts). */
  daysLeft: number;
  /** Needs approval when this many GB or less are left (0 = ignore traffic). */
  remainingGb: number;
};

export const DEFAULT_REFUND_APPROVAL: RefundApprovalSettings = {
  enabled: false,
  daysLeft: 5,
  remainingGb: 5,
};

export function normalizeRefundApproval(raw: unknown): RefundApprovalSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const num = (v: unknown, d: number, max: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 && n <= max ? n : d;
  };
  return {
    enabled: r.enabled === true,
    daysLeft: Math.floor(num(r.daysLeft, DEFAULT_REFUND_APPROVAL.daysLeft, 365)),
    remainingGb: num(r.remainingGb, DEFAULT_REFUND_APPROVAL.remainingGb, 100000),
  };
}

const DAY_MS = 86_400_000;
const GB = 1024 ** 3;

export type RefundApprovalReason = 'expired' | 'expiring' | 'low_traffic';

/** Why this refund needs approval, or null when it can be credited right away. */
export function refundApprovalReason(
  client: { total: bigint; used: bigint; expiryTime: bigint },
  s: RefundApprovalSettings,
  nowMs: number,
): RefundApprovalReason | null {
  if (!s.enabled) return null;
  const expiry = Number(client.expiryTime);
  // Negative expiry = "starts on first use": not running down yet.
  if (expiry > 0) {
    if (expiry <= nowMs) return 'expired';
    if (expiry - nowMs <= s.daysLeft * DAY_MS) return 'expiring';
  }
  if (s.remainingGb > 0 && client.total > 0n) {
    const left = client.total - client.used;
    if (left <= BigInt(Math.round(s.remainingGb * GB))) return 'low_traffic';
  }
  return null;
}
