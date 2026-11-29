import { isExternalPanelType } from '../../panels/native/native-panel-capabilities';

type KeyedClient = {
  id: string;
  email?: string | null;
  subId?: string | null;
  subToken?: string | null;
  uuid?: string | null;
  createdAt?: Date | string | null;
  providerMeta?: unknown;
  panel?: { panelType?: string | null } | null;
};

function isExternal(c: KeyedClient): boolean {
  return isExternalPanelType(String(c.panel?.panelType || '').toLowerCase());
}

function time(v: unknown): number | null {
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'string' && v) {
    const t = Date.parse(v);
    return Number.isFinite(t) ? t : null;
  }
  return null;
}

/** When the external user was really created on its panel (Pasarguard reports it). */
function remoteCreatedAt(c: KeyedClient): number | null {
  const meta = c.providerMeta;
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return null;
  return time((meta as Record<string, unknown>).remote_created_at);
}

/**
 * Narrow the clients a subscription key matched (subId / subToken / id / uuid / email)
 * down to the one service that link belongs to.
 *
 * - An exact subId / subToken / id / uuid match wins.
 * - An email link shared by an external-panel client (Eylan, Pasarguard) and 3x-ui
 *   clients goes to the service created first: the external user's real creation
 *   date on its panel (`providerMeta.remote_created_at`) against the 3x-ui client's
 *   createdAt. With no remote date (Eylan does not report one) the external client
 *   keeps it — the 3x-ui client still has its own subId link.
 * - External-panel clients never merge with anything; 3x-ui rows with the same key
 *   still merge (one user across several inbounds / panels).
 */
export function pickSubscriptionOwners<T extends KeyedClient>(clients: T[], key: string): T[] {
  if (clients.length <= 1) return clients;
  const k = String(key || '').trim();
  const exact = (c: T) => c.subId === k || c.subToken === k || c.id === k || c.uuid === k;

  const exactMatches = clients.filter(exact);
  if (exactMatches.length) {
    const primary = exactMatches[0];
    if (isExternal(primary)) return [primary];
    return clients.filter((c) => exact(c) && !isExternal(c));
  }

  // Email-only matches.
  const external = clients.filter(isExternal);
  const xui = clients.filter((c) => !isExternal(c));
  if (!external.length) return xui;
  if (!xui.length) return [external[0]];

  const ext = external[0];
  const extCreated = remoteCreatedAt(ext);
  const xuiCreated = Math.min(
    ...xui.map((c) => time(c.createdAt) ?? Number.POSITIVE_INFINITY),
  );
  if (extCreated != null && Number.isFinite(xuiCreated) && xuiCreated < extCreated) {
    return xui;
  }
  return [ext];
}
