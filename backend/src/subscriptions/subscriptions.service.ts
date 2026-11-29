import {
  Injectable,
  NotFoundException,
  Logger,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { ClientOutputService } from '../clients/output/client-output.service';
import { PrismaService } from '../prisma/prisma.service';
import axios from 'axios';
import * as https from 'https';
import { Response, Request } from 'express';
import { normalizeTelegramLink } from '../common/utils/telegram-link';
import { collectNativeSubscriptionUrls, collectPublicNativeSubscriptionUrls, customerFacingSubscriptionUrl, panelDeliveryHostnames, panelSubUrlHostnames, subscriptionUrlFromProviderMeta } from '../common/utils/native-sub-url';
import { fetchEylanPublicStats, type EylanPublicStats } from '../clients/output/native-sub-configs.util';
import {
  extractRawLinkUrisFromHtml,
  looksLikeSubscriptionHtml,
} from '../common/utils/native-sub-html-links';
import { isExternalPanelType } from '../panels/native/native-panel-capabilities';
import { pickSubscriptionOwners } from '../common/utils/subscription-owner.util';
import { supports3xUi380Api } from '../common/utils/panel-version.util';
import {
  configDisplayNameFromUri,
  getUriRemark,
  parseUriEndpoint,
} from '../common/utils/sub-link-remark';
import {
  looksLikeStructuredSubFeed,
  nativeFetchUserAgent,
  structuredFeedContentType,
  tryDecodeSubBody,
} from '../common/utils/subscription-feed.util';
import { getRequestOrigin } from '../common/utils/request-origin';
import { PanelsService } from '../panels/panels.service';

const NATIVE_SUB_UA = 'v2rayNG/1.10.0';
/** Browser UA so 3x-ui renders the custom HTML template with `{{ .links }}`. */
const NATIVE_SUB_BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

type PortalNode = { link: string; protocol: string; tag: string };

@Injectable()
export class SubscriptionsService {
  private readonly logger = new Logger(SubscriptionsService.name);

  constructor(
    private prisma: PrismaService,
    @Inject(forwardRef(() => PanelsService))
    private panelsService: PanelsService,
    private clientOutput: ClientOutputService,
  ) {}

  /** Share links an external panel (Eylan sing-box) reports for this subscription. */
  private async externalShareLinks(key: string): Promise<string[]> {
    const configs = await this.clientOutput.getExternalConfigsByKey(key).catch(() => null);
    return (configs?.shareLinks || []).map((l) => l.link).filter(Boolean);
  }

  private readonly eylanStatsCache = new Map<string, { at: number; value: EylanPublicStats | null }>();

  private async eylanStats(subUrl: string): Promise<EylanPublicStats | null> {
    const hit = this.eylanStatsCache.get(subUrl);
    if (hit && Date.now() - hit.at < 30_000) return hit.value;
    const value = await fetchEylanPublicStats(subUrl);
    this.eylanStatsCache.set(subUrl, { at: Date.now(), value });
    if (this.eylanStatsCache.size > 2000) {
      const oldest = this.eylanStatsCache.keys().next().value;
      if (oldest) this.eylanStatsCache.delete(oldest);
    }
    return value;
  }

  async getSubscriptionDetails(id: string) {
    const matched = await this.prisma.client.findMany({
      where: {
        OR: [
          { subId: id },
          { id: id },
          { email: id },
          { uuid: id },
          { subToken: id },
        ],
      },
      include: {
        admin: {
          select: {
            portalSettings: true,
          },
        },
        panel: {
          select: {
            panelType: true,
            subUrl: true,
            apiVersion: true,
            capabilities: true,
          },
        },
        inbounds: {
          select: {
            inbound: {
              select: {
                id: true,
                tag: true,
                remark: true,
                port: true,
                protocol: true,
                panelInboundId: true,
                nodeName: true,
                panel: {
                  select: {
                    id: true,
                    name: true,
                    url: true,
                    subUrl: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!matched || matched.length === 0) {
      throw new NotFoundException('Subscription not found');
    }
    // Same key on unrelated services (Eylan `user327` + a 3x-ui `user327`) must not merge.
    const clients = pickSubscriptionOwners(matched, id);

    const primaryClient = clients[0];
    const adminPortal =
      ((primaryClient.admin as any)?.portalSettings as Record<string, unknown> | null) || {};

    // Prefer Brand.theme (Premium Branding) as source of truth for portal themes.
    let portalSettings: Record<string, unknown> = { ...adminPortal };
    try {
      const adminId = (primaryClient as any).adminId as string | null | undefined;
      if (adminId) {
        const brand = await this.prisma.brand.findUnique({
          where: { adminId },
          select: {
            theme: true,
            logo: true,
            logoDark: true,
            name: true,
            primaryColor: true,
            portalSettings: true,
          },
        });
        if (brand) {
          const brandPortal =
            brand.portalSettings && typeof brand.portalSettings === 'object'
              ? (brand.portalSettings as Record<string, unknown>)
              : {};
          portalSettings = {
            ...brandPortal,
            ...portalSettings,
            theme: brand.theme || portalSettings.theme,
            logoUrl: portalSettings.logoUrl || brand.logo || undefined,
            logoDarkUrl: portalSettings.logoDarkUrl || brand.logoDark || undefined,
            portalName: portalSettings.portalName || brand.name || undefined,
            primaryColor: portalSettings.primaryColor || brand.primaryColor || undefined,
            subscriptionTitleMode:
              portalSettings.subscriptionTitleMode ||
              brandPortal.subscriptionTitleMode ||
              'brand',
            subscriptionTitleCustom:
              portalSettings.subscriptionTitleCustom ||
              brandPortal.subscriptionTitleCustom ||
              '',
          };
        }
      }
    } catch {
      /* Brand table may be absent on some installs */
    }

    if (portalSettings.telegramLink) {
      portalSettings = {
        ...portalSettings,
        telegramLink: normalizeTelegramLink(String(portalSettings.telegramLink)),
      };
    }

    let totalUp = 0n;
    let totalDown = 0n;
    let maxTotal = 0n;
    const allInbounds = [];

    for (const c of clients) {
      totalUp += c.up;
      totalDown += c.down;
      if (c.total > maxTotal) maxTotal = c.total;

      if (c.inbounds) {
        for (const ci of c.inbounds) {
          if (ci.inbound) allInbounds.push(ci.inbound);
        }
      }
    }

    const panelMeta = primaryClient.panel as {
      panelType?: string | null;
      subUrl?: string | null;
      apiVersion?: string | null;
      capabilities?: unknown;
    } | null;
    const showDeviceLimit =
      !!panelMeta &&
      !isExternalPanelType(panelMeta.panelType) &&
      supports3xUi380Api({
        apiVersion: panelMeta.apiVersion,
        capabilities: panelMeta.capabilities,
      });

    // Eylan: read live usage / expiry from the public user record on the sub link's
    // host, so the portal is right even before the next panel sync.
    let up = Number(totalUp);
    let down = Number(totalDown);
    let total = Number(maxTotal);
    let expiryTime = Number(primaryClient.expiryTime);
    if (String(panelMeta?.panelType || '').toLowerCase() === 'eylan') {
      const subUrl = subscriptionUrlFromProviderMeta(primaryClient.providerMeta);
      const live = subUrl ? await this.eylanStats(subUrl) : null;
      if (live) {
        if (live.up !== undefined) up = live.up;
        if (live.down !== undefined) down = live.down;
        if (live.total !== undefined) total = live.total;
        if (live.expiryTime) expiryTime = live.expiryTime;
      }
    }

    return {
      id: primaryClient.id,
      uuid: primaryClient.uuid,
      subId: primaryClient.subId,
      subToken: primaryClient.subToken,
      email: primaryClient.email,
      remark: primaryClient.remark,
      enable: primaryClient.enable,
      up,
      down,
      total,
      expiryTime,
      createdAt: primaryClient.createdAt,
      limitIp: primaryClient.limitIp ?? 0,
      showDeviceLimit,
      portalSettings,
      inbound: allInbounds[0] || null,
      inbounds: allInbounds,
      providerMeta: primaryClient.providerMeta,
      panelType: panelMeta?.panelType || null,
      panelSubUrl: panelMeta?.subUrl || null,
    };
  }

  private tryDecodeSubBody(content: string): string {
    return tryDecodeSubBody(content);
  }

  private uriLineToNode(line: string, email?: string | null): PortalNode {
    const [protocol] = line.split('://');
    const emails = email ? [String(email).trim()].filter(Boolean) : [];
    const tag =
      configDisplayNameFromUri(line, emails) ||
      getUriRemark(line) ||
      'Unknown';
    return {
      link: line,
      protocol: (protocol || 'unknown').toUpperCase(),
      tag,
    };
  }

  private parseUriNodesFromText(content: string, email?: string | null): PortalNode[] {
    const decoded = this.tryDecodeSubBody(content);
    const lines = String(decoded)
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const nodes: PortalNode[] = [];
    const seen = new Set<string>();
    for (const line of lines) {
      if (!/^[a-z0-9+.-]+:\/\//i.test(line)) continue;
      if (seen.has(line)) continue;
      seen.add(line);
      nodes.push(this.uriLineToNode(line, email));
    }
    return nodes;
  }

  /**
   * Same source as neo themes: `{{ range .links }}` rendered into `.raw-link`.
   * @see https://github.com/MHSanaei/3x-ui/blob/main/docs/custom-subscription-templates.md
   */
  private parseUriNodesFromHtml(html: string, email?: string | null): PortalNode[] {
    const uris = extractRawLinkUrisFromHtml(html);
    const nodes: PortalNode[] = [];
    const seen = new Set<string>();
    for (const uri of uris) {
      if (seen.has(uri)) continue;
      seen.add(uri);
      nodes.push(this.uriLineToNode(uri, email));
    }
    return nodes;
  }

  private async fetchNativePageBody(
    url: string,
    headers: Record<string, string>,
  ): Promise<string | null> {
    try {
      const response = await axios.get(url, {
        httpsAgent: new https.Agent({ rejectUnauthorized: false }),
        timeout: 12000,
        responseType: 'text',
        transformResponse: [(d) => d],
        headers,
        maxRedirects: 5,
      });
      if (response?.data == null) return null;
      return typeof response.data === 'string'
        ? response.data
        : JSON.stringify(response.data);
    } catch (err: any) {
      this.logger.error(`Failed to fetch native nodes from ${url}`, err.message);
      return null;
    }
  }

  /** Unique panel ids linked through ClientInbound. */
  private collectPanelIds(
    inbounds: Array<{ panel?: { id?: string } | null }>,
  ): string[] {
    const ids = new Set<string>();
    for (const ib of inbounds || []) {
      const id = ib?.panel?.id;
      if (id) ids.add(id);
    }
    return [...ids];
  }

  /**
   * Fallback when public /sub/ is unreachable from this host:
   * pull the same URI list via authenticated 3x-ui API.
   */
  private async fetchNodesFromPanelApi(
    inbounds: Array<{ panel?: { id?: string } | null }>,
    email: string,
    subId?: string | null,
  ): Promise<PortalNode[]> {
    const panelIds = this.collectPanelIds(inbounds);
    if (panelIds.length === 0) return [];

    const seen = new Set<string>();
    const nodes: PortalNode[] = [];
    for (const panelId of panelIds) {
      try {
        const links = await this.panelsService.getClientProtocolLinks(panelId, {
          email,
          subId,
        });
        for (const link of links) {
          if (seen.has(link)) continue;
          seen.add(link);
          nodes.push(this.uriLineToNode(link, email));
        }
      } catch (err: any) {
        this.logger.warn(
          `[SUB_NODES] Panel API links failed panel=${panelId}: ${err.message}`,
        );
      }
    }
    return nodes;
  }

  private uriUsesPanelApiHost(link: string, panelHosts: string[]): boolean {
    const ep = parseUriEndpoint(link);
    if (!ep?.address) return false;
    const addr = ep.address.replace(/^www\./i, '').toLowerCase();
    return panelHosts.includes(addr);
  }

  private nodesStampedWithDeliveryHost(
    nodes: PortalNode[],
    inbounds: Array<{ panel?: { url?: string | null; subUrl?: string | null } | null }>,
  ): boolean {
    const hosts = panelDeliveryHostnames(inbounds);
    if (!hosts.length) return false;
    return nodes.some((n) => this.uriUsesPanelApiHost(n.link, hosts));
  }

  private async pullUriNodesFromUrls(
    urls: string[],
    email?: string | null,
  ): Promise<PortalNode[]> {
    if (!urls.length) return [];
    const nodes: PortalNode[] = [];
    const seen = new Set<string>();
    const pushAll = (list: PortalNode[]) => {
      for (const node of list) {
        if (seen.has(node.link)) continue;
        seen.add(node.link);
        nodes.push(node);
      }
    };

    for (const url of urls) {
      // 1) Browser request → custom HTML template with {{ .links }} (Hosts names/addrs)
      const htmlBody = await this.fetchNativePageBody(url, {
        'User-Agent': NATIVE_SUB_BROWSER_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      });
      if (
        htmlBody &&
        (looksLikeSubscriptionHtml(htmlBody) || /raw-link/i.test(htmlBody))
      ) {
        const fromHtml = this.parseUriNodesFromHtml(htmlBody, email);
        if (fromHtml.length) {
          this.logger.log(
            `[SUB_NODES] Native HTML .links from ${url} → ${fromHtml.length} node(s)`,
          );
          pushAll(fromHtml);
          continue;
        }
      }

      // 2) Client UA → base64/text subscription feed (may stamp CDN host)
      const feedBody = await this.fetchNativePageBody(url, {
        'User-Agent': NATIVE_SUB_UA,
        Accept: '*/*',
      });
      if (!feedBody) continue;
      if (looksLikeSubscriptionHtml(feedBody)) {
        pushAll(this.parseUriNodesFromHtml(feedBody, email));
      } else {
        pushAll(this.parseUriNodesFromText(feedBody, email));
      }
    }

    return nodes;
  }

  /**
   * Individual configs must match the native 3x-ui HTML page (`{{ .links }}`),
   * not panel API copy-links or a client feed stamped with the wrong CDN host.
   */
  private async resolveProtocolNodes(input: {
    email: string;
    subId?: string | null;
    inbounds: any[];
  }): Promise<PortalNode[]> {
    const { email, subId, inbounds } = input;
    const key = subId || email;

    const publicFeeds = collectPublicNativeSubscriptionUrls(inbounds || [], key);
    if (publicFeeds.length) {
      const nodes = await this.pullUriNodesFromUrls(publicFeeds, email);
      if (nodes.length) {
        this.logger.log(
          `[SUB_NODES] Public native page email=${email} → ${nodes.length} node(s)`,
        );
        return nodes;
      }
      this.logger.warn(
        `[SUB_NODES] Public native page empty for email=${email}; trying panel API`,
      );
    }

    const apiNodes = await this.fetchNodesFromPanelApi(inbounds || [], email, subId);
    if (apiNodes.length) {
      const subHosts = panelSubUrlHostnames(inbounds || []);
      const withoutCdn = subHosts.length
        ? apiNodes.filter((n) => !this.uriUsesPanelApiHost(n.link, subHosts))
        : apiNodes;
      return (withoutCdn.length ? withoutCdn : apiNodes).map((n) =>
        this.uriLineToNode(n.link, email),
      );
    }

    const fallback = collectNativeSubscriptionUrls(inbounds || [], key).filter(
      (u) => !publicFeeds.includes(u),
    );
    if (fallback.length) {
      const nodes = await this.pullUriNodesFromUrls(fallback, email);
      if (nodes.length) return nodes;
    }

    return [];
  }

  async getSubscriptionNodes(id: string) {
    const details = await this.getSubscriptionDetails(id);
    const { email, subId, inbounds } = details;

    const externalLinks = await this.externalShareLinks(id);
    if (externalLinks.length) {
      return externalLinks.map((l) => this.uriLineToNode(l, email));
    }
    // Eylan / Pasarguard: only what that panel reports. Never fall back to the 3x-ui
    // lookups below, which go by email and would show another service's configs.
    if (isExternalPanelType(String(details.panelType || '').toLowerCase())) {
      return [];
    }

    if (!inbounds || inbounds.length === 0) {
      this.logger.warn(
        `[SUB_NODES] No ClientInbound links for sub key=${id} email=${email}`,
      );
      const client = await this.prisma.client.findUnique({
        where: { id: details.id },
        select: { panelId: true, subId: true },
      });
      if (client?.panelId) {
        const links = await this.panelsService.getClientProtocolLinks(
          client.panelId,
          { email, subId: client.subId || subId },
        );
        return links.map((l) => this.uriLineToNode(l, email));
      }
      return [];
    }

    const nodes = await this.resolveProtocolNodes({ email, subId, inbounds });
    if (!nodes.length) {
      this.logger.warn(`[SUB_NODES] No URI nodes for email=${email} (native + panel API)`);
    } else {
      this.logger.log(`[SUB_NODES] email=${email} → ${nodes.length} node(s)`);
    }
    return nodes;
  }

  async proxySubscription(token: string, req: Request, res: Response) {
    try {
      const details = await this.getSubscriptionDetails(token);
      const { email, subId, inbounds } = details;

      // Eylan and similar panels: their own /sub page is HTML, so serve the share links
      // they report (sing-box) as a normal base64 feed.
      const externalLinks = await this.externalShareLinks(token);
      if (externalLinks.length) {
        this.writeSubscriptionHeaders(res, details, {
          token,
          origin: getRequestOrigin(req),
        });
        res.setHeader('Content-Type', 'text/plain');
        return res.send(Buffer.from(externalLinks.join('\n')).toString('base64'));
      }
      if (isExternalPanelType(String(details.panelType || '').toLowerCase())) {
        // OpenVPN / WireGuard-only external service: no share links for a V2Ray app,
        // but keep the usage / expiry headers. Never fall through to 3x-ui lookups.
        this.writeSubscriptionHeaders(res, details, {
          token,
          origin: getRequestOrigin(req),
        });
        res.setHeader('Content-Type', 'text/plain');
        return res.send('');
      }

      if (!inbounds || inbounds.length === 0) {
        // Last chance: panel API from client.panelId
        const client = await this.prisma.client.findUnique({
          where: { id: details.id },
          select: { panelId: true, email: true, subId: true, remark: true, up: true, down: true, total: true, expiryTime: true },
        });
        if (!client?.panelId) {
          return res.status(404).send('Subscription not found');
        }
        const links = await this.panelsService.getClientProtocolLinks(
          client.panelId,
          { email: client.email, subId: client.subId },
        );
        if (!links.length) {
          return res.status(404).send('Subscription not found');
        }
        this.writeSubscriptionHeaders(res, {
          up: Number(client.up),
          down: Number(client.down),
          total: Number(client.total),
          expiryTime: Number(client.expiryTime),
          remark: client.remark,
          email: client.email,
          portalSettings: details.portalSettings,
        }, {
          token,
          origin: getRequestOrigin(req),
        });
        res.setHeader('Content-Type', 'text/plain');
        return res.send(Buffer.from(links.join('\n')).toString('base64'));
      }

      const nativeFromProvider = customerFacingSubscriptionUrl({
        providerMeta: (details as { providerMeta?: unknown }).providerMeta,
        panelSubUrl: (details as { panelSubUrl?: string | null }).panelSubUrl,
      });
      const panelType = String((details as { panelType?: string | null }).panelType || '').toLowerCase();
      const isExternal = isExternalPanelType(panelType);

      if (!isExternal) {
        const resolved = await this.resolveProtocolNodes({ email, subId, inbounds });
        if (resolved.length) {
          this.writeSubscriptionHeaders(res, details, {
            token,
            origin: getRequestOrigin(req),
          });
          res.setHeader('Content-Type', 'text/plain');
          return res.send(
            Buffer.from(resolved.map((n) => n.link).join('\n')).toString('base64'),
          );
        }
      }

      const nativeUrls = isExternal
        ? nativeFromProvider
          ? [nativeFromProvider]
          : []
        : (() => {
            const publicFeeds = collectPublicNativeSubscriptionUrls(
              inbounds,
              subId || email,
            );
            return publicFeeds.length
              ? publicFeeds
              : collectNativeSubscriptionUrls(inbounds, subId || email);
          })();

      const headers: any = {
        'User-Agent': nativeFetchUserAgent(
          String(req.headers['user-agent'] || ''),
          NATIVE_SUB_UA,
        ),
      };
      if (req.headers['accept-language'])
        headers['Accept-Language'] = req.headers['accept-language'];

      let combinedData = '';
      let firstValidResponse: any = null;

      if (nativeUrls.length > 0) {
        const fetchPromises = nativeUrls.map((url) =>
          axios
            .get(url, {
              headers,
              httpsAgent: new https.Agent({ rejectUnauthorized: false }),
              timeout: 10000,
              responseType: 'text',
              transformResponse: [(d) => d],
            })
            .catch((err) => {
              this.logger.error(
                `Failed to proxy native subscription from ${url}`,
                err.message,
              );
              return null;
            }),
        );

        const responses = await Promise.all(fetchPromises);
        for (const response of responses) {
          if (!response || response.data == null) continue;
          if (!firstValidResponse) firstValidResponse = response;

          let content = response.data;
          if (typeof content !== 'string') {
            content = JSON.stringify(content);
          }

          combinedData += this.tryDecodeSubBody(content) + '\n';
        }
      }

      this.writeSubscriptionHeaders(res, details, {
        token,
        origin: getRequestOrigin(req),
      });

      if (firstValidResponse) {
        const headersToForward = [
          'profile-update-interval',
          'content-disposition',
          'announce',
          'update-interval',
        ];
        for (const h of headersToForward) {
          if (h === 'announce' && res.getHeader('announce')) continue;
          if (firstValidResponse.headers[h]) {
            res.setHeader(h, firstValidResponse.headers[h]);
          }
        }
      }

      // Clash YAML / sing-box JSON: passthrough without re-base64 (apps reject wrapped feeds).
      const structured = this.tryDecodeSubBody(combinedData);
      if (
        firstValidResponse &&
        looksLikeStructuredSubFeed(structured) &&
        !combinedData.includes('vless://') &&
        !combinedData.includes('vmess://')
      ) {
        res.setHeader(
          'Content-Type',
          firstValidResponse.headers['content-type'] ||
            structuredFeedContentType(structured),
        );
        return res.send(structured.trim());
      }

      const lines = combinedData
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      let uriLines = lines.filter((l) => /^[a-z0-9+.-]+:\/\//i.test(l));
      const stamped =
        uriLines.length > 0 &&
        this.nodesStampedWithDeliveryHost(
          uriLines.map((l) => this.uriLineToNode(l)),
          inbounds,
        );

      if (uriLines.length === 0) {
        this.logger.warn(
          `[SUB_PROXY] Native feed empty for email=${email}; trying panel API links`,
        );
        const resolved = await this.resolveProtocolNodes({ email, subId, inbounds });
        if (resolved.length) uriLines = resolved.map((n) => n.link);
      } else if (stamped) {
        this.logger.warn(
          `[SUB_PROXY] Native feed includes panel delivery host for email=${email}; keeping public /sub/ URIs`,
        );
      }

      if (uriLines.length === 0 && !lines.length) {
        return res.status(502).send('Bad Gateway - No panels responded');
      }

      // Keep native URI bytes as-is. Extra Hosts lookups / remark rewrites
      // slowed /s/ and broke parsers in some clients.
      const payload = (uriLines.length ? uriLines : lines).join('\n');
      const finalBase64 = Buffer.from(payload).toString('base64');

      res.setHeader('Content-Type', 'text/plain');
      return res.send(finalBase64);
    } catch (error: any) {
      if (error instanceof NotFoundException) {
        return res.status(404).send('Subscription not found');
      }
      this.logger.error(
        `Failed to aggregate and proxy subscription`,
        error.message,
      );
      res.status(502).send('Bad Gateway');
    }
  }

  /**
   * Name shown in VPN apps (profile-title) when the user adds the subscription URL.
   * Default is the branding company name — not the client username.
   */
  private resolveProfileTitle(details: {
    remark?: string | null;
    email?: string | null;
    portalSettings?: Record<string, unknown> | null;
  }): string {
    const ps = details.portalSettings || {};
    const mode = String(ps.subscriptionTitleMode || 'brand').trim().toLowerCase();
    const brand = String(ps.portalName || '').trim();
    const client =
      String(details.remark || details.email || '').trim() || 'subscription';
    const custom = String(ps.subscriptionTitleCustom || '').trim();
    if (mode === 'custom' && custom) return custom;
    if (mode === 'client') return client;
    return brand || client;
  }

  private writeSubscriptionHeaders(
    res: Response,
    details: {
      up: number;
      down: number;
      total: number;
      expiryTime: number;
      remark?: string | null;
      email?: string | null;
      portalSettings?: Record<string, unknown> | null;
    },
    opts?: { token?: string; origin?: string },
  ) {
    res.setHeader('Cache-Control', 'no-store, no-transform');
    const expireMs = Number(details.expiryTime || 0);
    const expireDate = Number.isFinite(expireMs)
      ? Math.floor(expireMs / 1000)
      : 0;
    res.setHeader(
      'Subscription-Userinfo',
      `upload=${details.up}; download=${details.down}; total=${details.total}; expire=${expireDate}`,
    );

    const titleSource = this.resolveProfileTitle(details);
    res.setHeader(
      'profile-title',
      `base64:${Buffer.from(titleSource, 'utf8').toString('base64')}`,
    );

    const origin = String(opts?.origin || '').replace(/\/+$/, '');
    const token = String(opts?.token || '').trim();
    if (origin && token) {
      res.setHeader(
        'profile-web-page-url',
        `${origin}/p/${encodeURIComponent(token)}`,
      );
    }

    const ps = details.portalSettings || {};
    // Admin's own message, shown by apps that read `announce` (Hiddify, v2rayNG, Streisand…).
    // Base64 keeps Persian text intact through HTTP headers.
    const announce = String(ps.subAnnounce ?? '').trim();
    if (announce) {
      res.setHeader('announce', `base64:${Buffer.from(announce.slice(0, 400), 'utf8').toString('base64')}`);
    }
    if (ps.websiteUrl) {
      res.setHeader('support-url', String(ps.websiteUrl));
    } else if (ps.telegramLink) {
      res.setHeader(
        'support-url',
        normalizeTelegramLink(String(ps.telegramLink)),
      );
    }
  }
}
