import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { DomainStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { PanelDriverRegistry } from '../../panels/native/panel-driver.registry';
import { isExternalPanelType } from '../../panels/native/native-panel-capabilities';
import {
  rewriteSubscriptionDeliveryHost,
  subscriptionUrlFromProviderMeta,
} from '../../common/utils/native-sub-url';
import { OutputCacheService } from './output-cache.service';
import { resolveOutputType } from './output-type.resolver';
import { parseConnectionExtras } from './connection-extras';
import { buildWireGuardOutput } from './builders/wireguard-output.builder';
import { buildSubscriptionOutput } from './builders/subscription-output.builder';
import { buildGenericOutput } from './builders/generic-output.builder';
import { buildExternalPanelSubscriptionOutput } from './builders/external-panel-subscription.builder';
import type { ClientOutputModel } from './client-output.types';
import { panelPublicOrigin } from '../../common/utils/panel-port.util';
import type { RemoteConnectionConfigs } from '../../panels/native/panel-driver.types';
import { emptyConfigs, fetchConfigsFromNativeSubUrl } from './native-sub-configs.util';

/** Remote panels answer slowly; reuse a config bundle briefly across portal requests. */
const EXTERNAL_CONFIGS_TTL_MS = 60_000;
const EXTERNAL_CONFIGS_TIMEOUT_MS = 25_000;

const CLIENT_INCLUDE = {
  panel: { select: { id: true, url: true, subUrl: true, name: true, panelType: true } },
  inbounds: {
    include: {
      inbound: {
        include: {
          panel: { select: { id: true, url: true, subUrl: true, name: true, panelType: true } },
        },
      },
    },
  },
} as const;

const PANEL_SELECT = {
  id: true,
  url: true,
  subUrl: true,
  name: true,
  panelType: true,
} as const;

@Injectable()
export class ClientOutputService {
  private readonly logger = new Logger(ClientOutputService.name);
  private readonly configsCache = new Map<
    string,
    { at: number; value: RemoteConnectionConfigs | null }
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: OutputCacheService,
    private readonly panelDrivers: PanelDriverRegistry,
  ) {}

  /**
   * Build protocol-aware connection output for a client (by DB id).
   */
  async getOutputByClientId(
    clientId: string,
    opts?: { origin?: string; inboundId?: string },
  ): Promise<ClientOutputModel> {
    const client = await this.prisma.client.findUnique({
      where: { id: clientId },
      include: {
        panel: { select: PANEL_SELECT },
        inbounds: {
          include: {
            inbound: {
              include: {
                panel: { select: PANEL_SELECT },
              },
            },
          },
        },
      },
    });
    if (!client) throw new NotFoundException('Client not found');
    return this.buildForClient(client, opts);
  }

  /**
   * Resolve by subId / subToken / email / uuid (portal / storefront).
   */
  async getOutputBySubscriptionKey(
    key: string,
    opts?: { origin?: string },
  ): Promise<ClientOutputModel> {
    const client = await this.prisma.client.findFirst({
      where: {
        OR: [
          { subId: key },
          { subToken: key },
          { id: key },
          { email: key },
          { uuid: key },
        ],
      },
      include: {
        panel: { select: PANEL_SELECT },
        inbounds: {
          include: {
            inbound: {
              include: {
                panel: { select: PANEL_SELECT },
              },
            },
          },
        },
      },
    });
    if (!client) throw new NotFoundException('Subscription not found');
    return this.buildForClient(client, opts);
  }

  private findClientByKey(key: string) {
    return this.prisma.client.findFirst({
      where: {
        OR: [{ subId: key }, { subToken: key }, { id: key }, { email: key }, { uuid: key }],
      },
      include: CLIENT_INCLUDE,
    });
  }

  private clientPanel(client: any) {
    const panel = client?.inbounds?.[0]?.inbound?.panel || client?.panel || null;
    return { panel, panelType: String(panel?.panelType || '').toLowerCase() };
  }

  /**
   * Configs of an external-panel client (Eylan: WireGuard/OpenVPN files, sing-box links).
   * Null for 3x-ui clients or when the panel does not report configs.
   */
  async getExternalConfigsByKey(key: string): Promise<RemoteConnectionConfigs | null> {
    const client = await this.findClientByKey(key);
    if (!client) return null;
    return this.getExternalConfigsForClient(client);
  }

  private async getExternalConfigsForClient(client: any): Promise<RemoteConnectionConfigs | null> {
    const { panel, panelType } = this.clientPanel(client);
    if (!isExternalPanelType(panelType)) return null;
    const panelId = String(panel?.id || client.panelId || '');
    const username = String(client.remoteUsername || client.email || '').trim();
    if (!panelId || !username) return null;
    const driver = this.panelDrivers.get(panelType);
    const cacheKey = `${panelId}|${username}`;
    const hit = this.configsCache.get(cacheKey);
    if (hit && Date.now() - hit.at < EXTERNAL_CONFIGS_TTL_MS) return hit.value;

    const timeout = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), EXTERNAL_CONFIGS_TIMEOUT_MS),
    );
    // Source 1: the Premium driver (panel API). Source 2: the client's own native sub
    // link (public Eylan sub-page data / Pasarguard feed) — works without the API key
    // and on any Premium version.
    const fromDriver =
      driver?.getConnectionConfigs && driver.panelType === panelType
        ? Promise.race([driver.getConnectionConfigs(panelId, username), timeout]).catch(
            (err: any) => {
              this.logger.warn(
                `Config fetch failed for ${username} on ${panelType}: ${err?.message || err}`,
              );
              return null;
            },
          )
        : Promise.resolve(null);
    const fromSubLink = this.nativeSubUrlForClient(client, panel, panelType, panelId, username)
      .then((url) => (url ? Promise.race([fetchConfigsFromNativeSubUrl(url), timeout]) : null))
      .catch(() => null);
    const [a, b] = await Promise.all([fromSubLink, fromDriver]);
    let value: RemoteConnectionConfigs | null = null;
    if (!emptyConfigs(a) && !emptyConfigs(b)) {
      // Files from the sub link (same as the panel's own page, incl. app import links);
      // links / logins from whichever source reports more.
      const pick = <T,>(x: T[], y: T[]) => (x.length >= y.length ? x : y);
      value = {
        files: a!.files.length ? a!.files : b!.files,
        shareLinks: pick(a!.shareLinks, b!.shareLinks),
        credentials: pick(a!.credentials, b!.credentials),
      };
    } else {
      value = !emptyConfigs(a) ? a : !emptyConfigs(b) ? b : null;
    }
    if (!value) {
      this.logger.warn(`No connection configs found for ${username} on ${panelType}`);
    }
    if (!value) {
      // Keep serving the last good bundle; otherwise remember the miss only briefly
      // (portal output, nodes and /s/ all ask at once) so a later load retries.
      if (hit?.value) return hit.value;
      this.configsCache.set(cacheKey, { at: Date.now() - EXTERNAL_CONFIGS_TTL_MS + 15_000, value: null });
      return null;
    }
    this.configsCache.set(cacheKey, { at: Date.now(), value });
    if (this.configsCache.size > 2000) {
      const oldest = this.configsCache.keys().next().value;
      if (oldest) this.configsCache.delete(oldest);
    }
    return value;
  }

  /** Absolute native subscription URL of an external-panel client (stored, else live). */
  private async nativeSubUrlForClient(
    client: any,
    panel: { url?: string | null; subUrl?: string | null } | null,
    panelType: string,
    panelId: string,
    username: string,
  ): Promise<string | null> {
    let url =
      subscriptionUrlFromProviderMeta(client.providerMeta) ||
      (await this.fetchLiveSubscriptionUrl(panelType, panelId, username));
    if (!url) return null;
    if (!/^https?:\/\//i.test(url)) {
      const base = String(panel?.url || panel?.subUrl || '').trim();
      if (!base) return null;
      try {
        url = new URL(url, base.includes('://') ? base : `https://${base}`).toString();
      } catch {
        return null;
      }
    }
    return url;
  }

  /** Body of one external config file (index into `configs.files`). */
  async getExternalConfigFile(
    key: string,
    index: number,
  ): Promise<{ body: string; filename: string; contentType: string } | null> {
    const configs = await this.getExternalConfigsByKey(key);
    const file = configs?.files?.[index];
    if (!file) return null;
    let body = String(file.configText || '');
    if (!body && file.downloadUrl && /^https?:\/\//i.test(file.downloadUrl)) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), EXTERNAL_CONFIGS_TIMEOUT_MS);
      try {
        const res = await fetch(file.downloadUrl, { signal: controller.signal });
        if (res.ok) body = await res.text();
      } catch (err: any) {
        this.logger.warn(`Config download failed (${file.filename}): ${err?.message || err}`);
      } finally {
        clearTimeout(timer);
      }
    }
    if (!body) return null;
    const filename =
      String(file.filename || '').replace(/[\r\n"\\/]/g, '').trim() ||
      (file.kind === 'openvpn' ? 'client.ovpn' : 'client.conf');
    return {
      body,
      filename,
      contentType:
        file.kind === 'openvpn' ? 'application/x-openvpn-profile' : 'text/plain; charset=utf-8',
    };
  }

  /**
   * Config file body for download endpoints. Returns null if not config-capable.
   */
  async getConfigFile(clientIdOrKey: string, by: 'clientId' | 'subscriptionKey') {
    const model =
      by === 'clientId'
        ? await this.getOutputByClientId(clientIdOrKey)
        : await this.getOutputBySubscriptionKey(clientIdOrKey);

    if (model.outputType !== 'wireguard') {
      return null;
    }
    const configText = model.payload?.configText;
    if (!configText || typeof configText !== 'string') {
      return null;
    }
    const filename =
      (typeof model.payload?.downloadFilename === 'string' &&
        model.payload.downloadFilename) ||
      'client.conf';
    return { configText, filename, contentType: 'text/plain; charset=utf-8' };
  }

  private async buildForClient(
    client: any,
    opts?: { origin?: string; inboundId?: string },
  ): Promise<ClientOutputModel> {
    const inboundRel =
      (opts?.inboundId
        ? client.inbounds?.find((r: any) => r.inboundId === opts.inboundId)
        : null) || client.inbounds?.[0];
    const inbound = inboundRel?.inbound || null;
    const panel = inbound?.panel || client.panel || null;
    const panelType = String(panel?.panelType || '').toLowerCase();

    const envelope = parseConnectionExtras(client.connectionExtras);
    const protocol = this.resolveDisplayProtocol(
      envelope?.protocol,
      inbound?.protocol,
      panelType,
    );
    const outputType = isExternalPanelType(panelType)
      ? 'subscription'
      : resolveOutputType(protocol);

    const origin = await this.resolvePublicOrigin(client.adminId, opts?.origin);
    const skipCache = isExternalPanelType(panelType);
    const cacheKey = this.cache.buildKey({
      uuid: client.uuid,
      updatedAt: client.updatedAt,
      inboundId: inbound?.id,
      origin: origin || '',
    });
    if (!skipCache) {
      const cached = this.cache.get(cacheKey);
      if (cached) {
        return cached;
      }
    }

    let model: ClientOutputModel;
    const ctx = {
      clientId: client.id,
      protocol,
      client: {
        id: client.id,
        email: client.email,
        remark: client.remark,
        subId: client.subId,
        subToken: client.subToken,
        uuid: client.uuid,
        connectionExtras: client.connectionExtras,
      },
      inbound: inbound
        ? {
            id: inbound.id,
            protocol: inbound.protocol,
            port: inbound.port,
            tag: inbound.tag,
            panel: inbound.panel || panel,
          }
        : panel
          ? {
              id: '',
              protocol: panelType,
              port: 0,
              tag: '',
              panel,
            }
          : null,
      origin,
    };

    if (isExternalPanelType(panelType)) {
      model = await this.buildExternalPanelOutput(client, panel, panelType);
    } else if (outputType === 'wireguard') {
      model = buildWireGuardOutput(ctx);
    } else if (outputType === 'subscription') {
      model = buildSubscriptionOutput(ctx);
    } else {
      model = buildGenericOutput({ clientId: client.id, protocol });
    }

    if (!skipCache) {
      this.cache.set(cacheKey, model);
    }
    this.logger.debug(
      `Built output ${model.outputType} for client ${client.id} (${protocol})`,
    );
    return model;
  }

  /** Ignore placeholder `unknown` extras so native panel types can drive the renderer. */
  private resolveDisplayProtocol(
    extrasProtocol: string | undefined,
    inboundProtocol: string | undefined,
    panelType: string,
  ): string {
    const extra = String(extrasProtocol || '').toLowerCase().trim();
    if (extra && extra !== 'unknown') return extra;
    const inbound = String(inboundProtocol || '').toLowerCase().trim();
    if (inbound && inbound !== 'unknown') return inbound;
    if (isExternalPanelType(panelType)) return panelType;
    return extra || inbound || 'unknown';
  }

  private async buildExternalPanelOutput(
    client: any,
    panel: { id?: string; url?: string | null; subUrl?: string | null } | null,
    panelType: string,
  ): Promise<ClientOutputModel> {
    const username = String(client.remoteUsername || client.email || '').trim();
    const panelId = String(panel?.id || client.panelId || '');
    const stored = subscriptionUrlFromProviderMeta(client.providerMeta);
    let nativeSubUrl = stored;

    if (panelId && username) {
      const live = await this.fetchLiveSubscriptionUrl(panelType, panelId, username);
      if (live) nativeSubUrl = live;
    }

    if (nativeSubUrl && nativeSubUrl !== stored) {
      void this.rememberSubscriptionUrl(client.id, client.providerMeta, nativeSubUrl);
    }

    // Delivery domain lives on panel.subUrl. Fall back to the panel API host so a
    // relative `/sub/{token}` from Pasarguard still becomes an absolute link.
    const deliveryBase = String(panel?.subUrl || panel?.url || '').trim();
    const systemSubUrl = nativeSubUrl
      ? rewriteSubscriptionDeliveryHost(nativeSubUrl, deliveryBase)
      : '';
    const absoluteNative =
      nativeSubUrl && !/^https?:\/\//i.test(String(nativeSubUrl))
        ? systemSubUrl || nativeSubUrl
        : nativeSubUrl;

    const configs = await this.getExternalConfigsForClient(client);
    const model = buildExternalPanelSubscriptionOutput({
      clientId: client.id,
      protocol: panelType,
      nativeSubUrl: absoluteNative,
      systemSubUrl,
    });
    if (configs && (configs.files.length || configs.shareLinks.length || configs.credentials.length)) {
      model.payload.configs = {
        files: configs.files.map((f, index) => ({
          index,
          kind: f.kind,
          group: f.group,
          name: f.name,
          filename: f.filename,
          // WireGuard apps import by QR; OpenVPN profiles are download-only.
          configText: f.kind === 'wireguard' ? f.configText || null : null,
          importUrl: f.importUrl || null,
        })),
        shareLinks: configs.shareLinks,
        credentials: configs.credentials,
      };
      if (!model.methods.includes('download')) model.methods = [...model.methods, 'download'];
    }
    return model;
  }

  private async fetchLiveSubscriptionUrl(
    panelType: string,
    panelId: string,
    username: string,
  ): Promise<string | null> {
    const driver = this.panelDrivers.get(panelType);
    if (!driver || driver.panelType !== panelType) return null;
    try {
      if (driver.getSubscriptionUrl) {
        const fromDriver = await driver.getSubscriptionUrl(panelId, username);
        if (fromDriver) return fromDriver;
      }
      const snap = await driver.getClient(panelId, username);
      return snap?.subscriptionUrl || null;
    } catch (err: any) {
      this.logger.warn(
        `Native sub URL fetch failed for ${username} on ${panelType}: ${err?.message || err}`,
      );
      return null;
    }
  }

  private rememberSubscriptionUrl(
    clientId: string,
    providerMeta: unknown,
    url: string,
  ): void {
    const meta =
      providerMeta && typeof providerMeta === 'object' && !Array.isArray(providerMeta)
        ? { ...(providerMeta as Record<string, unknown>) }
        : {};
    if (String(meta.subscriptionUrl || '') === url) return;
    void this.prisma.client
      .update({
        where: { id: clientId },
        data: {
          providerMeta: { ...meta, subscriptionUrl: url } as Prisma.InputJsonValue,
        },
      })
      .catch(() => undefined);
  }

  /**
   * Panel `/s/{token}` links use the admin's verified Premium custom domain
   * (not the request host, which is often the default panel domain).
   */
  private async resolvePublicOrigin(
    adminId?: string | null,
    fallback?: string,
  ): Promise<string | undefined> {
    let host = '';
    if (adminId) {
      const owned = await this.prisma.domain.findFirst({
        where: {
          adminId,
          status: { in: [DomainStatus.VERIFIED, DomainStatus.SSL_ACTIVE] },
        },
        select: { domain: true },
        orderBy: { updatedAt: 'desc' },
      });
      host = String(owned?.domain || '').trim();
      if (!host) {
        const store = await this.prisma.storeProfile.findUnique({
          where: { adminId },
          include: { domain: { select: { domain: true, status: true } } },
        });
        const status = store?.domain?.status;
        if (
          store?.domain?.domain &&
          (status === DomainStatus.VERIFIED || status === DomainStatus.SSL_ACTIVE)
        ) {
          host = store.domain.domain.trim();
        }
      }
    }
    if (host) {
      // Custom domains are served by the same nginx, so they share its port.
      return panelPublicOrigin(host) || undefined;
    }
    return fallback || undefined;
  }
}
