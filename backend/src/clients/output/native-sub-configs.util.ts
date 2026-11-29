/**
 * Read a client's connection configs straight from its native (panel) subscription link,
 * without the panel API key. Used for external panels (Eylan, Pasarguard) so our portal
 * and `/s/` feed carry the same configs the panel's own sub page shows.
 *
 * - Eylan `/sub/{token}/{user}` is an HTML page; the data behind it is the public
 *   `/get_subpage_download_data/{token}/{user}` JSON (wireguard, wg_instances,
 *   openvpn.groups[].endpoints[], singbox[], l2tp, cisco). Download links are public.
 * - Pasarguard / Marzban style `/sub/{token}` returns a v2ray feed (base64 or plain
 *   share links) when asked with a VPN-client User-Agent.
 */
import type {
  RemoteConfigCredential,
  RemoteConfigFile,
  RemoteConnectionConfigs,
} from '../../panels/native/panel-driver.types';

type JsonRecord = Record<string, unknown>;

const FETCH_TIMEOUT_MS = 10_000;
const WG_TEXT_TIMEOUT_MS = 6_000;
const MAX_WG_TEXT_FETCHES = 12;
const SHARE_LINK_RE = /^(vless|vmess|trojan|ss|ssr|hysteria2|hy2|hysteria|tuic|wireguard|socks|http|https|anytls):\/\//i;

function rec(v: unknown): JsonRecord | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as JsonRecord) : null;
}
function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}
function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
}
function enabled(src: JsonRecord | null): boolean {
  return !!src && src.enabled !== false && src.enabled !== 0 && src.enabled !== 'false';
}
function safeName(name: string): string {
  return name.replace(/[^\w.\- ]+/g, '-').replace(/\s+/g, '-').replace(/-+/g, '-');
}
function abs(url: string, origin: string): string {
  try {
    return new URL(url, origin).toString();
  } catch {
    return url;
  }
}

export function emptyConfigs(c: RemoteConnectionConfigs | null | undefined): boolean {
  return !c || (!c.files.length && !c.shareLinks.length && !c.credentials.length);
}

