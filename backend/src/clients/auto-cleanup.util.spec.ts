import { autoCleanupCutoff, normalizeAutoCleanup } from './auto-cleanup.util';

describe('auto cleanup settings', () => {
  it('is off by default with 30 days', () => {
    const s = normalizeAutoCleanup(null);
    expect(s.enabled).toBe(false);
    expect(s.daysAfterExpiry).toBe(30);
  });
  it('never allows same-day deletion', () => {
    expect(normalizeAutoCleanup({ daysAfterExpiry: 0 }).daysAfterExpiry).toBe(30);
    expect(normalizeAutoCleanup({ daysAfterExpiry: 1 }).daysAfterExpiry).toBe(1);
  });
  it('only "true" enables', () => {
    expect(normalizeAutoCleanup({ enabled: 'yes' }).enabled).toBe(false);
  });
  it('computes the cutoff', () => {
    expect(autoCleanupCutoff(10 * 86_400_000, 3)).toBe(BigInt(7 * 86_400_000));
  });
});
