import { normalizeRefundApproval, refundApprovalReason } from './refund-approval.util';

const GB = 1024n ** 3n;
const now = Date.UTC(2026, 11, 20);
const DAY = 86_400_000;
const on = normalizeRefundApproval({ enabled: true, daysLeft: 5, remainingGb: 5 });

describe('refundApprovalReason', () => {
  it('never asks when the feature is off', () => {
    const off = normalizeRefundApproval({});
    expect(refundApprovalReason({ total: 10n * GB, used: 0n, expiryTime: BigInt(now - DAY) }, off, now)).toBeNull();
  });
  it('flags expired and soon-expiring clients', () => {
    expect(refundApprovalReason({ total: 10n * GB, used: 0n, expiryTime: BigInt(now - DAY) }, on, now)).toBe('expired');
    expect(refundApprovalReason({ total: 10n * GB, used: 0n, expiryTime: BigInt(now + 3 * DAY) }, on, now)).toBe('expiring');
    expect(refundApprovalReason({ total: 100n * GB, used: 0n, expiryTime: BigInt(now + 30 * DAY) }, on, now)).toBeNull();
  });
  it('flags low remaining traffic', () => {
    expect(refundApprovalReason({ total: 10n * GB, used: 6n * GB, expiryTime: 0n }, on, now)).toBe('low_traffic');
    expect(refundApprovalReason({ total: 10n * GB, used: 1n * GB, expiryTime: 0n }, on, now)).toBeNull();
  });
  it('ignores first-use expiry and unlimited traffic', () => {
    expect(refundApprovalReason({ total: 0n, used: 50n * GB, expiryTime: BigInt(-3 * DAY) }, on, now)).toBeNull();
  });
  it('clamps settings', () => {
    expect(normalizeRefundApproval({ enabled: true, daysLeft: -1, remainingGb: 'x' })).toEqual({
      enabled: true,
      daysLeft: 5,
      remainingGb: 5,
    });
  });
});