/** `/sub/{token}/{user}` (Eylan) → token + user, else null. */
export function parseEylanStyleSubUrl(url: string): { origin: string; token: string; user: string } | null {
  try {
    const u = new URL(url);
    const m = u.pathname.match(/\/sub\/([^/]+)\/([^/?#]+)\/?$/);
    if (!m) return null;
    return { origin: u.origin, token: decodeURIComponent(m[1]), user: decodeURIComponent(m[2]) };
  } catch {
    return null;
  }
}

/** Parse Eylan's public sub-page JSON. */
export function parseEylanSubpageData(json: JsonRecord, origin: string, fallbackUser: string): RemoteConnectionConfigs {
  const files: RemoteConfigFile[] = [];
  const shareLinks: Array<{ name: string; link: string }> = [];
  const credentials: RemoteConfigCredential[] = [];
  const token = str(json.token);
  const user = str(json.username) || fallbackUser;

  const ovpn = rec(json.openvpn);
  if (enabled(ovpn)) {
    // Token-protected profile URL the OpenVPN app can import (`.../sub/{token}/{user}/ovpn`).
    const importBase = str(ovpn!.import_url) ? abs(str(ovpn!.import_url), origin).replace(/\/+$/, '') : '';
    const importLink = (suffix: string) =>
      importBase ? `openvpn://import-profile/${importBase}${suffix}` : null;
    for (const gRaw of arr(ovpn!.groups)) {
      const g = rec(gRaw);
      if (!g) continue;
      const group = str(g.display_name || g.name || g.server_title) || 'OpenVPN';
      for (const epRaw of arr(g.endpoints)) {
        const ep = rec(epRaw);
        if (!ep || !token) continue;
        const epName = str(ep.name) || group;
        const epType = str(ep.type);
        if (epType === 'multi_server') {
          files.push({
            kind: 'openvpn',
            group,
            name: epName,
            filename: `${safeName(`${user}-${epName}`)}.ovpn`,
            downloadUrl: abs(`/download_multi_ovpn/${encodeURIComponent(token)}/${encodeURIComponent(user)}`, origin),
            importUrl: importLink(''),
          });
          continue;
        }
        const ports = arr(ep.ports).length ? arr(ep.ports) : arr(g.ports);
        for (const pRaw of ports) {
          const p = rec(pRaw);
          const port = p ? str(p.port) : '';
          const protocol = p ? str(p.protocol).toLowerCase() : '';
          if (!port || !protocol || !epType || !str(ep.id)) continue;
          const label = str(p!.display_name) || `Port ${port} / ${protocol.toUpperCase()}`;
          files.push({
            kind: 'openvpn',
            group,
            name: `${epName} - ${label}`,
            filename: `${safeName(`${user}-${epName}-${port}-${protocol}`)}.ovpn`,
            downloadUrl: abs(
              `/download_specific_ovpn/${[token, user, epType, str(ep.id), port, protocol].map(encodeURIComponent).join('/')}`,
              origin,
            ),
            importUrl: importLink(
              `/${[epType, str(ep.id), port, protocol].map(encodeURIComponent).join('/')}`,
            ),
          });
        }
      }
    }
    const auth = rec(ovpn!.auth);
    if (enabled(auth) && str(auth!.password)) {
      credentials.push({ kind: 'openvpn', servers: [], username: str(auth!.username) || user, password: str(auth!.password) });
    }
  }

  const wgServers = (servers: unknown, group: string) => {
    for (const raw of arr(servers)) {
      const s = rec(raw);
      const url = s ? str(s.download_url) : '';
      if (!url) continue;
      const name = str(s!.name) || str(s!.address) || group;
      files.push({
        kind: 'wireguard',
        group,
        name,
        filename: `${safeName(`${user}-${group}`)}.conf`,
        configText: str(s!.full_config_text) || null,
        downloadUrl: abs(url, origin),
      });
    }
  };
  const wg1 = rec(json.wireguard);
  if (enabled(wg1)) wgServers(wg1!.servers, str(wg1!.display_name) || 'WireGuard');
  for (const raw of arr(json.wg_instances)) {
    const inst = rec(raw);
    if (!enabled(inst)) continue;
    wgServers(inst!.servers, str(inst!.display_name) || str(inst!.name) || 'WireGuard');
  }

  for (const raw of arr(json.singbox)) {
    const inbound = rec(raw);
    if (!inbound) continue;
    for (const sRaw of arr(inbound.servers)) {
      const s = rec(sRaw);
      const link = s ? str(s.share_link) : '';
      if (!link || !SHARE_LINK_RE.test(link)) continue;
      shareLinks.push({ name: str(s!.name) || str(inbound.display_name) || 'sing-box', link });
    }
  }

  for (const kind of ['l2tp', 'cisco'] as const) {
    const c = rec(json[kind]);
    if (!enabled(c)) continue;
    const servers: string[] = [];
    for (const raw of arr(c!.servers)) {
      const a = str(rec(raw)?.address);
      if (a && !servers.includes(a)) servers.push(a);
    }
    const password = str(c!.password);
    if (!servers.length && !password) continue;
    credentials.push({ kind, servers, username: str(c!.username) || user, password: password || null, psk: str(c!.psk) || null });
  }

  return { files, shareLinks, credentials };
}

/** Decode a v2ray subscription body (base64 or plain) into share links. */
export function parseShareLinkFeed(body: string): Array<{ name: string; link: string }> {
  let text = String(body || '').trim();
  if (!text || text.startsWith('<') || text.startsWith('{')) return [];
  if (!text.includes('://')) {
    try {
      text = Buffer.from(text.replace(/\s+/g, ''), 'base64').toString('utf8');
    } catch {
      return [];
    }
  }
  const out: Array<{ name: string; link: string }> = [];
  for (const line of text.split(/\r?\n/)) {
    const link = line.trim();
    if (!SHARE_LINK_RE.test(link) || /^https?:\/\//i.test(link)) continue;
    let name = '';
    const hash = link.indexOf('#');
    if (hash >= 0) {
      try {
        name = decodeURIComponent(link.slice(hash + 1));
      } catch {
        name = link.slice(hash + 1);
      }
    }
    if (!name && /^vmess:\/\//i.test(link)) {
      try {
        name = str(JSON.parse(Buffer.from(link.slice(8), 'base64').toString('utf8')).ps);
      } catch {
        /* unnamed */
      }
    }
    out.push({ name: name || link.split('://')[0].toUpperCase(), link });
  }
  return out;
}

async function timedFetch(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal, redirect: 'follow' });
  } finally {
    clearTimeout(timer);
  }
}

/** Fill WireGuard config text (QR needs it) from the public download links. */
async function fillWireGuardText(configs: RemoteConnectionConfigs): Promise<void> {
  const missing = configs.files
    .filter((f) => f.kind === 'wireguard' && !f.configText && f.downloadUrl)
    .slice(0, MAX_WG_TEXT_FETCHES);
  await Promise.all(
    missing.map(async (f) => {
      try {
        const res = await timedFetch(String(f.downloadUrl), {}, WG_TEXT_TIMEOUT_MS);
        const text = res.ok ? await res.text() : '';
        if (/\[Interface\]/i.test(text)) f.configText = text;
        const cd = res.headers.get('content-disposition') || '';
        const m = cd.match(/filename="?([^";]+\.conf)"?/i);
        if (m) f.filename = m[1];
      } catch {
        /* the download link still works */
      }
    }),
  );
}

