/** Automatic cleanup of long-expired clients (v3.1). Off by default; irreversible. */

export const AUTO_CLEANUP_SETTING_KEY = 'clients.autoCleanup';
/** Typed by the main admin to turn it on — a deliberate step, not a stray click. */
export const AUTO_CLEANUP_CONFIRM_WORD = 'DELETE';
/** Clients per run, so one tick never floods the panels. */
export const AUTO_CLEANUP_BATCH = 100;

export type AutoCleanupSettings = {
  enabled: boolean;
  /** Days after expiry before a client is removed. */
  daysAfterExpiry: number;
  enabledBy: string | null;
  enabledAt: string | null;
  lastRunAt: string | null;
  lastDeleted: number;
  totalDeleted: number;
};

export const DEFAULT_AUTO_CLEANUP: AutoCleanupSettings = {
  enabled: false,
  daysAfterExpiry: 30,
  enabledBy: null,
  enabledAt: null,
  lastRunAt: null,
  lastDeleted: 0,
  totalDeleted: 0,
};

export function normalizeAutoCleanup(raw: unknown): AutoCleanupSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const days = Math.floor(Number(r.daysAfterExpiry));
  const str = (v: unknown) => (typeof v === 'string' && v ? v : null);
  const n = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.floor(Number(v)) : 0);
  return {
    enabled: r.enabled === true,
    // At least one full day after expiry — never same-day deletion.
    daysAfterExpiry: Number.isFinite(days) && days >= 1 && days <= 3650 ? days : DEFAULT_AUTO_CLEANUP.daysAfterExpiry,
    enabledBy: str(r.enabledBy),
    enabledAt: str(r.enabledAt),
    lastRunAt: str(r.lastRunAt),
    lastDeleted: n(r.lastDeleted),
    totalDeleted: n(r.totalDeleted),
  };
}

/** Expiry cut-off: clients with 0 < expiryTime < cutoff are due. */
export function autoCleanupCutoff(nowMs: number, daysAfterExpiry: number): bigint {
  return BigInt(nowMs - daysAfterExpiry * 86_400_000);
}