/**
 * Configs from a native subscription URL. Never throws; returns null when nothing usable.
 */
export async function fetchConfigsFromNativeSubUrl(subUrl: string): Promise<RemoteConnectionConfigs | null> {
  const url = String(subUrl || '').trim();
  if (!/^https?:\/\//i.test(url)) return null;

  const eylan = parseEylanStyleSubUrl(url);
  if (eylan) {
    try {
      const res = await timedFetch(
        `${eylan.origin}/get_subpage_download_data/${encodeURIComponent(eylan.token)}/${encodeURIComponent(eylan.user)}`,
        { headers: { Accept: 'application/json' } },
        FETCH_TIMEOUT_MS,
      );
      if (res.ok) {
        const json = rec(await res.json().catch(() => null));
        if (json) {
          const configs = parseEylanSubpageData(json, eylan.origin, eylan.user);
          if (!emptyConfigs(configs)) {
            await fillWireGuardText(configs);
            return configs;
          }
        }
      }
    } catch {
      /* fall through to the feed attempt */
    }
  }

  try {
    const res = await timedFetch(url, { headers: { 'User-Agent': 'v2rayNG/1.9.0', Accept: '*/*' } }, FETCH_TIMEOUT_MS);
    if (!res.ok) return null;
    const shareLinks = parseShareLinkFeed(await res.text());
    return shareLinks.length ? { files: [], shareLinks, credentials: [] } : null;
  } catch {
    return null;
  }
}

export type EylanPublicStats = {
  up?: number;
  down?: number;
  /** Bytes; 0 = unlimited. */
  total?: number;
  /** Epoch ms; undefined when Eylan reports no fixed date (unlimited / waiting). */
  expiryTime?: number;
  isExpired?: boolean;
};

/**
 * Live usage / expiry of an Eylan user from the public `/get_user_data/{user}` record
 * on the sub link's host (the API user record has no expiry field).
 */
export async function fetchEylanPublicStats(subUrl: string): Promise<EylanPublicStats | null> {
  const eylan = parseEylanStyleSubUrl(String(subUrl || '').trim());
  if (!eylan) return null;
  try {
    const res = await timedFetch(
      `${eylan.origin}/get_user_data/${encodeURIComponent(eylan.user)}`,
      { headers: { Accept: 'application/json' } },
      6_000,
    );
    if (!res.ok) return null;
    const json = rec(await res.json().catch(() => null));
    const user = rec(json?.user);
    if (!user) return null;
    const out: EylanPublicStats = {};
    const num = (v: unknown) => (typeof v === 'number' ? v : Number(str(v)));
    const up = num(user.upload_bytes);
    const down = num(user.download_bytes);
    if (Number.isFinite(up)) out.up = up;
    if (Number.isFinite(down)) out.down = down;
    const limit = num(user.data_limit);
    if (Number.isFinite(limit)) {
      const unit = str(user.data_limit_unit).toUpperCase();
      out.total = limit > 0 ? Math.round(limit * (unit === 'MB' ? 1024 ** 2 : 1024 ** 3)) : 0;
    }
    const iso = str(user.expiry_date_iso);
    const ms = iso ? Date.parse(iso) : NaN;
    if (Number.isFinite(ms) && ms > 0) out.expiryTime = ms;
    if (typeof json!.is_expired === 'boolean') out.isExpired = json!.is_expired as boolean;
    return out;
  } catch {
    return null;
  }
}
