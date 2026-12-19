import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
  OnModuleInit,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PanelCapabilitiesService } from './panel-capabilities.service';
import { ClientsService } from '../clients/clients.service';
import { AdminQuotaService } from '../traffic/admin-quota.service';
import {
  classifyPanelDisableReason,
  planSyncQuotaAction,
  syncXuiTrafficMirror,
} from '../traffic/usage-mode-xui.util';
import {
  derivePanelConnectionFromUrl,
  panelEndpointFieldsFromUrl,
  resolvePanelApiBaseUrl,
} from '../common/utils/panel-url.util';
import axios, { AxiosError } from 'axios';
import * as https from 'https';
import * as crypto from 'crypto';
import { NativePanelOrchestrator } from './native/native-panel.orchestrator';
import { PanelOperationGate, withOperable } from './native/panel-operation-gate';
import { PanelDriverRegistry } from './native/panel-driver.registry';
import {
  XUI_NATIVE_CAPABILITIES,
  isExternalPanelType,
  parseNativeCapabilities,
} from './native/native-panel-capabilities';
import { flatCapabilitiesFor } from './native/panel-capability.catalog';
import { generatePanelKey } from './native/panel-identity.util';
import { allowedUsersFromXuiClient } from '../clients/limit-mapper.util';
import {
  extractHwidRegistrations,
  extractOnlineEmails,
  extractOnlineIpCounts,
  extractOnlineIpDetails,
  type HwidDevice,
  type OnlineSession,
} from './xui-online-response.util';
import { buildConnectionExtrasEnvelope, connectionExtrasContentEqual } from '../clients/output/connection-extras';
import {
  chunkArray,
  inboundFingerprint,
  inboundSyncFieldsChanged,
  clientUpdateEmail,
  isSyncOrphan,
  parseInboundJson,
  syncedClientNote,
} from './panel-sync.util';
import {
  counterGrowth,
  hostCounterDelta,
  parseHostCounters,
  pickTrafficSample,
  type HostCounters,
} from './host-traffic.util';

// ─── Provisioning Error Classification ───────────────────────────────────────
export type ProvisioningErrorCode =
  | 'DUPLICATE_EMAIL'
  | 'DUPLICATE_UUID'
  | 'TIMEOUT'
  | 'AUTH_FAILURE'
  | 'INBOUND_NOT_FOUND'
  | 'CLIENT_NOT_FOUND'
  | 'PANEL_ERROR'
  | 'NETWORK_ERROR'
  | 'VERIFICATION_FAILED'
  | 'UNKNOWN';

export interface PanelApiError {
  code: ProvisioningErrorCode;
  message: string; // Human-readable, safe to return to frontend
  httpStatus?: number;
  panelMessage?: string; // Raw panel error message
  endpoint: string;
  durationMs: number;
}

export interface PanelApiResult {
  success: boolean;
  data?: any;
  error?: PanelApiError;
}

export interface ProvisioningLogEvent {
  operation:
    | 'CREATE_CLIENT'
    | 'UPDATE_CLIENT'
    | 'DELETE_CLIENT'
    | 'RESET_TRAFFIC'
    | 'VERIFY_CLIENT'
    | 'SYNC_CLIENT';
  adminId?: string;
  panelId: string;
  panelName?: string;
  inboundDbId?: string;
  panelInboundId?: number;
  email: string;
  uuid?: string;
  endpoint: string;
  requestSizeBytes?: number;
  httpStatus?: number;
  durationMs: number;
  success: boolean;
  errorCode?: ProvisioningErrorCode;
  errorMessage?: string;
  verificationResult?: boolean;
}

// ─── HTTP Retry Configuration ─────────────────────────────────────────────────
const PANEL_CONNECT_TIMEOUT_MS = 10_000;
const PANEL_REQUEST_TIMEOUT_MS = 30_000;
const PANEL_RETRY_COUNT = 3;
const PANEL_RETRY_DELAYS_MS = [500, 1500, 4500] as const; // exponential backoff
/** Full structural sync cadence (inbounds prune, orphans, extras). */
const FULL_SYNC_INTERVAL_MS = 5 * 60 * 1000;
/** Skip repeated failed panel enable/disable for this long. */
const PANEL_UPDATE_FAIL_COOLDOWN_MS = 5 * 60 * 1000;
const SYNC_DB_BATCH_SIZE = 50;
/** Panel writes during one sync. The rest wait for the next cycle. */
const SYNC_QUOTA_RESTORE_LIMIT = 200;
/** One log/audit entry per client per hour when the panel keeps disabling it. */
const PANEL_SIDE_DISABLE_NOTE_INTERVAL_MS = 60 * 60 * 1000;
// v2.5.1 pushed totalGB=0 for clients created with a volume. For a limited
// time after upgrading, a 3x-ui cap of 0 with a DB volume is treated as that
// bug and restored; afterwards 3x-ui's value always wins.
const ZERO_CAP_HEAL_KEY_PREFIX = 'traffic.zeroCapHeal.v253:';
const ZERO_CAP_HEAL_WINDOW_MS = 24 * 60 * 60 * 1000;
const VOLUME_PUSH_LIMIT = 500;
// A restored cap that 3x-ui resets again (e.g. a node whose snapshot still
// carries 0 and overwrites the master) is retried at this pace, not every poll.
const CAP_RESTORE_FREE_TRIES = 2;
const CAP_RESTORE_RETRY_MS = 30 * 60_000;
// 3x-ui can flip restored caps back a poll later, so one clean read is not
// proof the heal is done.
const ZERO_CAP_HEAL_CLEAN_SYNCS = 5;

export interface PanelVolumeConflict {
  clientId: string;
  email: string;
  /** Bytes as strings (BigInt-safe JSON). 0 = unlimited. */
  panelTotal: string;
  hmpanelTotal: string;
  used: string;
  enable: boolean;
  /** 3x-ui deadline; resent so an update cannot restart a delayed start. */
  expiryTime: string;
}

/** An empty client list is a failed read, not a panel without conflicts. */
function missingPanelSnapshot(clients: unknown[]): boolean {
  return clients.length === 0;
}

/**
 * One pooled agent for every panel call that skips certificate checks.
 * A new Agent per request meant a fresh TCP + TLS handshake every time;
 * the 5s idle timeout matches Node's default so stale-socket risk is unchanged.
 */
const PANEL_HTTPS_AGENT = new https.Agent({
  rejectUnauthorized: false,
  keepAlive: true,
  timeout: 5_000,
  maxFreeSockets: 8,
});

/**
 * up/down from a 3x-ui traffic-like object. Null when the object carries no
 * counters at all, so callers never mistake a config record for zero usage.
 */
export function readTrafficCounters(
  source: unknown,
): { up: bigint; down: bigint } | null {
  if (!source || typeof source !== 'object') return null;
  const rec = source as Record<string, unknown>;
  if (rec.up == null && rec.down == null) return null;
  const up = Number(rec.up ?? 0);
  const down = Number(rec.down ?? 0);
  if (!Number.isFinite(up) || !Number.isFinite(down)) return null;
  return {
    up: BigInt(Math.max(0, Math.floor(up))),
    down: BigInt(Math.max(0, Math.floor(down))),
  };
}

function positiveByteCount(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * 3x-ui 3.8 puts the enforced quota and enable flag on `traffic`.
 * The settings fields can stay larger or still say enabled after the
 * traffic row has already been turned off, and the other way around.
 * Prefer the live counter when it is present.
 */
function liveClientQuota(source: any): {
  up: number;
  down: number;
  total: number;
  enable: boolean;
  expiryTime: number;
} {
  const traffic = source?.traffic;
  const up = positiveByteCount(traffic?.up) || positiveByteCount(source?.up);
  const down =
    positiveByteCount(traffic?.down) || positiveByteCount(source?.down);
  const total = Math.max(
    positiveByteCount(traffic?.total),
    positiveByteCount(source?.totalGB),
    positiveByteCount(source?.total),
  );
  const enable =
    typeof traffic?.enable === 'boolean'
      ? traffic.enable
      : source?.enable !== false;
  // The traffic row is what 3x-ui enforces, and it gets the absolute deadline
  // of a "start after first use" expiry first.
  const expiryTime =
    typeof traffic?.expiryTime === 'number'
      ? traffic.expiryTime
      : Number(source?.expiryTime || 0) || 0;
  return { up, down, total, enable, expiryTime };
}

export type PanelSyncMode = 'full' | 'traffic';

const HWID_PANEL_SELECT = {
  id: true,
  apiToken: true,
  apiBaseUrl: true,
  url: true,
  panelType: true,
  capabilities: true,
} as const;

type HwidPanel = {
  id: string;
  apiToken: string | null;
  apiBaseUrl: string | null;
  url: string;
  panelType: string;
  capabilities: unknown;
};

function panelSupportsHwid(panel: HwidPanel): boolean {
  if (isExternalPanelType(panel.panelType)) return false;
  const caps = (panel.capabilities || {}) as Record<string, unknown>;
  return caps.hwidsApi === true;
}

@Injectable()
export class PanelsService implements OnModuleInit {
  private readonly logger = new Logger(PanelsService.name);
  private panelOnlineCache: Record<
    string,
    { emails: string[]; timestamp: number }
  > = {};
  private onlineIpsCache: { data: Record<string, number>; timestamp: number } =
    { data: {}, timestamp: 0 };
  /** Registered HWID devices per `${panelId}|${email}`; 3x-ui has no bulk list. */
  private hwidDevicesCache = new Map<
    string,
    { devices: HwidDevice[]; at: number }
  >();

  private onlineSessionsCache: {
    data: Record<string, OnlineSession[]>;
    timestamp: number;
  } = { data: {}, timestamp: 0 };

  /** Global cron/boot lock — never overlap full fleet sync cycles. */
  private globalSyncRunning = false;
  /** Per-panel in-flight sync promises (manual + scheduled share this). */
  private readonly panelSyncInFlight = new Map<string, Promise<any>>();
  /** Last NIC counters per panel; every panel usually shares one Server row. */
  private readonly lastHostCounters = new Map<string, HostCounters>();
  /** Last successful full structural sync per panel. */
  private readonly lastFullSyncAt = new Map<string, number>();
  /** Cooldown after failed updateClientOnPanel (panelId:email → untilMs). */
  private readonly panelUpdateFailUntil = new Map<string, number>();
  /** Inbound row id → API fingerprint the row was last verified against. */
  private readonly inboundFingerprints = new Map<string, string>();
  /** panelId:email → last time a panel-side USAGE disable was recorded. */
  private readonly panelSideDisableNotedAt = new Map<string, number>();
  /** Last sync's clients whose 3x-ui volume is below HMPanel's, per panel. */
  private readonly volumeConflicts = new Map<
    string,
    { at: number; items: PanelVolumeConflict[] }
  >();
  /** Panels whose one-time zero-cap heal is finished (cached setting). */
  private readonly zeroCapHealDone = new Set<string>();
  /** `${panelId}:${email}` -> restore pushes that did not stick. */
  private readonly capRestoreTries = new Map<string, { count: number; lastAt: number }>();
  private readonly capRevertWarnedAt = new Map<string, number>();
  private readonly zeroCapCleanSyncs = new Map<string, number>();
  /** Per panel: 3x-ui nodes that look unable to apply master pushes. */
  private readonly nodeIssues = new Map<string, string[]>();

  constructor(
    private prisma: PrismaService,
    private panelCapabilitiesService: PanelCapabilitiesService,
    @Inject(forwardRef(() => ClientsService))
    private clientsService: ClientsService,
    private adminQuota: AdminQuotaService,
    private nativeOrchestrator: NativePanelOrchestrator,
    private panelGate: PanelOperationGate,
    private panelDrivers: PanelDriverRegistry,
  ) {}

  // ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

  /** Retry an axios call with exponential backoff. */
  private async retryRequest<T>(
    fn: () => Promise<T>,
    label: string,
  ): Promise<T> {
    let lastErr: any;
    for (let attempt = 0; attempt <= PANEL_RETRY_COUNT; attempt++) {
      try {
        return await fn();
      } catch (err: any) {
        lastErr = err;
        const isTimeout =
          err.code === 'ECONNABORTED' ||
          err.code === 'ETIMEDOUT' ||
          err.message?.includes('timeout');
        const isNetErr =
          err.code === 'ECONNREFUSED' ||
          err.code === 'ENOTFOUND' ||
          err.code === 'ECONNRESET';
        // Only retry on transient network/timeout errors, not on 4xx responses
        if (!isTimeout && !isNetErr) throw err;
        if (attempt < PANEL_RETRY_COUNT) {
          const delay = PANEL_RETRY_DELAYS_MS[attempt] ?? 4500;
          this.logger.warn(
            `${label}: attempt ${attempt + 1} failed (${err.code || err.message}), retrying in ${delay}ms`,
          );
          await new Promise((r) => setTimeout(r, delay));
        }
      }
    }
    throw lastErr;
  }

  /** Classify an axios error into a structured ProvisioningErrorCode. */
  private classifyError(
    err: any,
    endpoint: string,
    startTime: number,
  ): PanelApiError {
    const durationMs = Date.now() - startTime;
    const axiosErr = err as AxiosError;

    if (axiosErr.response) {
      const httpStatus = axiosErr.response.status;
      const body: any = axiosErr.response.data || {};
      const panelMsg: string = body?.msg || body?.message || '';
      const lower = panelMsg.toLowerCase();

      if (httpStatus === 401 || httpStatus === 403) {
        return {
          code: 'AUTH_FAILURE',
          message: 'Panel API authentication failed. Check API token.',
          httpStatus,
          panelMessage: panelMsg,
          endpoint,
          durationMs,
        };
      }
      if (
        lower.includes('email') &&
        (lower.includes('exist') ||
          lower.includes('duplicate') ||
          lower.includes('already'))
      ) {
        return {
          code: 'DUPLICATE_EMAIL',
          message: `Email already exists on the panel: ${panelMsg}`,
          httpStatus,
          panelMessage: panelMsg,
          endpoint,
          durationMs,
        };
      }
      if (
        lower.includes('uuid') &&
        (lower.includes('exist') || lower.includes('duplicate'))
      ) {
        return {
          code: 'DUPLICATE_UUID',
          message: `UUID collision on panel: ${panelMsg}`,
          httpStatus,
          panelMessage: panelMsg,
          endpoint,
          durationMs,
        };
      }
      if (
        lower.includes('inbound') &&
        (lower.includes('not found') || lower.includes('404'))
      ) {
        return {
          code: 'INBOUND_NOT_FOUND',
          message: `Inbound not found on panel: ${panelMsg}`,
          httpStatus,
          panelMessage: panelMsg,
          endpoint,
          durationMs,
        };
      }
      if (lower.includes('client') && lower.includes('not found')) {
        return {
          code: 'CLIENT_NOT_FOUND',
          message: `Client not found on panel: ${panelMsg}`,
          httpStatus,
          panelMessage: panelMsg,
          endpoint,
          durationMs,
        };
      }
      return {
        code: 'PANEL_ERROR',
        message: `Panel error (HTTP ${httpStatus}): ${panelMsg || 'No message'}`,
        httpStatus,
        panelMessage: panelMsg,
        endpoint,
        durationMs,
      };
    }

    if (
      err.code === 'ECONNABORTED' ||
      err.code === 'ETIMEDOUT' ||
      err.message?.includes('timeout')
    ) {
      return {
        code: 'TIMEOUT',
        message: `Panel did not respond within ${PANEL_REQUEST_TIMEOUT_MS / 1000}s. Operation cancelled.`,
        endpoint,
        durationMs,
      };
    }
    if (err.code === 'ECONNREFUSED' || err.code === 'ENOTFOUND') {
      return {
        code: 'NETWORK_ERROR',
        message: `Cannot reach panel: ${err.message}`,
        endpoint,
        durationMs,
      };
    }
    if (err instanceof BadRequestException) {
      const resp = err.getResponse() as any;
      const msg =
        typeof resp === 'string' ? resp : resp?.message || err.message;
      // Re-classify duplicate email thrown from our own addClient logic
      if (msg?.toLowerCase().includes('already exists')) {
        return { code: 'DUPLICATE_EMAIL', message: msg, endpoint, durationMs };
      }
      return { code: 'PANEL_ERROR', message: msg, endpoint, durationMs };
    }
    return {
      code: 'UNKNOWN',
      message: err.message || 'Unknown error',
      endpoint,
      durationMs,
    };
  }

  /** Emit a structured provisioning log event to Logger and AuditLog. */
  private async logProvisioningEvent(
    event: ProvisioningLogEvent,
  ): Promise<void> {
    const level = event.success ? 'log' : 'warn';
    this.logger[level](
      `[PROVISION:${event.operation}] panel=${event.panelId} email=${event.email} ` +
        `endpoint=${event.endpoint} status=${event.httpStatus ?? 'N/A'} ` +
        `duration=${event.durationMs}ms success=${event.success}` +
        (event.errorCode
          ? ` error=${event.errorCode}: ${event.errorMessage}`
          : '') +
        (event.verificationResult !== undefined
          ? ` verified=${event.verificationResult}`
          : ''),
    );
    try {
      await this.prisma.auditLog.create({
        data: {
          adminId: event.adminId || null,
          action: event.operation,
          entity: 'Client',
          entityId: event.inboundDbId || null,
          details: {
            panelId: event.panelId,
            panelName: event.panelName,
            panelInboundId: event.panelInboundId,
            email: event.email,
            uuid: event.uuid,
            endpoint: event.endpoint,
            requestSizeBytes: event.requestSizeBytes,
            httpStatus: event.httpStatus,
            durationMs: event.durationMs,
            success: event.success,
            errorCode: event.errorCode,
            errorMessage: event.errorMessage,
            verificationResult: event.verificationResult,
          },
        },
      });
    } catch {
      // Logging must never crash the provisioning flow
    }
  }

  /** Resolve the numeric panel inbound IDs needed for native client API calls.  */
  async resolveNumericInboundIds(
    inboundDbIds: string[],
  ): Promise<
    { id: string; panelId: string; panelInboundId: number; port: number }[]
  > {
    const uniqueIds = [...new Set(inboundDbIds.filter(Boolean))];
    const inbounds = await this.prisma.inbound.findMany({
      where: { id: { in: uniqueIds } },
      select: { id: true, panelId: true, panelInboundId: true, port: true },
    });
    if (inbounds.length !== uniqueIds.length) {
      const found = new Set(inbounds.map((i) => i.id));
      const missingIds = uniqueIds.filter((id) => !found.has(id));
      throw new BadRequestException(
        `Some selected inbounds no longer exist (${missingIds.length}). ` +
          `Sync the panel and re-select inbounds before updating the client.`,
      );
    }
    const missing = inbounds.filter((i) => i.panelInboundId === null);
    if (missing.length > 0) {
      throw new BadRequestException(
        `Panel sync required before creating clients. The following inbounds have not been synced yet: ` +
          `${missing.map((i) => i.id).join(', ')}. Please trigger a panel sync and retry.`,
      );
    }
    return inbounds as {
      id: string;
      panelId: string;
      panelInboundId: number;
      port: number;
    }[];
  }

  /**
   * Normalize 3x-ui GET /clients/get/{email} body.
   * Older panels: { client, inboundIds }. Newer may return a flat client object.
   */
  private parseClientGetObj(obj: any): {
    client: Record<string, any> | null;
    inboundIds: number[];
  } {
    if (!obj || typeof obj !== 'object') {
      return { client: null, inboundIds: [] };
    }
    const nested = obj.client;
    const client =
      nested && typeof nested === 'object'
        ? nested
        : obj.email || obj.uuid || obj.id != null
          ? obj
          : null;
    const rawIds = Array.isArray(obj.inboundIds)
      ? obj.inboundIds
      : Array.isArray(nested?.inboundIds)
        ? nested.inboundIds
        : [];
    const inboundIds = rawIds
      .map((id: any) => Number(id))
      .filter((id: number) => Number.isFinite(id) && id > 0);
    return { client, inboundIds };
  }

  async onModuleInit() {
    this.logger.log('Starting auto-sync for all panels on boot...');
    // Fire-and-forget through the same non-overlapping global cycle.
    void this.runGlobalSyncCycle({ forceFull: true });
  }

  /**
   * Cron + boot entry point. Skips if a previous cycle is still running.
   * Traffic sync by default; full structural sync when due (or forceFull).
   */
  async runGlobalSyncCycle(opts?: {
    forceFull?: boolean;
  }): Promise<{ skipped: boolean }> {
    if (this.globalSyncRunning) {
      return { skipped: true };
    }
    this.globalSyncRunning = true;
    this.logger.debug('Starting global panel sync...');
    try {
      const panels = await this.prisma.panel.findMany({
        select: { id: true, name: true, panelType: true },
      });
      const now = Date.now();
      for (const panel of panels) {
        if (isExternalPanelType(panel.panelType)) continue;
        const lastFull = this.lastFullSyncAt.get(panel.id) || 0;
        const mode: PanelSyncMode =
          opts?.forceFull || now - lastFull >= FULL_SYNC_INTERVAL_MS
            ? 'full'
            : 'traffic';
        try {
          await this.sync(panel.id, { mode });
          this.logger.debug(
            `Synced panel ${panel.name} (${mode}) successfully.`,
          );
        } catch (error: any) {
          this.logger.error(
            `Failed to sync panel ${panel.name}: ${error.message}`,
          );
          await this.prisma.syncState.upsert({
            where: { panelId: panel.id },
            update: {
              status: 'offline',
              errorLogs: error.message,
              updatedAt: new Date(),
            },
            create: {
              panelId: panel.id,
              lastSync: new Date(0),
              status: 'offline',
              errorLogs: error.message,
            },
          });
          await this.prisma.panel.update({
            where: { id: panel.id },
            data: { status: 'offline', lastOnline: null },
          });
        }
      }
      await this.processSuspensions();
      this.logger.debug('Global panel sync completed.');
      return { skipped: false };
    } catch (error: any) {
      this.logger.error(`Global sync failed: ${error.message}`);
      return { skipped: false };
    } finally {
      this.globalSyncRunning = false;
    }
  }

  private resolveSyncMode(_panelId: string, requested?: PanelSyncMode): PanelSyncMode {
    // Explicit scheduled modes win; any other caller (UI button, store, migration)
    // always runs a full structural sync.
    if (requested === 'full' || requested === 'traffic') return requested;
    return 'full';
  }

  // discoverCapabilities removed in favor of PanelCapabilitiesService
  async testConnection(data: {
    url: string;
    apiToken?: string;
    panelId?: string;
  }) {
    if (data.panelId) {
      const saved = await this.prisma.panel.findUnique({
        where: { id: data.panelId },
      });
      if (saved && isExternalPanelType(saved.panelType)) {
        await this.panelGate.assertCanOperate(saved);
        const driver = this.panelDrivers.get(saved.panelType);
        if (!driver?.testPanel) {
          throw new BadRequestException(
            'Premium unavailable — this panel is frozen.',
          );
        }
        return driver.testPanel(saved.id);
      }
      if (saved && saved.apiToken && !data.apiToken) data.apiToken = saved.apiToken;
    }

    if (!data.url || !/^https?:\/\//.test(data.url)) {
      throw new BadRequestException('A valid http(s) URL is required');
    }
    const { normalizedUrl, webBasePath, apiBaseUrl } =
      derivePanelConnectionFromUrl(data.url);
    const urlObj = new URL(normalizedUrl);

    const parsedHost = urlObj.hostname;
    const parsedPort =
      urlObj.port || (urlObj.protocol === 'https:' ? '443' : '80');

    const startTime = Date.now();

    const checklist = {
      sslValid: true,
      apiReachable: false,
      authPassed: false,
      panelDetected: false,
      versionSupported: false,
    };

    const debugLog = {
      requestedUrl: normalizedUrl,
      method: 'GET',
      responseStatus: 0,
      endpoint: `${apiBaseUrl}/panel/api/server/status`,
    };

    let errorType: string | undefined;
    let exactError: string | undefined;
    let obj: any = {};
    let rawResponse: any = null;
    let pingMs = 0;

    try {
      const response = await axios.get(debugLog.endpoint, {
        headers: {
          Authorization: data.apiToken ? `Bearer ${data.apiToken}` : undefined,
        },
        timeout: 5000,
      });

      pingMs = Date.now() - startTime;
      checklist.apiReachable = true;
      debugLog.responseStatus = response.status;
      rawResponse = response.data;

      if (response.status === 200 && response.data && response.data.success) {
        checklist.authPassed = true;
        obj = response.data.obj || {};

        const panelVersion = obj.panelVersion || 'unknown';
        const xray = obj.xray || {};
        const xrayVersion = xray.version || 'unknown';

        if (obj && obj.panelVersion) {
          checklist.panelDetected = true;
        }

        if (panelVersion !== 'unknown') {
          checklist.versionSupported = true;
        }

        let inboundCount = 0;
        let clientCount = 0;
        try {
          const inboundsRes = await axios.get(
            `${apiBaseUrl}/panel/api/inbounds/list`,
            {
              headers: {
                Authorization: data.apiToken
                  ? `Bearer ${data.apiToken}`
                  : undefined,
              },
              timeout: 5000,
            },
          );
          if (inboundsRes.data && inboundsRes.data.success) {
            const apiInbounds = inboundsRes.data.obj || [];
            inboundCount = apiInbounds.length;
            for (const apiInbound of apiInbounds) {
              const settings =
                typeof apiInbound.settings === 'string'
                  ? JSON.parse(apiInbound.settings)
                  : apiInbound.settings;
              const clientsList = settings?.clients || [];
              clientCount += clientsList.length;
            }
          }
        } catch (inboundsErr: any) {
          // Soft failure on inbounds
        }

        const resolved =
          this.panelCapabilitiesService.resolveCapabilities(panelVersion);

        return {
          ok: true,
          checklist,
          version: panelVersion,
          xrayVersion: xrayVersion,
          capabilities: resolved.capabilities,
          apiVersion: panelVersion,
          pingMs,
          status: 'online',
          inboundCount,
          clientCount,
          parsedHost,
          parsedPort,
          webBasePath,
          apiBaseUrl,
          debugLog,
          rawResponse,
          message: 'Connection successful',
        };
      } else {
        // Response format is correct but success is false
        debugLog.responseStatus = response.status;
        rawResponse = response.data;
        if (obj && obj.panelVersion) {
          checklist.panelDetected = true;
        }
        const msgLower = response.data?.msg?.toLowerCase() || '';
        if (
          msgLower.includes('token') ||
          msgLower.includes('auth') ||
          msgLower.includes('login')
        ) {
          checklist.authPassed = false;
          errorType = 'Invalid Token';
        } else {
          errorType = 'API Version Unsupported';
        }
        exactError = response.data?.msg || 'Failed to authenticate with panel';
      }
    } catch (err: any) {
      pingMs = Date.now() - startTime;
      const axiosErr = err as AxiosError;

      if (axiosErr.response) {
        debugLog.responseStatus = axiosErr.response.status;
        checklist.apiReachable = true;
        checklist.panelDetected = true; // Got a HTTP response at least

        if (
          axiosErr.response.status === 401 ||
          axiosErr.response.status === 403
        ) {
          checklist.authPassed = false;
          errorType = 'Unauthorized';
          exactError = 'Invalid API Token or Credentials';
        } else if (axiosErr.response.status === 404) {
          // 3x-ui answers 404 for any route it does not serve (a wrong token
          // gets 401 since 3.11), so this is almost always a URL problem: the
          // panel's random web base path is missing, or the port is wrong.
          checklist.panelDetected = false;
          errorType = 'Panel API Not Found';
          exactError = webBasePath
            ? `3x-ui API not found at ${debugLog.endpoint} (HTTP 404). Check the web base path "${webBasePath}" and the port — use the panel's login URL exactly as it opens in the browser, not the subscription URL. If this is not a 3x-ui panel, set the type to Eylan or Pasarguard.`
            : `3x-ui API not found at ${debugLog.endpoint} (HTTP 404). The URL has no web base path — 3x-ui panels usually have a random one (e.g. https://${parsedHost}:${parsedPort}/AbCd1234XyZ/). Paste the panel's login URL exactly as it opens in the browser, and use the panel port, not the subscription port.`;
        } else {
          errorType = 'API Version Unsupported';
          exactError = `HTTP ${axiosErr.response.status}`;
        }
      } else if (axiosErr.request) {
        // Network error
        checklist.apiReachable = false;
        if (
          axiosErr.code === 'ECONNABORTED' ||
          err.message.includes('timeout')
        ) {
          errorType = 'Timeout';
          exactError = 'Connection timed out. Check firewall and routing.';
        } else if (
          axiosErr.code === 'CERT_HAS_EXPIRED' ||
          err.message.toLowerCase().includes('ssl') ||
          err.message.toLowerCase().includes('cert')
        ) {
          checklist.sslValid = false;
          errorType = 'SSL Error';
          exactError = 'Invalid or expired SSL Certificate.';
        } else if (axiosErr.code === 'ECONNREFUSED') {
          errorType = 'Panel Unreachable';
          exactError = 'Connection refused. Check URL and Port.';
        } else {
          errorType = 'Panel Unreachable';
          exactError = err.message;
        }
      } else {
        errorType = 'Unknown Error';
        exactError = err.message;
      }
    }

    // If we reached here, something failed
    return {
      ok: false,
      checklist,
      errorType,
      message: exactError,
      pingMs,
      parsedHost,
      parsedPort,
      webBasePath,
      apiBaseUrl,
      debugLog,
      rawResponse,
    };
  }

  async register(data: {
    serverId?: string;
    name: string;
    url: string;
    subUrl?: string;
    apiToken?: string;
    username?: string;
    password?: string;
  }) {
    const authMode = data.apiToken ? 'token' : 'credentials';
    if (authMode === 'credentials' && (!data.username || !data.password)) {
      throw new BadRequestException(
        'Username and password required for credential auth',
      );
    }

    let serverId = data.serverId;
    if (!serverId) {
      let server = await this.prisma.server.findFirst({ select: { id: true } });
      if (!server) {
        server = await this.prisma.server.create({
          data: {
            name: 'Local Server',
            ipAddress: '127.0.0.1',
          },
          select: { id: true },
        });
      }
      serverId = server.id;
    }

    const { normalizedUrl, webBasePath, apiBaseUrl } =
      panelEndpointFieldsFromUrl(data.url);

    let formattedSubUrl = null;
    if (data.subUrl && data.subUrl.trim() !== '') {
      formattedSubUrl = data.subUrl.trim();
      if (!formattedSubUrl.startsWith('https://')) {
        throw new BadRequestException(
          'Subscription URL must start with https://',
        );
      }
      if (!formattedSubUrl.endsWith('/')) {
        formattedSubUrl += '/';
      }
    } else {
      throw new BadRequestException('Subscription URL is required');
    }

    const testResult = await this.testConnection({
      url: normalizedUrl,
      apiToken: data.apiToken,
    });

    const panel = await this.prisma.panel.create({
      data: {
        serverId,
        name: data.name,
        url: normalizedUrl,
        subUrl: formattedSubUrl,
        version: 'unknown',
        apiToken: data.apiToken,
        username: data.username,
        password: data.password,
        authMode,
        status: 'online',
        panelType: '3x-ui',
        panelKey: generatePanelKey(),
        connectionHealth: 'CONNECTED',
        nativeCapabilities: XUI_NATIVE_CAPABILITIES as unknown as Prisma.InputJsonValue,
        webBasePath,
        apiBaseUrl,
        capabilities: (testResult.capabilities || {}) as Prisma.InputJsonValue,
        apiVersion:
          ('apiVersion' in testResult && (testResult as { apiVersion?: string }).apiVersion) ||
          testResult.version ||
          'unknown',
        lastCapabilityScan: new Date(),
      },
    });

    try {
      const syncReport = await this.sync(panel.id);

      await this.prisma.auditLog.create({
        data: {
          action: 'PANEL_REGISTERED',
          entity: 'Panel',
          entityId: panel.id,
          details: { url: panel.url },
        },
      });

      return {
        panelId: panel.id,
        name: panel.name,
        syncReport,
      };
    } catch (err: any) {
      return {
        panelId: panel.id,
        name: panel.name,
        syncReport: {
          success: false,
          error: err.message,
        },
      };
    }
  }

  async findAll() {
    const panels = await this.prisma.panel.findMany({
      select: {
        id: true,
        name: true,
        url: true,
        subUrl: true,
        version: true,
        apiVersion: true,
        capabilities: true,
        authMode: true,
        status: true,
        createdAt: true,
        inboundCount: true,
        clientCount: true,
        lastSync: true,
        lastOnline: true,
        panelType: true,
        panelKey: true,
        connectionHealth: true,
        lastSyncError: true,
        lastHealthCheckAt: true,
        nativeCapabilities: true,
        description: true,
        server: { select: { id: true, name: true, ipAddress: true } },
        syncState: {
          select: {
            lastSync: true,
            wsConnected: true,
            latencyMs: true,
            status: true,
          },
        },
        _count: { select: { inbounds: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    const decorated = [];
    for (const panel of panels) {
      const decision = await this.panelGate.decide(panel);
      decorated.push({
        ...withOperable(panel, decision),
        nativeCapabilities: parseNativeCapabilities(
          panel.nativeCapabilities,
          panel.panelType,
        ),
      });
    }
    return decorated;
  }

  async findOne(id: string) {
    const panel = await this.prisma.panel.findUnique({
      where: { id },
      include: {
        server: { select: { id: true, name: true, ipAddress: true } },
        inbounds: {
          select: {
            id: true,
            tag: true,
            port: true,
            protocol: true,
            _count: { select: { clientInbounds: true } },
          },
        },
        syncState: true,
      },
    });
    if (!panel) throw new NotFoundException('Panel not found');
    return panel;
  }

  capabilityCatalog() {
    return {
      '3x-ui': flatCapabilitiesFor('3x-ui'),
      eylan: flatCapabilitiesFor('eylan'),
      pasarguard: flatCapabilitiesFor('pasarguard'),
    };
  }

  async capabilitiesForPanel(id: string) {
    const panel = await this.prisma.panel.findUnique({
      where: { id },
      select: { id: true, panelType: true, name: true },
    });
    if (!panel) throw new NotFoundException('Panel not found');
    return {
      panelId: panel.id,
      panelType: panel.panelType || '3x-ui',
      name: panel.name,
      capabilities: flatCapabilitiesFor(panel.panelType),
    };
  }

  async getInbounds(id: string) {
    await this.findOne(id); // Ensures panel exists
    const dbInbounds = await this.prisma.inbound.findMany({
      where: { panelId: id },
      select: {
        id: true,
        tag: true,
        remark: true,
        port: true,
        protocol: true,
        panelInboundId: true,
        nodeId: true,
        nodeName: true,
        originNodeGuid: true,
        panel: { select: { id: true, name: true } },
      },
      orderBy: [{ nodeId: 'asc' }, { tag: 'asc' }],
    });
    return dbInbounds;
  }

  async update(
    id: string,
    data: {
      name?: string;
      url?: string;
      subUrl?: string;
      apiToken?: string;
      status?: string;
      description?: string | null;
      maxClients?: number | string | null;
    },
  ) {
    const existing = await this.findOne(id);
    if (isExternalPanelType(existing.panelType)) {
      await this.panelGate.assertCanOperate(existing);
      data = { name: data.name, description: data.description, maxClients: data.maxClients };
    }
    let formattedSubUrl: string | undefined | null = undefined;
    if (data.subUrl !== undefined) {
      if (data.subUrl && data.subUrl.trim() !== '') {
        formattedSubUrl = data.subUrl.trim();
        if (!formattedSubUrl.startsWith('https://')) {
          throw new BadRequestException(
            'Subscription URL must start with https://',
          );
        }
        if (!formattedSubUrl.endsWith('/')) {
          formattedSubUrl += '/';
        }
      } else {
        throw new BadRequestException('Subscription URL is required');
      }
    }

    const updateData: {
      name?: string;
      url?: string;
      webBasePath?: string;
      apiBaseUrl?: string;
      subUrl?: string;
      apiToken?: string;
      status?: string;
      description?: string | null;
      maxClients?: number;
    } = {
      name: data.name,
      subUrl: formattedSubUrl,
      apiToken: data.apiToken,
      status: data.status,
    };
    if (data.description !== undefined) {
      updateData.description = data.description;
    }
    if (data.maxClients !== undefined && data.maxClients !== null && data.maxClients !== '') {
      updateData.maxClients = Math.max(0, Math.floor(Number(data.maxClients) || 0));
    }

    if (data.url) {
      const endpoint = panelEndpointFieldsFromUrl(data.url);
      updateData.url = endpoint.normalizedUrl;
      updateData.webBasePath = endpoint.webBasePath;
      updateData.apiBaseUrl = endpoint.apiBaseUrl;
    }

    return this.prisma.panel.update({
      where: { id },
      data: updateData,
      select: {
        id: true,
        name: true,
        url: true,
        subUrl: true,
        version: true,
        authMode: true,
        status: true,
      },
    });
  }

  async remove(id: string) {
    await this.findOne(id);
    const inbounds = await this.prisma.inbound.findMany({
      where: { panelId: id },
      select: { id: true },
    });
    const inboundIds = inbounds.map((i) => i.id);

    const clients = await this.prisma.client.findMany({
      where: {
        inbounds: {
          some: {
            inboundId: { in: inboundIds },
          },
        },
      },
      include: {
        inbounds: true,
      },
    });

    const clientIdsToDelete = [];
    const clientInboundIdsToDelete = [];

    for (const c of clients) {
      const thisPanelInbounds = c.inbounds.filter((ci) =>
        inboundIds.includes(ci.inboundId),
      );
      const otherPanelInbounds = c.inbounds.filter(
        (ci) => !inboundIds.includes(ci.inboundId),
      );

      if (otherPanelInbounds.length === 0) {
        clientIdsToDelete.push(c.id);
      } else {
        for (const ci of thisPanelInbounds) {
          clientInboundIdsToDelete.push({
            clientId: c.id,
            inboundId: ci.inboundId,
          });
        }
      }
    }

    if (clientInboundIdsToDelete.length > 0) {
      for (const item of clientInboundIdsToDelete) {
        await this.prisma.clientInbound
          .delete({
            where: {
              clientId_inboundId: {
                clientId: item.clientId,
                inboundId: item.inboundId,
              },
            },
          })
          .catch(() => {});
      }
    }

    if (clientIdsToDelete.length > 0) {
      await this.prisma.trafficTransaction.deleteMany({
        where: { clientId: { in: clientIdsToDelete } },
      });
      await this.prisma.client.deleteMany({
        where: { id: { in: clientIdsToDelete } },
      });
    }

    await this.prisma.panel.delete({ where: { id } });
    return { deleted: true };
  }

  async scanCapabilities(id: string) {
    const panel = await this.findOne(id);
    return this.panelCapabilitiesService.scanAndPersist(
      id,
      panel.version || '3.2.5',
    );
  }

  async sync(id: string, options?: { mode?: PanelSyncMode }) {
    const existing = this.panelSyncInFlight.get(id);
    if (existing) {
      this.logger.debug(
        `[SYNC] Panel ${id} sync already in flight — joining existing run`,
      );
      return existing;
    }
    const mode = this.resolveSyncMode(id, options?.mode);
    const run = this.executeSync(id, mode).finally(() => {
      this.panelSyncInFlight.delete(id);
    });
    this.panelSyncInFlight.set(id, run);
    return run;
  }

  private async sumPanelClientCounters(panelId: string) {
    const { _sum } = await this.prisma.client.aggregate({
      where: { panelId },
      _sum: { up: true, down: true },
    });
    return { up: _sum.up ?? 0n, down: _sum.down ?? 0n };
  }

  private async executeSync(id: string, mode: PanelSyncMode) {
    const panel = await this.findOne(id);
    if (isExternalPanelType(panel.panelType)) {
      const before = await this.sumPanelClientCounters(id);
      const result = await this.nativeOrchestrator.sync(id);
      const growth = counterGrowth(before, await this.sumPanelClientCounters(id));
      if (growth.up > 0n || growth.down > 0n) {
        await this.prisma.systemStats.create({
          data: {
            serverId: panel.serverId,
            cpuUsage: 0,
            ramUsage: 0,
            diskUsage: 0,
            netUp: growth.up,
            netDown: growth.down,
          },
        });
      }
      return result;
    }
    const startTime = Date.now();
    const apiBaseUrl = resolvePanelApiBaseUrl(panel);
    const isFull = mode === 'full';

    this.logger.debug(
      `[DIAGNOSTIC] Start Sync (${mode}) for panel ${id} (${panel.name}) at ${apiBaseUrl}`,
    );

    try {
      this.logger.debug(`[DIAGNOSTIC] GET /panel/api/server/status`);
      const statusRes = await axios.get(
        `${apiBaseUrl}/panel/api/server/status`,
        {
          headers: {
            Authorization: panel.apiToken
              ? `Bearer ${panel.apiToken}`
              : undefined,
          },
          timeout: 5000,
        },
      );

      this.logger.debug(
        `[DIAGNOSTIC] Response /server/status | HTTP ${statusRes.status} | success: ${statusRes.data?.success} | msg: ${statusRes.data?.msg} | obj type: ${typeof statusRes.data?.obj}`,
      );

      if (!statusRes.data || !statusRes.data.success) {
        throw new Error(statusRes.data?.msg || 'Failed to get server status');
      }

      const obj = statusRes.data.obj || {};
      const panelVersion = obj.panelVersion || '3.2.5';
      const xray = obj.xray || {};
      const version = panelVersion; // or combine them if needed
      const latencyMs = Date.now() - startTime;

      const cpuUsage = typeof obj.cpu === 'number' ? obj.cpu : 0;
      const memCurrent = obj.mem?.current ? Number(obj.mem.current) : 0;
      const memTotal = obj.mem?.total ? Number(obj.mem.total) : 1;
      const ramUsage = (memCurrent / memTotal) * 100;

      const diskCurrent = obj.disk?.current ? Number(obj.disk.current) : 0;
      const diskTotal = obj.disk?.total ? Number(obj.disk.total) : 1;
      const diskUsage = (diskCurrent / diskTotal) * 100;

      let caps =
        panel.capabilities && typeof panel.capabilities === 'object'
          ? (panel.capabilities as any)
          : null;
      const { hash: currentHash } =
        this.panelCapabilitiesService.resolveCapabilities(version);

      // Auto-Rescan: Trigger a capability scan if the panel version changed, or if the spec file changed (hash mismatch)
      // Older 3x-ui builds persist clientsApi=false; only a missing key means the
      // scan never ran. Rescanning them every minute rewrote the panel row.
      if (
        panel.apiVersion !== version ||
        panel.capabilityHash !== currentHash ||
        !caps ||
        typeof caps.clientsApi !== 'boolean'
      ) {
        this.logger.log(
          `[SYNC] Version/Hash change detected or caps missing. Triggering capability rescan.`,
        );
        caps = await this.panelCapabilitiesService.scanAndPersist(id, version);
      } else if (panel.version !== version || panel.apiVersion !== version) {
        // Update version info without full rescan — only when it actually changed
        await this.prisma.panel.update({
          where: { id: panel.id },
          data: { version, apiVersion: version },
        });
      }

      // --- Group Sync (full only; never write repeating audit noise) ---
      if (isFull) {
        try {
          const apiGroups = await this.listGroups(id);
          const apiGroupNames = new Set(
            apiGroups.map((g: any) => String(g.name)),
          );

          const resellers = await this.prisma.admin.findMany({
            where: { role: 'RESELLER' },
            select: { id: true, username: true },
          });

          const resellerNames = new Set(resellers.map((a) => a.username));

          for (const admin of resellers) {
            if (!apiGroupNames.has(admin.username)) {
              this.logger.debug(
                `Group for reseller ${admin.username} does not exist in panel ${id} yet.`,
              );
            }
          }

          for (const g of apiGroups) {
            const groupName = String(g.name);
            if (!resellerNames.has(groupName)) {
              this.logger.debug(
                `Group "${groupName}" exists in panel ${id} but has no matching reseller locally.`,
              );
            }
          }
        } catch (err: any) {
          this.logger.warn(
            `Failed to sync groups for panel ${id}: ${err.message}`,
          );
        }
      }
      // --- End Group Sync ---

      let apiInbounds = [];
      const unifiedClients: any[] = [];
      const parsedInboundSettings = new WeakMap<object, any>();

      const headers = {
        Authorization: panel.apiToken ? `Bearer ${panel.apiToken}` : undefined,
      };

      if (caps.clientsApi) {
        const inboundsUrl = caps.slimInbounds
          ? '/panel/api/inbounds/list/slim'
          : '/panel/api/inbounds/list';
        this.logger.debug(`[DIAGNOSTIC] GET ${inboundsUrl}`);
        const inboundsRes = await axios.get(`${apiBaseUrl}${inboundsUrl}`, {
          headers,
          timeout: PANEL_REQUEST_TIMEOUT_MS,
        });
        this.logger.debug(
          `[DIAGNOSTIC] Response ${inboundsUrl} | HTTP ${inboundsRes.status} | success: ${inboundsRes.data?.success} | msg: ${inboundsRes.data?.msg} | obj length: ${Array.isArray(inboundsRes.data?.obj) ? inboundsRes.data.obj.length : typeof inboundsRes.data?.obj}`,
        );
        if (!inboundsRes.data || !inboundsRes.data.success)
          throw new Error(inboundsRes.data?.msg || 'Failed to fetch inbounds');
        apiInbounds = inboundsRes.data.obj || [];

        this.logger.debug(`[DIAGNOSTIC] GET /panel/api/clients/list`);
        const clientsRes = await axios.get(
          `${apiBaseUrl}/panel/api/clients/list`,
          { headers, timeout: PANEL_REQUEST_TIMEOUT_MS },
        );
        this.logger.debug(
          `[DIAGNOSTIC] Response /clients/list | HTTP ${clientsRes.status} | success: ${clientsRes.data?.success} | msg: ${clientsRes.data?.msg} | obj length: ${Array.isArray(clientsRes.data?.obj) ? clientsRes.data.obj.length : typeof clientsRes.data?.obj}`,
        );
        if (!clientsRes.data || !clientsRes.data.success)
          throw new Error(clientsRes.data?.msg || 'Failed to fetch clients');
        const apiClientsList = clientsRes.data.obj || [];

        this.logger.debug(
          `[DIAGNOSTIC] Parsing ${apiClientsList.length} clients from /clients/list`,
        );

        const apiInboundById = new Map<unknown, any>(
          apiInbounds.map((ib: any) => [ib.id, ib] as const),
        );
        for (const c of apiClientsList) {
          const primaryInboundId = Array.isArray(c.inboundIds)
            ? c.inboundIds[0]
            : null;
          const primaryInbound = apiInboundById.get(primaryInboundId);
          const live = liveClientQuota(c);
          unifiedClients.push({
            uuid: c.uuid || c.id,
            subId: c.subId,
            email: c.email,
            group: c.group,
            flow: c.flow,
            enable: live.enable,
            up: live.up,
            down: live.down,
            total: live.total,
            expiryTime: live.expiryTime,
            limitIp: allowedUsersFromXuiClient(c),
            inboundIds: c.inboundIds || [],
            // Protocol extras for connectionExtras envelope (WireGuard etc.)
            _raw: c,
            _protocol: primaryInbound?.protocol || null,
            _inboundMeta: primaryInbound
              ? {
                  protocol: primaryInbound.protocol,
                  port: primaryInbound.port,
                  listen: primaryInbound.listen,
                  shareAddr: primaryInbound.shareAddr,
                  shareAddrStrategy: primaryInbound.shareAddrStrategy,
                  nodeAddress: primaryInbound.nodeAddress,
                  wgDns: primaryInbound.wgDns,
                  wgMtu: primaryInbound.wgMtu,
                  wgPublicKey: primaryInbound.wgPublicKey,
                }
              : null,
          });
        }
      } else {
        this.logger.debug(
          `[DIAGNOSTIC] GET /panel/api/inbounds/list (Legacy parsing)`,
        );
        const inboundsRes = await axios.get(
          `${apiBaseUrl}/panel/api/inbounds/list`,
          { headers, timeout: PANEL_REQUEST_TIMEOUT_MS },
        );
        this.logger.debug(
          `[DIAGNOSTIC] Response /inbounds/list | HTTP ${inboundsRes.status} | success: ${inboundsRes.data?.success} | msg: ${inboundsRes.data?.msg} | obj length: ${Array.isArray(inboundsRes.data?.obj) ? inboundsRes.data.obj.length : typeof inboundsRes.data?.obj}`,
        );
        if (!inboundsRes.data || !inboundsRes.data.success)
          throw new Error(inboundsRes.data?.msg || 'Failed to fetch inbounds');
        apiInbounds = inboundsRes.data.obj || [];

        this.logger.debug(
          `[DIAGNOSTIC] Parsing legacy inbounds list with length: ${apiInbounds.length}`,
        );

        for (const apiInbound of apiInbounds) {
          const settings =
            typeof apiInbound.settings === 'string'
              ? JSON.parse(apiInbound.settings || '{}')
              : apiInbound.settings || {};
          parsedInboundSettings.set(apiInbound, settings);
          const clientsList = settings?.clients || [];
          const clientStats = apiInbound.clientStats || [];
          const statsMap = new Map();
          for (const stat of clientStats) {
            if (stat.email) statsMap.set(stat.email.trim(), stat);
          }

          for (const c of clientsList) {
            const trimmedEmail =
              (c.email || '').trim() || `client-${(c.id || '').slice(0, 8)}`;
            const stats = statsMap.get(trimmedEmail) || {};
            const live = liveClientQuota({ ...c, traffic: stats, totalGB: c.totalGB });
            unifiedClients.push({
              uuid: c.id,
              subId: c.subId || stats.subId,
              email: trimmedEmail,
              group: c.group,
              flow: c.flow,
              enable: live.enable && stats.enable !== false && c.enable !== false,
              up: live.up,
              down: live.down,
              total: live.total,
              expiryTime: stats.expiryTime || 0,
              limitIp: allowedUsersFromXuiClient(c),
              inboundIds: [apiInbound.id],
              _raw: c,
              _protocol: apiInbound.protocol || null,
              _inboundMeta: {
                protocol: apiInbound.protocol,
                port: apiInbound.port,
                listen: apiInbound.listen,
                shareAddr: apiInbound.shareAddr,
                shareAddrStrategy: apiInbound.shareAddrStrategy,
                nodeAddress: apiInbound.nodeAddress,
                wgDns: apiInbound.wgDns,
                wgMtu: apiInbound.wgMtu,
                wgPublicKey: apiInbound.wgPublicKey,
              },
            });
          }
        }
      }

      this.logger.debug(
        `[DIAGNOSTIC] Starting Database operations: ${apiInbounds.length} inbounds, ${unifiedClients.length} clients`,
      );

      // Node registry used to attribute inbounds to their physical host.
      // nodeId → name for the common case, guid → node for inbounds that report
      // no nodeId of their own (transitive sub-nodes are surfaced with id 0).
      const nodeNameById = new Map<number, string>();
      const nodeByGuid = new Map<string, { id: number; name: string }>();
      // Only true when the panel actually answered; a failed call must not be
      // read as "this panel has no nodes".
      let nodeRegistryKnown = false;
      // Nodes that cannot be applying the master's pushes. A 3x-ui node older
      // than the master (or enrolled with an admin token before 3.10) acks a
      // push without applying it, and its snapshot then overwrites the master.
      const nodeIssues: string[] = [];
      try {
        const nodesRes = await axios.get(`${apiBaseUrl}/panel/api/nodes/list`, {
          headers,
          httpsAgent: this.getHttpsAgent(),
          timeout: PANEL_REQUEST_TIMEOUT_MS,
        });
        if (nodesRes.data?.success && Array.isArray(nodesRes.data.obj)) {
          nodeRegistryKnown = true;
          for (const n of nodesRes.data.obj) {
            const nid = Number(n?.id);
            const id = Number.isFinite(nid) && nid > 0 ? nid : 0;
            const label = String(
              n?.name || n?.remark || (id ? `Node ${id}` : ''),
            ).trim();
            if (id && label) nodeNameById.set(id, label);
            const guid = String(n?.guid || '').trim();
            if (guid) nodeByGuid.set(guid, { id, name: label });
            if (n?.enable === false) continue;
            const nodeVer = String(n?.panelVersion || '').replace(/^v/i, '').trim();
            const masterVer = String(version || '').replace(/^v/i, '').trim();
            const problems: string[] = [];
            if (n?.status && n.status !== 'online') problems.push(`status ${n.status}`);
            if (nodeVer && masterVer && nodeVer !== masterVer)
              problems.push(`version v${nodeVer}, master v${masterVer}`);
            if (n?.lastError) problems.push(`last error: ${String(n.lastError).slice(0, 160)}`);
            if (problems.length) nodeIssues.push(`${label || `node ${id}`} (${problems.join('; ')})`);
          }
          this.nodeIssues.set(panel.id, nodeIssues);
          this.logger.debug(
            `[DIAGNOSTIC] Loaded ${nodeNameById.size} node name(s) / ${nodeByGuid.size} node guid(s) for inbound attribution`,
          );
        }
      } catch (err: any) {
        this.logger.warn(
          `Failed to fetch nodes list for panel ${panel.name}: ${err.message}`,
        );
      }
      // A panel with no registered nodes cannot host node inbounds, whatever the
      // list API reports per inbound.
      const panelHasNodes =
        !nodeRegistryKnown || nodeByGuid.size > 0 || nodeNameById.size > 0;

      let totalSyncedInbounds = 0;
      let totalSyncedClients = 0;
      let panelUpDelta = 0n;
      let panelDownDelta = 0n;

      const apiEmails = new Set<string>();
      const syncReport = {
        created: 0,
        updated: 0,
        skipped: 0,
        failed: 0,
        repaired: 0,
      };

      const admins = await this.prisma.admin.findMany({
        select: { id: true, username: true },
      });
      const adminMap = new Map<string, string>();
      for (const admin of admins) {
        adminMap.set(admin.username.toLowerCase(), admin.id);
      }

      const apiInboundIdToDbId = new Map<number, string>();
      const syncedLocalInboundIds = new Set<string>();

      // Preload local inbounds once — avoid per-inbound findFirst on every sync.
      const existingInbounds = await this.prisma.inbound.findMany({
        where: { panelId: panel.id },
      });
      const inboundByRemoteId = new Map<number, (typeof existingInbounds)[0]>();
      const inboundById = new Map<string, (typeof existingInbounds)[0]>();
      const legacyInboundsByPort = new Map<number, (typeof existingInbounds)[0][]>();
      for (const ib of existingInbounds) {
        inboundById.set(ib.id, ib);
        if (ib.panelInboundId != null) {
          inboundByRemoteId.set(ib.panelInboundId, ib);
        } else {
          const list = legacyInboundsByPort.get(ib.port) || [];
          list.push(ib);
          legacyInboundsByPort.set(ib.port, list);
        }
      }

      // 1. Sync Inbounds — ALWAYS prefer remote panelInboundId.
      // Same port on master + node is valid (distinct remote ids). Port fallback
      // only reclaims legacy local rows that still have null panelInboundId.
      // When a node/inbound disappears from the Sanaei API list, stale prune below
      // deletes the local row (matches panel API truth).
      this.logger.debug(
        `[DIAGNOSTIC] Syncing ${apiInbounds.length} inbounds into Database (${mode})`,
      );
      for (const apiInbound of apiInbounds) {
        totalSyncedInbounds++;

        const remoteId =
          apiInbound.id !== undefined && apiInbound.id !== null
            ? Number(apiInbound.id)
            : null;

        const nodeIdRaw =
          apiInbound.nodeId !== undefined && apiInbound.nodeId !== null
            ? Number(apiInbound.nodeId)
            : null;
        // Local master xray ⇒ null/0. Remote node ⇒ nodeId > 0 (same rule 3x-ui's
        // own inbound list uses). originNodeGuid is never proof of remote hosting
        // on its own: newer 3x-ui stamps local inbounds with the master's own
        // panelGuid at API read time, so it only counts when it matches the guid
        // of a node this panel actually has registered.
        const originNodeGuid =
          String(apiInbound.originNodeGuid || '').trim() || null;
        const guidNode = originNodeGuid
          ? nodeByGuid.get(originNodeGuid) || null
          : null;
        let nodeId =
          nodeIdRaw != null && !Number.isNaN(nodeIdRaw) && nodeIdRaw > 0
            ? nodeIdRaw
            : null;
        // Transitive sub-nodes are projected with id 0, so their inbounds carry no
        // usable nodeId — the origin guid is the only handle on the real host.
        if (!nodeId && guidNode && guidNode.id > 0) nodeId = guidNode.id;
        let nodeName =
          (nodeId ? nodeNameById.get(nodeId) : null) || guidNode?.name || null;
        if (!panelHasNodes) {
          nodeId = null;
          nodeName = null;
        }

        let dbInbound =
          remoteId != null && !Number.isNaN(remoteId)
            ? inboundByRemoteId.get(remoteId) || null
            : null;

        // Legacy reclaim: only a row with NO remote id yet may bind by port.
        if (!dbInbound) {
          const byPortLegacy = (legacyInboundsByPort.get(apiInbound.port) ||
            [])[0];
          if (byPortLegacy) {
            dbInbound = byPortLegacy;
            legacyInboundsByPort.set(
              apiInbound.port,
              (legacyInboundsByPort.get(apiInbound.port) || []).filter(
                (r) => r.id !== byPortLegacy.id,
              ),
            );
          }
        } else if (remoteId != null && !Number.isNaN(remoteId) && isFull) {
          // Absorb pure legacy ghosts on this port into the ID-matched row.
          const ghosts = (legacyInboundsByPort.get(apiInbound.port) || []).filter(
            (g) => g.id !== dbInbound!.id,
          );
          for (const ghost of ghosts) {
            await this.mergeInboundInto(ghost.id, dbInbound.id);
            inboundById.delete(ghost.id);
          }
          if (ghosts.length) {
            legacyInboundsByPort.set(apiInbound.port, []);
          }
        }

        // Keep the last known node label when the inbound is still node-hosted but
        // /nodes/list was unreachable this round, so the badge does not degrade to
        // a nameless one on a transient failure.
        const isNodeHosted = panelHasNodes && Boolean(nodeId || guidNode);
        const persistedNodeName =
          nodeName ?? (isNodeHosted ? (dbInbound?.nodeName ?? null) : null);

        // Unchanged since the last sync that verified this row: skip parsing
        // and deep-comparing settings, which on non-slim panels hold every
        // client of the inbound. Full syncs always re-verify.
        const fingerprint = inboundFingerprint(apiInbound, [
          remoteId,
          apiInbound.remark,
          apiInbound.port,
          apiInbound.protocol,
          nodeId,
          persistedNodeName,
          originNodeGuid,
        ]);
        if (
          !isFull &&
          dbInbound &&
          remoteId != null &&
          dbInbound.panelInboundId === remoteId &&
          this.inboundFingerprints.get(dbInbound.id) === fingerprint
        ) {
          apiInboundIdToDbId.set(remoteId, dbInbound.id);
          syncedLocalInboundIds.add(dbInbound.id);
          continue;
        }

        const settings =
          parsedInboundSettings.get(apiInbound) ??
          parseInboundJson(apiInbound.settings);
        const streamSettings = parseInboundJson(apiInbound.streamSettings);

        const inboundData = {
          panelInboundId: remoteId,
          tag: apiInbound.remark || `inbound-${apiInbound.port}`,
          remark: apiInbound.remark || null,
          port: apiInbound.port,
          protocol: apiInbound.protocol,
          settings,
          streamSettings,
          nodeId,
          nodeName: persistedNodeName,
          originNodeGuid,
        };

        if (!dbInbound) {
          dbInbound = await this.prisma.inbound.create({
            data: {
              panelId: panel.id,
              ...inboundData,
            },
          });
          inboundById.set(dbInbound.id, dbInbound);
          if (remoteId != null && !Number.isNaN(remoteId)) {
            inboundByRemoteId.set(remoteId, dbInbound);
          }
        } else if (
          inboundSyncFieldsChanged(
            {
              panelInboundId: dbInbound.panelInboundId,
              tag: dbInbound.tag,
              remark: dbInbound.remark,
              port: dbInbound.port,
              protocol: dbInbound.protocol,
              settings: dbInbound.settings,
              streamSettings: dbInbound.streamSettings,
              nodeId: dbInbound.nodeId,
              nodeName: dbInbound.nodeName,
              originNodeGuid: dbInbound.originNodeGuid,
            },
            inboundData,
          )
        ) {
          dbInbound = await this.prisma.inbound.update({
            where: { id: dbInbound.id },
            data: {
              panelInboundId: remoteId ?? dbInbound.panelInboundId,
              tag: inboundData.tag || dbInbound.tag,
              remark: inboundData.remark ?? dbInbound.remark,
              port: apiInbound.port,
              protocol: apiInbound.protocol,
              settings,
              streamSettings,
              nodeId,
              nodeName: persistedNodeName,
              originNodeGuid,
            },
          });
          inboundById.set(dbInbound.id, dbInbound);
          if (remoteId != null && !Number.isNaN(remoteId)) {
            inboundByRemoteId.set(remoteId, dbInbound);
          }
        }
        if (remoteId != null && !Number.isNaN(remoteId)) {
          apiInboundIdToDbId.set(remoteId, dbInbound.id);
        }
        syncedLocalInboundIds.add(dbInbound.id);
        this.inboundFingerprints.set(dbInbound.id, fingerprint);
      }

      // Drop local inbounds no longer present on the remote panel
      // (ClientInbound / AdminInbound cascade on delete). Full sync only —
      // traffic polls must not thrash prune while the list is mid-refresh.
      if (isFull) {
        const staleInbounds = existingInbounds.filter(
          (i) => !syncedLocalInboundIds.has(i.id) && inboundById.has(i.id),
        );
        // Also include any rows still in DB that weren't in the preload map
        // after merges — fall back to a targeted query when needed.
        const staleFromDb = await this.prisma.inbound.findMany({
          where: {
            panelId: panel.id,
            id: { notIn: [...syncedLocalInboundIds] },
          },
          select: { id: true, port: true, tag: true, panelInboundId: true },
        });
        const staleInboundsFinal =
          staleFromDb.length > 0 ? staleFromDb : staleInbounds.map((i) => ({
            id: i.id,
            port: i.port,
            tag: i.tag,
            panelInboundId: i.panelInboundId,
          }));
        if (staleInboundsFinal.length) {
          const staleIds = staleInboundsFinal.map((i) => i.id);
          const staleIdSet = new Set(staleIds);
          await this.prisma.inbound.deleteMany({
            where: { id: { in: staleIds } },
          });
          for (const staleId of staleIds) this.inboundFingerprints.delete(staleId);
          this.logger.log(
            `[SYNC] Panel ${panel.name}: pruned ${staleInboundsFinal.length} stale inbound(s): ${staleInboundsFinal
              .map((i) => `${i.tag}:${i.port}`)
              .join(', ')}`,
          );

          // Scrub JSON inbound refs on store provisioning profiles for this panel
          try {
            const profiles = await this.prisma.provisioningProfile.findMany({
              where: { panelId: panel.id },
              select: { id: true, inboundIds: true },
            });
            for (const profile of profiles) {
              const ids = Array.isArray(profile.inboundIds)
                ? (profile.inboundIds as string[])
                : [];
              const next = ids.filter((id) => !staleIdSet.has(id));
              if (next.length !== ids.length) {
                await this.prisma.provisioningProfile.update({
                  where: { id: profile.id },
                  data: { inboundIds: next },
                });
              }
            }
          } catch (scrubErr: any) {
            this.logger.warn(
              `[SYNC] Could not scrub store profile inbound refs: ${scrubErr?.message || scrubErr}`,
            );
          }
        }
      }

      // 2. Sync Clients
      const adminUsageCharges = new Map<
        string,
        Array<{
          clientId: string;
          clientUuid: string;
          email: string;
          delta: bigint;
        }>
      >();
      const quotaRepairs: Array<{
        email: string;
        expiryTime: bigint;
        totalBytes: bigint;
        action: 'restoreCap' | 'reenable' | 'disableOverLimit';
      }> = [];
      const healZeroedCaps = await this.isZeroCapHealActive(panel.id);
      let zeroedCapsSeen = 0;
      let capRevertedSeen = 0;
      const capRevertedSample: string[] = [];
      const volumeConflicts = new Map<string, PanelVolumeConflict>();
      const usageOpenCache = new Map<string, Promise<boolean>>();
      const usagePoolOpen = (adminId: string) => {
        let pending = usageOpenCache.get(adminId);
        if (!pending) {
          pending = this.adminQuota.usagePoolStillOpen(adminId, panel.id);
          usageOpenCache.set(adminId, pending);
        }
        return pending;
      };

      this.logger.debug(
        `[DIAGNOSTIC] Syncing ${unifiedClients.length} clients into Database (${mode})`,
      );

      // Only the columns the sync reads. `include: { admin: true }` used to load
      // a full Admin row (password hash, portal JSON) per client every minute.
      const syncClientSelect = {
        id: true,
        uuid: true,
        email: true,
        adminId: true,
        panelId: true,
        enable: true,
        disableReason: true,
        total: true,
        up: true,
        down: true,
        expiryTime: true,
        createdWithTrafficMode: true,
        balanceDeducted: true,
        provisioningStatus: true,
        remark: true,
        createdAt: true,
        subId: true,
        limitIp: true,
        flow: true,
        lastSyncedAt: true,
        // Read only by the full-sync comparison below.
        connectionExtras: isFull,
        admin: {
          select: {
            gracePeriodStart: true,
            // Who v2.5.1 zeroed: owners whose account mode was USAGE.
            trafficMode: true,
            role: true,
            unlimitedTraffic: true,
          },
        },
        inbounds: { select: { inboundId: true } },
      } satisfies Prisma.ClientSelect;

      // One query for the whole panel instead of findUnique per email.
      const existingClients = await this.prisma.client.findMany({
        where: { panelId: panel.id },
        select: syncClientSelect,
      });
      const dbClientByEmail = new Map(
        existingClients.map((c) => [c.email, c] as const),
      );
      // A client renamed on the panel keeps its uuid: same client, not a new one.
      const dbClientByUuid = new Map(
        existingClients.map((c) => [c.uuid, c] as const),
      );
      const liveEmails = new Set(
        unifiedClients.map((c) => String(c.email || '').trim()),
      );
      const liveUuids = new Set(
        unifiedClients.map((c) => String(c.uuid || '')).filter(Boolean),
      );

      const processedEmails = new Set<string>();
      const pendingClientUpdates: Array<{
        id: string;
        data: Record<string, any>;
      }> = [];
      const pendingInboundUnlinks: Array<{
        clientId: string;
        inboundIds: string[];
      }> = [];
      const pendingInboundLinks: Array<{
        clientId: string;
        inboundId: string;
      }> = [];
      const pendingConflictAudits: Array<{
        entityId: string;
        changes: string[];
      }> = [];

      for (const unifiedClient of unifiedClients) {
        totalSyncedClients++;
        if (!unifiedClient.uuid && !unifiedClient.email) continue; // safety check

        const trimmedEmail = (
          unifiedClient.email ||
          `client-${String(unifiedClient.uuid || '').slice(0, 8)}`
        ).trim();

        if (processedEmails.has(trimmedEmail)) {
          this.logger.warn(
            `[SYNC] Panel ${panel.name} returned duplicate client email: ${trimmedEmail}. Skipping.`,
          );
          syncReport.skipped++;
          continue;
        }
        processedEmails.add(trimmedEmail);
        apiEmails.add(trimmedEmail);

        try {
          const renamedFrom = dbClientByUuid.get(String(unifiedClient.uuid || ''));
          const dbClient =
            dbClientByEmail.get(trimmedEmail) ||
            (renamedFrom && !liveEmails.has(renamedFrom.email)
              ? renamedFrom
              : null);
          const panelNote = syncedClientNote(unifiedClient._raw);

          const up = BigInt(unifiedClient.up || 0);
          const down = BigInt(unifiedClient.down || 0);
          const total = BigInt(unifiedClient.total || 0);
          const expiryTime = BigInt(unifiedClient.expiryTime || 0);
          const enable = unifiedClient.enable;

          let resolvedAdminId = dbClient?.adminId || null;
          if (unifiedClient.group) {
            resolvedAdminId =
              adminMap.get(unifiedClient.group.toLowerCase()) || null;
          }

          const remoteInboundIds = (unifiedClient.inboundIds || [])
            .map((id: any) => Number(id))
            .filter((id: number) => Number.isFinite(id) && id > 0);
          const localInboundIds = remoteInboundIds
            .map((id: number) => apiInboundIdToDbId.get(id))
            .filter(Boolean) as string[];
          const unmappedRemoteInboundIds = remoteInboundIds.filter(
            (id: number) => !apiInboundIdToDbId.has(id),
          );

          // Needed only to create a row or for the full-sync comparison.
          const buildConnectionExtras = () =>
            buildConnectionExtrasEnvelope({
              protocol: unifiedClient._protocol,
              client: unifiedClient._raw || unifiedClient,
              inbound: unifiedClient._inboundMeta,
            }) as unknown as Prisma.InputJsonValue;

          // If client doesn't exist locally at all:
          if (!dbClient) {
            this.logger.log(
              `[SYNC_DECISION] email="${trimmedEmail}" panelId="${panel.id}" existingDBRecord=NONE decision=CREATE`,
            );
            const created = await this.prisma.client.create({
              data: {
                panelId: panel.id,
                uuid: unifiedClient.uuid || crypto.randomUUID(), // Ensure UUID is always generated
                subId: unifiedClient.subId || null,
                subToken: crypto.randomBytes(5).toString('hex'),
                email: trimmedEmail,
                remark: panelNote,
                adminId: resolvedAdminId,
                enable,
                up,
                down,
                total,
                expiryTime,
                limitIp: Number(unifiedClient.limitIp || 0) || 0,
                flow: unifiedClient.flow || null,
                connectionExtras: buildConnectionExtras(),
                inbounds: {
                  create: localInboundIds.map((inboundId: string) => ({
                    inboundId,
                  })),
                },
              },
              select: syncClientSelect,
            });
            dbClientByEmail.set(trimmedEmail, created);
            syncReport.created++;
          } else {
            // Usage Accounting Delta Calculation.
            // A poll that reports 0 while we already have usage is a missing
            // sample, not a reset. Writing those zeros makes the next poll
            // charge the client's whole history and can empty the admin pool,
            // which then disables every client on 3x-ui.
            const usedOldUp = dbClient.up;
            const usedOldDown = dbClient.down;
            const storedUsed = usedOldUp + usedOldDown;
            const incomingUsed = up + down;
            const missingSample = incomingUsed === 0n && storedUsed > 0n;
            // Counters already wiped to 0 while the panel still reports history.
            // Adopt that history as the baseline instead of charging it all at once.
            const counterRestore =
              !missingSample &&
              storedUsed === 0n &&
              incomingUsed > 0n &&
              dbClient.lastSyncedAt != null;
            if (counterRestore) {
              this.logger.warn(
                `[SYNC] Counter restore for ${trimmedEmail}: keeping panel usage ${incomingUsed} without charging history`,
              );
            }
            const upDelta =
              !missingSample && !counterRestore && up > usedOldUp
                ? up - usedOldUp
                : 0n;
            const downDelta =
              !missingSample && !counterRestore && down > usedOldDown
                ? down - usedOldDown
                : 0n;

            panelUpDelta += upDelta;
            panelDownDelta += downDelta;

            const delta = upDelta + downDelta;

            if (
              delta > 0n &&
              dbClient.adminId &&
              dbClient.uuid
            ) {
              const chargeKey = `${dbClient.adminId}:${panel.id}`;
              const bucket = adminUsageCharges.get(chargeKey) || [];
              bucket.push({
                clientId: dbClient.id,
                clientUuid: dbClient.uuid,
                email: trimmedEmail,
                delta,
              });
              adminUsageCharges.set(chargeKey, bucket);
            }

            // Conflict Detection (Ignore up/down normal usage)
            const changes = [];
            if (dbClient.enable !== enable)
              changes.push(`enable: ${dbClient.enable} -> ${enable}`);
            if (dbClient.total !== total)
              changes.push(`total: ${dbClient.total} -> ${total}`);
            if (dbClient.expiryTime !== expiryTime)
              changes.push(
                `expiryTime: ${dbClient.expiryTime} -> ${expiryTime}`,
              );

            if (changes.length > 0) {
              pendingConflictAudits.push({
                entityId: dbClient.id,
                changes,
              });
            }

            const changedData: any = {};
            if (dbClient.uuid !== unifiedClient.uuid && unifiedClient.uuid) {
              changedData.uuid = unifiedClient.uuid;
              syncReport.repaired++;
            }
            if (dbClient.email !== trimmedEmail)
              changedData.email = trimmedEmail;
            // A note set in 3x-ui is kept; an edit here sends ours back to it.
            if (panelNote && (dbClient.remark || '').trim() !== panelNote)
              changedData.remark = panelNote;
            if (unifiedClient.subId && dbClient.subId !== unifiedClient.subId)
              changedData.subId = unifiedClient.subId;
            if (dbClient.adminId !== resolvedAdminId)
              changedData.adminId = resolvedAdminId;
            if (!missingSample && dbClient.enable !== enable) {
              changedData.enable = enable;
              if (!enable) {
                const reason = classifyPanelDisableReason({
                  panelTotal: total,
                  used: up + down,
                  expiryTime,
                  existingReason: dbClient.disableReason,
                  gracePeriod: !!dbClient.admin?.gracePeriodStart,
                });
                changedData.disableReason = reason;
                if (
                  (reason === 'PANEL' || reason === 'TRAFFIC_LIMIT') &&
                  dbClient.adminId &&
                  (await usagePoolOpen(dbClient.adminId))
                ) {
                  await this.notePanelSideUsageDisable(panel, dbClient.id, trimmedEmail, reason, unifiedClient);
                }
              } else {
                changedData.disableReason = null;
              }
            }
            if (
              !missingSample &&
              !enable &&
              dbClient.admin?.gracePeriodStart &&
              changedData.disableReason == null &&
              dbClient.disableReason !== 'BALANCE_EXHAUSTED' &&
              dbClient.disableReason !== 'TRAFFIC_LIMIT' &&
              dbClient.disableReason !== 'EXPIRED'
            ) {
              const usedNew = up + down;
              const hitQuota = total > 0n && usedNew >= total;
              const hitExpiry =
                expiryTime > 0n && BigInt(Date.now()) >= expiryTime;
              if (!hitQuota && !hitExpiry) {
                changedData.disableReason = 'BALANCE_EXHAUSTED';
              }
            }
            if (!missingSample && dbClient.up !== up) changedData.up = up;
            if (!missingSample && dbClient.down !== down) changedData.down = down;
            // Neither side's volume changes on its own: a smaller 3x-ui value
            // keeps the DB value and is listed as a conflict that the panel
            // page can push from HMPanel on request. Only caps the v2.5.1 bug
            // zeroed are pushed back automatically, once (heal below).
            const usageOwner =
              !!dbClient.adminId &&
              dbClient.admin?.trafficMode === 'USAGE' &&
              dbClient.admin?.role !== 'SUPER_ADMIN' &&
              dbClient.admin?.unlimitedTraffic !== true;
            const zeroCapEligible = healZeroedCaps && usageOwner;
            const zeroedByBug =
              zeroCapEligible && total === 0n && dbClient.total > 0n;
            if (!missingSample && dbClient.total !== total) {
              if (total < dbClient.total) {
                volumeConflicts.set(trimmedEmail, {
                  clientId: dbClient.id,
                  email: trimmedEmail,
                  panelTotal: total.toString(),
                  hmpanelTotal: dbClient.total.toString(),
                  used: (up + down).toString(),
                  enable,
                  expiryTime: expiryTime.toString(),
                });
                pendingConflictAudits.push({
                  entityId: dbClient.id,
                  changes: [
                    `total preserved: panel=${total.toString()} db=${dbClient.total.toString()}`,
                  ],
                });
              } else {
                changedData.total = total;
              }
            }
            // A client the USAGE pool suspended comes back on once the pool has
            // traffic again, if it still has volume. A client a person
            // disabled stays off.
            const ownerId = dbClient.adminId;
            const effectiveReason =
              (changedData.disableReason as string | undefined) ??
              dbClient.disableReason;
            const quotaAction = planSyncQuotaAction({
              missingSample,
              panelEnable: enable,
              panelTotal: total,
              dbTotal: dbClient.total,
              used: up + down,
              expiryTime,
              disableReason: effectiveReason,
              hasOwner: !!ownerId,
              poolOpen: !enable && !!ownerId ? await usagePoolOpen(ownerId) : false,
              healZeroedCaps: zeroCapEligible,
              enforceDbVolume: usageOwner,
            });
            const restoreKey = `${panel.id}:${trimmedEmail}`;
            let skipRestore = false;
            if (zeroedByBug) {
              zeroedCapsSeen++;
              const tries = this.capRestoreTries.get(restoreKey);
              if (tries && tries.count > 0) {
                capRevertedSeen++;
                if (capRevertedSample.length < 5) capRevertedSample.push(trimmedEmail);
              }
              skipRestore =
                quotaAction.kind === 'restoreCap' &&
                !!tries &&
                tries.count >= CAP_RESTORE_FREE_TRIES &&
                Date.now() - tries.lastAt < CAP_RESTORE_RETRY_MS;
            } else {
              // Keep the count while the client is briefly back: a cap that 3x-ui
              // keeps flipping to 0 must still hit the back-off. Only forget it
              // once it has held for a full retry window.
              const tries = this.capRestoreTries.get(restoreKey);
              if (tries && Date.now() - tries.lastAt > CAP_RESTORE_RETRY_MS) {
                this.capRestoreTries.delete(restoreKey);
              }
            }
            if (quotaAction.kind !== 'none' && !skipRestore) {
              quotaRepairs.push({
                email: trimmedEmail,
                expiryTime,
                totalBytes: quotaAction.capBytes,
                action: quotaAction.kind,
              });
              if (quotaAction.kind === 'reenable') {
                delete changedData.enable;
                delete changedData.disableReason;
              }
            }
            if (dbClient.expiryTime !== expiryTime)
              changedData.expiryTime = expiryTime;
            const syncedLimitIp = Number(unifiedClient.limitIp || 0) || 0;
            if (dbClient.limitIp !== syncedLimitIp) {
              changedData.limitIp = syncedLimitIp;
            }
            if (dbClient.flow !== unifiedClient.flow)
              changedData.flow = unifiedClient.flow;
            // Only refresh protocol extras when content actually changed.
            // generatedAt alone must NOT dirty every client every poll.
            if (isFull) {
              const connectionExtras = buildConnectionExtras();
              if (
                !connectionExtrasContentEqual(
                  dbClient.connectionExtras,
                  connectionExtras,
                )
              ) {
                changedData.connectionExtras = connectionExtras;
              }
            }

            if (Object.keys(changedData).length > 0) {
              pendingClientUpdates.push({
                id: dbClient.id,
                data: changedData,
              });
              syncReport.updated++;
            } else {
              syncReport.skipped++;
            }

            // Sync ClientInbound relations
            // If the panel reports inbound IDs we cannot map yet, do NOT wipe
            // existing local links (common right after inbound prune/resync).
            const existingInbounds = dbClient.inbounds.map((i) => i.inboundId);
            if (
              localInboundIds.length === 0 &&
              remoteInboundIds.length > 0 &&
              unmappedRemoteInboundIds.length > 0
            ) {
              this.logger.warn(
                `[SYNC] Preserving ClientInbound links for ${trimmedEmail}: ` +
                  `remote inboundIds=[${remoteInboundIds.join(',')}] could not be mapped locally`,
              );
            } else {
              const toAdd = localInboundIds.filter(
                (inboundId: string) => !existingInbounds.includes(inboundId),
              );
              const toRemove = existingInbounds.filter(
                (inboundId) => !localInboundIds.includes(inboundId),
              );

              if (toRemove.length > 0) {
                pendingInboundUnlinks.push({
                  clientId: dbClient.id,
                  inboundIds: toRemove,
                });
              }
              for (const inboundId of toAdd) {
                pendingInboundLinks.push({
                  clientId: dbClient.id,
                  inboundId,
                });
              }
            }
          }
        } catch (clientErr: any) {
          syncReport.failed++;
          this.logger.error(
            `[SYNC] Failed to sync client ${trimmedEmail} on panel ${panel.id}: ${clientErr.message}`,
          );
        }
      }

      // Batch DB writes — far cheaper than one round-trip per client.
      for (const batch of chunkArray(pendingClientUpdates, SYNC_DB_BATCH_SIZE)) {
        await this.prisma.$transaction(
          batch.map((u) =>
            this.prisma.client.update({
              where: { id: u.id },
              data: u.data,
            }),
          ),
        );
      }
      for (const unlink of pendingInboundUnlinks) {
        await this.prisma.clientInbound.deleteMany({
          where: {
            clientId: unlink.clientId,
            inboundId: { in: unlink.inboundIds },
          },
        });
      }
      for (const batch of chunkArray(pendingInboundLinks, SYNC_DB_BATCH_SIZE)) {
        if (!batch.length) continue;
        await this.prisma.clientInbound.createMany({
          data: batch,
          skipDuplicates: true,
        });
      }
      if (pendingConflictAudits.length && isFull) {
        for (const batch of chunkArray(
          pendingConflictAudits,
          SYNC_DB_BATCH_SIZE,
        )) {
          await this.prisma.$transaction(
            batch.map((a) =>
              this.prisma.auditLog.create({
                data: {
                  action: a.changes.some((c) => c.startsWith('total preserved'))
                    ? 'SYNC_TOTAL_CONFLICT'
                    : 'SYNC_CONFLICT_RESOLVED',
                  entity: 'Client',
                  entityId: a.entityId,
                  details: {
                    message: a.changes.some((c) =>
                      c.startsWith('total preserved'),
                    )
                      ? 'Panel total lower than DB — preserving paid allocation'
                      : 'Panel state overwrote DB state',
                    changes: a.changes,
                  },
                },
              }),
            ),
          );
        }
      }

      if (!missingPanelSnapshot(unifiedClients)) {
        this.volumeConflicts.set(panel.id, {
          at: Date.now(),
          items: [...volumeConflicts.values()],
        });
      }

      const repairBatch = quotaRepairs.slice(0, SYNC_QUOTA_RESTORE_LIMIT);
      if (quotaRepairs.length > repairBatch.length) {
        this.logger.warn(
          `[SYNC] Deferred ${quotaRepairs.length - repairBatch.length} client quota corrections on ${panel.name} to the next cycle`,
        );
      }
      if (repairBatch.length) {
        this.logger.warn(
          `[SYNC] Correcting 3x-ui quota for ${repairBatch.length} client(s) on ${panel.name}`,
        );
      }
      for (const repair of repairBatch) {
        if (this.isPanelUpdateInCooldown(panel.id, repair.email)) continue;
        const update: Record<string, unknown> = {
          totalGB: Number(repair.totalBytes),
          // The update merges the stored client record, which can still hold the
          // negative "start after first use" value after 3x-ui fixed the deadline
          // on the traffic row; sending that back would restart the time window.
          ...(repair.expiryTime > 0n
            ? { expiryTime: Number(repair.expiryTime) }
            : {}),
        };
        if (repair.action === 'reenable') update.enable = true;
        if (repair.action === 'disableOverLimit') {
          // Only switch it off; the volume is left exactly as it is.
          delete update.totalGB;
          update.enable = false;
        }
        const result = await this.updateClientOnPanel(panel.id, repair.email, update);
        if (!result.success) {
          this.markPanelUpdateFailure(panel.id, repair.email);
          this.logger.warn(
            `[SYNC] Quota correction (${repair.action}) failed for ${repair.email}: ${result.error?.message || 'panel rejected the update'}`,
          );
          continue;
        }
        if (repair.action === 'reenable') {
          await this.prisma.client.updateMany({
            where: { panelId: panel.id, email: repair.email },
            data: { enable: true, disableReason: null },
          });
        }
        if (repair.action === 'disableOverLimit') {
          await this.prisma.client.updateMany({
            where: { panelId: panel.id, email: repair.email },
            data: { enable: false, disableReason: 'TRAFFIC_LIMIT' },
          });
          this.logger.warn(
            `[SYNC] ${repair.email} on ${panel.name} used its whole volume while 3x-ui shows it unlimited — switched off by HMPanel.`,
          );
        }
        if (repair.action === 'restoreCap') {
          const key = `${panel.id}:${repair.email}`;
          const prev = this.capRestoreTries.get(key);
          this.capRestoreTries.set(key, {
            count: (prev?.count ?? 0) + 1,
            lastAt: Date.now(),
          });
        }
        syncReport.repaired++;
      }
      if (capRevertedSeen > 0) {
        const last = this.capRevertWarnedAt.get(panel.id) ?? 0;
        if (Date.now() - last > CAP_RESTORE_RETRY_MS) {
          this.capRevertWarnedAt.set(panel.id, Date.now());
          this.logger.warn(
            `[SYNC] ${panel.name}: 3x-ui set ${capRevertedSeen} restored volume(s) back to unlimited right after they were written (e.g. ${capRevertedSample.join(', ')}). ` +
              `HMPanel's update was accepted, so 3x-ui itself is overwriting it — usually a node whose snapshot still carries the old value. ` +
              `Check the node in 3x-ui (Nodes page: online, same version, config pushed). Retrying every ${CAP_RESTORE_RETRY_MS / 60_000} min.` +
              ((this.nodeIssues.get(panel.id) ?? []).length
                ? ` Suspect node(s): ${(this.nodeIssues.get(panel.id) ?? []).join(' | ')}`
                : ''),
          );
        }
      }
      // Restored caps read back from 3x-ui on the next poll; once a poll
      // finds none left, the panel is healed and 3x-ui's value always wins.
      if (healZeroedCaps && unifiedClients.length > 0) {
        this.zeroCapCleanSyncs.set(
          panel.id,
          zeroedCapsSeen === 0 ? (this.zeroCapCleanSyncs.get(panel.id) ?? 0) + 1 : 0,
        );
      }
      if (
        healZeroedCaps &&
        unifiedClients.length > 0 &&
        (this.zeroCapCleanSyncs.get(panel.id) ?? 0) >= ZERO_CAP_HEAL_CLEAN_SYNCS
      ) {
        await this.finishZeroCapHeal(panel.id);
        this.logger.log(`[SYNC] Zero-cap heal finished for ${panel.name}`);
      }

      // Traffic polls update usage counters every minute; only surface the
      // ones that did something unusual.
      const reportLevel: 'log' | 'debug' =
        isFull ||
        syncReport.created > 0 ||
        syncReport.repaired > 0 ||
        syncReport.failed > 0
          ? 'log'
          : 'debug';
      this.logger[reportLevel](
        `[SYNC] Panel ${panel.name} Sync Report (${mode}): Created=${syncReport.created}, Updated=${syncReport.updated}, Repaired=${syncReport.repaired}, Skipped=${syncReport.skipped}, Failed=${syncReport.failed}`,
      );

      // Fold each client's usage into one ledger row for today.
      for (const [chargeKey, lines] of adminUsageCharges.entries()) {
        const [adminId, panelId] = chargeKey.split(':');
        if (!adminId || !panelId || !lines.length) continue;
        await this.adminQuota.applyUsageCharge(adminId, panelId, lines);
      }

      // Orphan Cleanup — full sync only (avoids delete thrash on traffic polls)
      if (isFull) {
        for (const dbC of existingClients) {
          if (isSyncOrphan(dbC, apiEmails, liveUuids, startTime)) {
            try {
              await this.clientsService.deleteOrphanFromSync(dbC);
            } catch (orphanErr: any) {
              this.logger.error(
                `[SYNC] Orphan delete failed for ${dbC.email}: ${orphanErr.message}`,
              );
            }
          }
        }
      }

      // Dashboard volume comes from the host NIC, not only client counters.
      const hostCounters = parseHostCounters(obj.netTraffic);
      const trafficSample = pickTrafficSample(
        hostCounterDelta(this.lastHostCounters.get(panel.id), hostCounters),
        { up: panelUpDelta, down: panelDownDelta },
      );
      if (hostCounters) this.lastHostCounters.set(panel.id, hostCounters);
      else this.lastHostCounters.delete(panel.id);

      // Record host/traffic samples only when useful (delta or full cadence).
      if (isFull || trafficSample.up > 0n || trafficSample.down > 0n) {
        this.logger.debug(`[DIAGNOSTIC] Committing panel stats to DB`);
        await this.prisma.systemStats.create({
          data: {
            serverId: panel.serverId,
            cpuUsage,
            ramUsage,
            diskUsage,
            netUp: trafficSample.up,
            netDown: trafficSample.down,
          },
        });
      }

      await this.prisma.panel.update({
        where: { id },
        data: {
          status: 'online',
          version,
          lastOnline: new Date(),
          lastSync: new Date(),
          inboundCount: syncedLocalInboundIds.size || existingInbounds.length,
          clientCount: apiEmails.size,
          syncState: {
            upsert: {
              create: {
                lastSync: new Date(),
                status: 'success',
                latencyMs: latencyMs,
              },
              update: {
                lastSync: new Date(),
                status: 'success',
                latencyMs: latencyMs,
              },
            },
          },
        },
      });

      const dbClientCount = dbClientByEmail.size;
      const discrepancies = dbClientCount - totalSyncedClients;
      const discrepancyMsg =
        discrepancies === 0
          ? 'Perfect Match'
          : `Found ${Math.abs(discrepancies)} ${discrepancies > 0 ? 'extra DB clients' : 'missing DB clients'}`;

      this.logger[reportLevel](
        `Sync complete for Panel ${id} (${mode}). API: ${totalSyncedClients}, DB: ${dbClientCount}. ${discrepancyMsg}`,
      );

      const syncDurationMs = Date.now() - startTime;

      if (isFull) {
        this.lastFullSyncAt.set(id, Date.now());
        await this.prisma.auditLog.create({
          data: {
            action: 'PANEL_SYNC_SUCCESS',
            entity: 'Panel',
            entityId: id,
            details: {
              mode,
              syncedInbounds: syncedLocalInboundIds.size,
              syncedClients: totalSyncedClients,
              updatedClients: syncReport.updated,
              skippedClients: syncReport.skipped,
              latencyMs,
              syncDurationMs,
            },
          },
        });
      }

      this.logger.debug(`[DIAGNOSTIC] Sync Finished successfully`);

      return {
        success: true,
        version,
        mode,
        syncedInbounds: syncedLocalInboundIds.size,
        syncedClients: totalSyncedClients,
        dbClientCount,
        discrepancyMsg,
        syncDurationMs,
        updated: syncReport.updated,
        skipped: syncReport.skipped,
      };
    } catch (err: any) {
      this.logger.error(
        `[DIAGNOSTIC] Sync failed with exception: ${err.message}`,
        err.stack,
      );

      await this.prisma.panel.update({
        where: { id },
        data: { status: 'offline' },
      });

      await this.prisma.syncState.upsert({
        where: { panelId: id },
        create: {
          panelId: id,
          lastSync: new Date(),
          lastPolledAt: new Date(),
          wsConnected: false,
          status: 'failure',
          errorLogs: err.message,
        },
        update: {
          lastPolledAt: new Date(),
          wsConnected: false,
          status: 'failure',
          errorLogs: err.message,
        },
      });

      await this.prisma.auditLog.create({
        data: {
          action: 'PANEL_SYNC_FAILURE',
          entity: 'Panel',
          entityId: id,
          details: { error: err.message },
        },
      });

      throw new BadRequestException(`Sync failed: ${err.message}`);
    }
  }

  async restartXray(id: string) {
    const panel = await this.findOne(id);
    if (isExternalPanelType(panel.panelType)) {
      throw new BadRequestException('Xray restart is not supported on this panel');
    }
    const apiBaseUrl = resolvePanelApiBaseUrl(panel);
    try {
      const response = await axios.post(
        `${apiBaseUrl}/panel/api/server/restartXrayService`,
        {},
        {
          headers: {
            Authorization: panel.apiToken
              ? `Bearer ${panel.apiToken}`
              : undefined,
          },
          timeout: 5000,
        },
      );
      if (response.data && response.data.success) {
        return { ok: true, message: 'Xray restart issued successfully' };
      } else {
        throw new Error(response.data?.msg || 'Restart failed');
      }
    } catch (err: any) {
      throw new BadRequestException(`Xray restart failed: ${err.message}`);
    }
  }

  async logs(id: string) {
    const panel = await this.findOne(id);
    const logs = await this.prisma.auditLog.findMany({
      where: { entityId: id, entity: 'Panel' },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    // Format them for the frontend UI which expects a string array
    const lines = logs.map(
      (l) =>
        `[${l.createdAt.toISOString()}] [${l.action}] ${l.details ? JSON.stringify(l.details) : ''}`,
    );

    return {
      panel: panel.name,
      lines: lines.length > 0 ? lines : ['No internal logs available yet.'],
    };
  }

  private getHttpsAgent() {
    return PANEL_HTTPS_AGENT;
  }

  private updateQueues = new Map<string, Promise<any>>();

  async updateInboundFull(
    panelId: string,
    inboundPort: number,
    modifier: (inbound: any) => void,
  ) {
    const lockKey = `${panelId}:${inboundPort}`;
    const prev = this.updateQueues.get(lockKey) || Promise.resolve();

    const next = (async () => {
      try {
        await prev;
      } catch (e) {} // Wait for previous task regardless of its outcome
      return await this._doUpdateInboundFull(panelId, inboundPort, modifier);
    })();

    this.updateQueues.set(lockKey, next);

    next.finally(() => {
      if (this.updateQueues.get(lockKey) === next) {
        this.updateQueues.delete(lockKey);
      }
    });

    return next;
  }

  /** Move client/admin links from a ghost inbound onto the kept row, then delete the ghost. */
  private async mergeInboundInto(fromId: string, toId: string) {
    if (fromId === toId) return;

    const fromClientLinks = await this.prisma.clientInbound.findMany({
      where: { inboundId: fromId },
    });
    for (const link of fromClientLinks) {
      const exists = await this.prisma.clientInbound.findUnique({
        where: {
          clientId_inboundId: { clientId: link.clientId, inboundId: toId },
        },
      });
      if (!exists) {
        await this.prisma.clientInbound.create({
          data: { clientId: link.clientId, inboundId: toId },
        });
      }
    }

    const fromAdminLinks = await this.prisma.adminInbound.findMany({
      where: { inboundId: fromId },
    });
    for (const link of fromAdminLinks) {
      const exists = await this.prisma.adminInbound.findUnique({
        where: {
          adminId_inboundId: { adminId: link.adminId, inboundId: toId },
        },
      });
      if (!exists) {
        await this.prisma.adminInbound.create({
          data: { adminId: link.adminId, inboundId: toId },
        });
      }
    }

    await this.prisma.inbound.delete({ where: { id: fromId } });
    this.logger.log(
      `[SYNC] Merged ghost inbound ${fromId} into ${toId} (${fromClientLinks.length} client link(s), ${fromAdminLinks.length} admin link(s))`,
    );
  }

  private async _doUpdateInboundFull(
    panelId: string,
    inboundPort: number,
    modifier: (inbound: any) => void,
  ) {
    const panel = await this.findOne(panelId);
    const apiBaseUrl = resolvePanelApiBaseUrl(panel);
    const headers = {
      Authorization: panel.apiToken ? `Bearer ${panel.apiToken}` : undefined,
    };
    const httpsAgent = this.getHttpsAgent();

    const listRes = await axios.get(`${apiBaseUrl}/panel/api/inbounds/list`, {
      headers,
      httpsAgent,
      timeout: 5000,
    });
    if (!listRes.data || !listRes.data.success)
      throw new Error('Failed to list inbounds');
    const inboundList = listRes.data.obj || [];
    const inboundMeta = inboundList.find((i: any) => i.port === inboundPort);
    if (!inboundMeta)
      throw new Error(`Inbound with port ${inboundPort} not found on panel`);

    const getRes = await axios.get(
      `${apiBaseUrl}/panel/api/inbounds/get/${inboundMeta.id}`,
      { headers, httpsAgent, timeout: 5000 },
    );
    if (!getRes.data || !getRes.data.success)
      throw new Error('Failed to fetch full inbound data');
    const inbound = getRes.data.obj;

    modifier(inbound);

    if (typeof inbound.settings === 'object') {
      inbound.settings = JSON.stringify(inbound.settings);
    }
    if (typeof inbound.streamSettings === 'object') {
      inbound.streamSettings = JSON.stringify(inbound.streamSettings);
    }

    const updateRes = await axios.post(
      `${apiBaseUrl}/panel/api/inbounds/update/${inbound.id}`,
      inbound,
      { headers, httpsAgent, timeout: 5000 },
    );
    if (!updateRes.data || !updateRes.data.success)
      throw new Error(updateRes.data?.msg || 'Failed to update inbound');

    return updateRes.data;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // NATIVE CLIENT API LAYER
  // All methods below use /panel/api/clients/* endpoints exclusively.
  // updateInboundFull() is NOT called from any of these methods.
  //
  // ROOT CAUSE OF "Native updateClient failed 404" (now fixed):
  //   OLD: POST /panel/api/inbounds/updateClient/{UUID}   ← wrong path + wrong param
  //   NEW: POST /panel/api/clients/update/{email}         ← correct path + email param
  //
  // LIVE PROBE RESULTS (2026-06-24, ServerB1 v3.3.1):
  //   All /clients/* endpoints confirmed working.
  //   /clients/traffic/{email} returns success:true + obj:null for missing clients
  //   → use /clients/get/{email} success:false as delete sentinel instead.
  //   /clients/del/{email} returns success:false for non-existent (not idempotent)
  //   → treat CLIENT_NOT_FOUND as successful rollback.
  // ═══════════════════════════════════════════════════════════════════════════

  private async raceTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        promise,
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), ms);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private async getPanelHttpContext(panelId: string) {
    const panel = await this.findOne(panelId);
    const base = resolvePanelApiBaseUrl(panel);
    const headers = {
      Authorization: panel.apiToken ? `Bearer ${panel.apiToken}` : undefined,
    };
    const agent = this.getHttpsAgent();
    return { panel, base, headers, agent };
  }

  /**
   * Normalize a merged client object for POST /panel/api/clients/update/{email}.
   * Per docs/api342.json: GET returns ClientRecord (allowedIPs: string) but
   * update binds to Client (allowedIPs: string[]). Merging without conversion
   * causes Go json unmarshal errors on 3.4.2+ panels.
   */
  private normalizeClientUpdateBody(
    body: Record<string, any>,
  ): Record<string, any> {
    const normalized = { ...body };

    if (Object.prototype.hasOwnProperty.call(normalized, 'allowedIPs')) {
      const raw = normalized.allowedIPs;
      if (Array.isArray(raw)) {
        normalized.allowedIPs = raw.map((ip) => String(ip));
      } else if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (!trimmed) {
          normalized.allowedIPs = [];
        } else if (trimmed.startsWith('[')) {
          try {
            const parsed = JSON.parse(trimmed);
            normalized.allowedIPs = Array.isArray(parsed)
              ? parsed.map((ip) => String(ip))
              : [trimmed];
          } catch {
            normalized.allowedIPs = [trimmed];
          }
        } else if (trimmed.includes(',')) {
          normalized.allowedIPs = trimmed
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        } else {
          normalized.allowedIPs = [trimmed];
        }
      } else if (raw == null) {
        delete normalized.allowedIPs;
      } else {
        normalized.allowedIPs = [];
      }
    }

    // ClientRecord (GET response) carries a numeric row id and the uuid in a
    // separate field, but the update endpoint binds Client.id as the uuid
    // string — sending the numeric id back makes 3.4.2+ panels reject with
    // "cannot unmarshal number into Go struct field .id of type string".
    const uuidCandidate = String(normalized.uuid ?? '').trim();
    if (typeof normalized.id === 'number' || typeof normalized.id === 'bigint') {
      if (uuidCandidate) {
        normalized.id = uuidCandidate;
      } else {
        // Empty uuid: omit id so the panel keeps its stored credential field.
        delete normalized.id;
      }
    } else if (
      typeof normalized.id === 'string' &&
      /^\d+$/.test(normalized.id.trim()) &&
      uuidCandidate
    ) {
      // Some proxies stringify the numeric row id; still coerce to uuid.
      normalized.id = uuidCandidate;
    }

    // ClientRecord-only fields (api342) — not part of Client update schema
    delete normalized.uuid;
    delete normalized.createdAt;
    delete normalized.updatedAt;

    return syncXuiTrafficMirror(normalized);
  }

  /**
   * CREATE CLIENT on panel using native POST /panel/api/clients/add
   * Logs: method, full URL, payload, response, panel base URL, identifier used
   */
  async createClientOnPanel(
    panelId: string,
    numericInboundIds: number[],
    clientPayload: {
      email: string;
      totalGB?: number;
      expiryTime?: number;
      limitIp?: number;
      limitHwid?: number;
      tgId?: number;
      enable?: boolean;
      flow?: string;
      subId?: string;
      comment?: string;
      reset?: number;
      resetMax?: number;
      trafficReset?: string;
      trafficResetDay?: number;
      /** Client uuid (Xray "id"); omitting it makes 3x-ui mint one and breaks uuid verification. */
      id?: string;
    },
    adminId?: string,
  ): Promise<PanelApiResult> {
    const { panel, base, headers, agent } =
      await this.getPanelHttpContext(panelId);
    const endpoint = `${base}/panel/api/clients/add`;
    const body = { client: clientPayload, inboundIds: numericInboundIds };
    const startMs = Date.now();

    if (!clientPayload.id) {
      // Without id (uuid) the panel mints its own and post-create uuid
      // verification will fail — surface the caller bug here, not as a
      // cryptic rollback later.
      this.logger.warn(
        `[CREATE_CLIENT] email=${clientPayload.email} payload has no id (uuid); ` +
          `panel will generate one and strict verification will mismatch`,
      );
    }

    this.logger.log(
      `[CREATE_CLIENT] PANEL_BASE=${base} METHOD=POST URL=${endpoint} ` +
        `IDENTIFIER=email:"${clientPayload.email}" ` +
        `INBOUND_IDS=${JSON.stringify(numericInboundIds)} ` +
        `PAYLOAD_SIZE=${JSON.stringify(body).length}B`,
    );

    try {
      const res = await this.retryRequest(
        () =>
          axios.post(endpoint, body, {
            headers: { ...headers, 'Content-Type': 'application/json' },
            httpsAgent: agent,
            timeout: PANEL_REQUEST_TIMEOUT_MS,
          }),
        `CREATE_CLIENT email=${clientPayload.email}`,
      );

      const durationMs = Date.now() - startMs;
      const ok = res.data?.success === true;

      this.logger.log(
        `[CREATE_CLIENT] RESPONSE HTTP=${res.status} success=${ok} ` +
          `msg="${res.data?.msg || ''}" duration=${durationMs}ms`,
      );

      await this.logProvisioningEvent({
        operation: 'CREATE_CLIENT',
        adminId,
        panelId,
        panelName: panel.name,
        email: clientPayload.email,
        endpoint,
        requestSizeBytes: JSON.stringify(body).length,
        httpStatus: res.status,
        durationMs,
        success: ok,
        errorCode: ok ? undefined : 'PANEL_ERROR',
        errorMessage: ok ? undefined : res.data?.msg,
      });

      if (!ok) {
        const panelMsg: string = res.data?.msg || '';
        const lower = panelMsg.toLowerCase();
        let code: ProvisioningErrorCode = 'PANEL_ERROR';
        if (
          lower.includes('email') &&
          (lower.includes('exist') ||
            lower.includes('duplicate') ||
            lower.includes('already') ||
            lower.includes('required'))
        )
          code = 'DUPLICATE_EMAIL';
        else if (lower.includes('uuid') && lower.includes('exist'))
          code = 'DUPLICATE_UUID';
        else if (
          lower.includes('record not found') ||
          lower.includes('inbound')
        )
          code = 'INBOUND_NOT_FOUND';
        return {
          success: false,
          error: {
            code,
            message: panelMsg,
            httpStatus: res.status,
            panelMessage: panelMsg,
            endpoint,
            durationMs,
          },
        };
      }
      return { success: true, data: res.data };
    } catch (err: any) {
      const apiError = this.classifyError(err, endpoint, startMs);
      this.logger.error(
        `[CREATE_CLIENT] FAILED email=${clientPayload.email} error=${apiError.code}: ${apiError.message}`,
      );
      await this.logProvisioningEvent({
        operation: 'CREATE_CLIENT',
        adminId,
        panelId,
        panelName: panel.name,
        email: clientPayload.email,
        endpoint,
        requestSizeBytes: JSON.stringify(body).length,
        durationMs: apiError.durationMs,
        success: false,
        errorCode: apiError.code,
        errorMessage: apiError.message,
      });
      return { success: false, error: apiError };
    }
  }

  /**
   * BULK CREATE via POST /panel/api/clients/bulkCreate
   * Body: JSON array of { client, inboundIds } — same shape as /clients/add.
   * Per docs/api342.json and api331.json.
   */
  async bulkCreateClientsOnPanel(
    panelId: string,
    items: Array<{ client: Record<string, any>; inboundIds: number[] }>,
    adminId?: string,
  ): Promise<PanelApiResult> {
    const { panel, base, headers, agent } =
      await this.getPanelHttpContext(panelId);
    const endpoint = `${base}/panel/api/clients/bulkCreate`;
    const startMs = Date.now();

    this.logger.log(
      `[BULK_CREATE] PANEL_BASE=${base} METHOD=POST URL=${endpoint} COUNT=${items.length}`,
    );

    try {
      const res = await this.retryRequest(
        () =>
          axios.post(endpoint, items, {
            headers: { ...headers, 'Content-Type': 'application/json' },
            httpsAgent: agent,
            timeout: Math.max(
              PANEL_REQUEST_TIMEOUT_MS,
              PANEL_REQUEST_TIMEOUT_MS * Math.ceil(items.length / 25),
            ),
          }),
        `BULK_CREATE count=${items.length}`,
      );

      const durationMs = Date.now() - startMs;
      const ok = res.data?.success === true;

      await this.logProvisioningEvent({
        operation: 'CREATE_CLIENT',
        adminId,
        panelId,
        panelName: panel.name,
        email: `bulk:${items.length}`,
        endpoint,
        requestSizeBytes: JSON.stringify(items).length,
        httpStatus: res.status,
        durationMs,
        success: ok,
        errorCode: ok ? undefined : 'PANEL_ERROR',
        errorMessage: ok ? undefined : res.data?.msg,
      });

      if (!ok) {
        return {
          success: false,
          error: {
            code: 'PANEL_ERROR',
            message: res.data?.msg || 'Bulk create failed',
            httpStatus: res.status,
            panelMessage: res.data?.msg,
            endpoint,
            durationMs,
          },
        };
      }

      return { success: true, data: res.data?.obj ?? res.data };
    } catch (err: any) {
      const apiError = this.classifyError(err, endpoint, startMs);
      return { success: false, error: apiError };
    }
  }

  /**
   * BULK ADJUST via POST /panel/api/clients/bulkAdjust
   * Shifts expiry and/or traffic quota for many clients in one call.
   */
  async bulkAdjustClientsOnPanel(
    panelId: string,
    body: {
      emails: string[];
      addDays?: number;
      addBytes?: number;
      flow?: string;
      /** 3.8.0+: max registered devices; 0 = unlimited. */
      limitHwid?: number;
    },
    adminId?: string,
  ): Promise<PanelApiResult> {
    const { panel, base, headers, agent } =
      await this.getPanelHttpContext(panelId);
    const endpoint = `${base}/panel/api/clients/bulkAdjust`;
    const startMs = Date.now();

    try {
      const res = await this.retryRequest(
        () =>
          axios.post(endpoint, body, {
            headers: { ...headers, 'Content-Type': 'application/json' },
            httpsAgent: agent,
            timeout: PANEL_REQUEST_TIMEOUT_MS,
          }),
        `BULK_ADJUST emails=${body.emails.length}`,
      );

      const durationMs = Date.now() - startMs;
      const ok = res.data?.success === true;

      if (!ok) {
        return {
          success: false,
          error: {
            code: 'PANEL_ERROR',
            message: res.data?.msg || 'Bulk adjust failed',
            httpStatus: res.status,
            endpoint,
            durationMs,
          },
        };
      }

      return { success: true, data: res.data?.obj ?? res.data };
    } catch (err: any) {
      return { success: false, error: this.classifyError(err, endpoint, startMs) };
    }
  }

  /**
   * BULK DELETE via POST /panel/api/clients/bulkDel
   * Body: { emails: string[], keepTraffic?: boolean } — per docs/api350.json.
   * The panel processes the list sequentially and reports per-email failures in
   * `obj.skipped`, so a successful response can still contain skipped emails.
   */
  async bulkDeleteClientsOnPanel(
    panelId: string,
    emails: string[],
    opts?: { keepTraffic?: boolean },
    adminId?: string,
  ): Promise<PanelApiResult> {
    const { panel, base, headers, agent } =
      await this.getPanelHttpContext(panelId);
    const endpoint = `${base}/panel/api/clients/bulkDel`;
    const startMs = Date.now();

    this.logger.log(
      `[BULK_DELETE] PANEL_BASE=${base} METHOD=POST URL=${endpoint} COUNT=${emails.length}`,
    );

    try {
      const res = await this.retryRequest(
        () =>
          axios.post(
            endpoint,
            { emails, keepTraffic: opts?.keepTraffic === true },
            {
              headers: { ...headers, 'Content-Type': 'application/json' },
              httpsAgent: agent,
              timeout: Math.max(
                PANEL_REQUEST_TIMEOUT_MS,
                PANEL_REQUEST_TIMEOUT_MS * Math.ceil(emails.length / 25),
              ),
            },
          ),
        `BULK_DELETE emails=${emails.length}`,
      );

      const durationMs = Date.now() - startMs;
      const ok = res.data?.success === true;
      const obj = res.data?.obj ?? {};

      this.logger.log(
        `[BULK_DELETE] RESPONSE HTTP=${res.status} success=${res.data?.success} ` +
          `deleted=${obj?.deleted ?? 0} skipped=${obj?.skipped?.length ?? 0} duration=${durationMs}ms`,
      );

      await this.logProvisioningEvent({
        operation: 'DELETE_CLIENT',
        adminId,
        panelId,
        panelName: panel.name,
        email: `bulk:${emails.length}`,
        endpoint,
        requestSizeBytes: JSON.stringify(emails).length,
        httpStatus: res.status,
        durationMs,
        success: ok,
        errorCode: ok ? undefined : 'PANEL_ERROR',
        errorMessage: ok ? undefined : res.data?.msg,
      });

      if (!ok) {
        return {
          success: false,
          error: {
            code: 'PANEL_ERROR',
            message: res.data?.msg || 'Bulk delete failed',
            httpStatus: res.status,
            panelMessage: res.data?.msg,
            endpoint,
            durationMs,
          },
        };
      }

      return { success: true, data: obj };
    } catch (err: any) {
      const apiError = this.classifyError(err, endpoint, startMs);
      this.logger.error(
        `[BULK_DELETE] FAILED count=${emails.length} error=${apiError.code}: ${apiError.message}`,
      );
      await this.logProvisioningEvent({
        operation: 'DELETE_CLIENT',
        adminId,
        panelId,
        panelName: panel.name,
        email: `bulk:${emails.length}`,
        endpoint,
        durationMs: apiError.durationMs,
        success: false,
        errorCode: apiError.code,
        errorMessage: apiError.message,
      });
      return { success: false, error: apiError };
    }
  }

  /**
   * BULK RESET TRAFFIC via POST /panel/api/clients/bulkResetTraffic
   */
  async bulkResetTrafficOnPanel(
    panelId: string,
    emails: string[],
    adminId?: string,
  ): Promise<PanelApiResult> {
    const { panel, base, headers, agent } =
      await this.getPanelHttpContext(panelId);
    const endpoint = `${base}/panel/api/clients/bulkResetTraffic`;
    const startMs = Date.now();

    try {
      const res = await this.retryRequest(
        () =>
          axios.post(endpoint, { emails }, {
            headers: { ...headers, 'Content-Type': 'application/json' },
            httpsAgent: agent,
            timeout: PANEL_REQUEST_TIMEOUT_MS,
          }),
        `BULK_RESET_TRAFFIC emails=${emails.length}`,
      );

      const durationMs = Date.now() - startMs;
      const ok = res.data?.success === true;

      if (!ok) {
        return {
          success: false,
          error: {
            code: 'PANEL_ERROR',
            message: res.data?.msg || 'Bulk reset traffic failed',
            httpStatus: res.status,
            endpoint,
            durationMs,
          },
        };
      }

      return { success: true, data: res.data?.obj ?? res.data };
    } catch (err: any) {
      return { success: false, error: this.classifyError(err, endpoint, startMs) };
    }
  }

  /**
   * UPDATE CLIENT on panel using native POST /panel/api/clients/update/{email}
   * Identifier: EMAIL (not UUID)
   * Content-Type: application/json (not form-encoded)
   */
  async updateClientOnPanel(
    panelId: string,
    email: string,
    clientPayload: Record<string, any>,
    adminId?: string,
  ): Promise<PanelApiResult> {
    const { panel, base, headers, agent } =
      await this.getPanelHttpContext(panelId);

    // 1. Fetch existing full client to avoid overwriting password/security/etc with empty values
    const getEndpoint = `${base}/panel/api/clients/get/${encodeURIComponent(email)}`;
    const startMs = Date.now();
    let existingClientObj: any = {};
    try {
      const getRes = await this.retryRequest(
        () =>
          axios.get(getEndpoint, {
            headers,
            httpsAgent: agent,
            timeout: PANEL_REQUEST_TIMEOUT_MS,
          }),
        `GET_CLIENT email=${email}`,
      );
      if (getRes.data?.success && getRes.data?.obj != null) {
        const parsed = this.parseClientGetObj(getRes.data.obj);
        if (parsed.client) {
          existingClientObj = parsed.client;
        } else {
          return {
            success: false,
            error: {
              code: 'CLIENT_NOT_FOUND',
              message: getRes.data?.msg || 'Client not found',
              httpStatus: getRes.status,
              endpoint: getEndpoint,
              durationMs: 0,
            },
          };
        }
      } else {
        return {
          success: false,
          error: {
            code: 'CLIENT_NOT_FOUND',
            message: getRes.data?.msg || 'Client not found',
            httpStatus: getRes.status,
            endpoint: getEndpoint,
            durationMs: 0,
          },
        };
      }
    } catch (err: any) {
      const apiError = this.classifyError(err, getEndpoint, startMs);
      return { success: false, error: apiError };
    }

    const endpoint = `${base}/panel/api/clients/update/${encodeURIComponent(email)}`;
    // Build the update body: merge existing client fields with new payload.
    // Ensure we do NOT send inboundIds to this endpoint as per 3.3.1 API.
    // The URL names the current client; an email in the payload renames it.
    const body = this.normalizeClientUpdateBody({
      ...existingClientObj,
      ...clientPayload,
      email: clientUpdateEmail(email, clientPayload.email),
    });
    delete body.inboundIds;

    this.logger.log(
      `[UPDATE_CLIENT] PANEL_BASE=${base} METHOD=POST URL=${endpoint} ` +
        `IDENTIFIER=email:"${email}" ` +
        `totalGB=${body.totalGB} enable=${body.enable} ` +
        `PAYLOAD_SIZE=${JSON.stringify(body).length}B`,
    );

    try {
      const res = await this.retryRequest(
        () =>
          axios.post(endpoint, body, {
            headers: { ...headers, 'Content-Type': 'application/json' },
            httpsAgent: agent,
            timeout: PANEL_REQUEST_TIMEOUT_MS,
          }),
        `UPDATE_CLIENT email=${email}`,
      );

      const durationMs = Date.now() - startMs;
      const ok = res.data?.success === true;

      this.logger.log(
        `[UPDATE_CLIENT] RESPONSE HTTP=${res.status} success=${ok} ` +
          `msg="${res.data?.msg || ''}" duration=${durationMs}ms`,
      );

      await this.logProvisioningEvent({
        operation: 'UPDATE_CLIENT',
        adminId,
        panelId,
        panelName: panel.name,
        email,
        endpoint,
        requestSizeBytes: JSON.stringify(body).length,
        httpStatus: res.status,
        durationMs,
        success: ok,
        errorCode: ok ? undefined : 'PANEL_ERROR',
        errorMessage: ok ? undefined : res.data?.msg,
      });

      if (!ok) {
        const panelMsg: string = res.data?.msg || '';
        const lower = panelMsg.toLowerCase();
        const isNotFound =
          lower.includes('record not found') || lower.includes('not found');

        // CLIENT_NOT_FOUND on UPDATE is a real error — the client was unexpectedly missing.
        // Do NOT treat it as success. Only deleteClientOnPanel() treats not-found as idempotent.
        const code: ProvisioningErrorCode = isNotFound
          ? 'CLIENT_NOT_FOUND'
          : 'PANEL_ERROR';
        this.logger.warn(
          `[UPDATE_CLIENT] Client ${email} update failed: ${panelMsg} (code=${code})`,
        );
        this.markPanelUpdateFailure(panelId, email);
        return {
          success: false,
          error: {
            code,
            message: panelMsg,
            httpStatus: res.status,
            panelMessage: panelMsg,
            endpoint,
            durationMs,
          },
        };
      }
      this.clearPanelUpdateFailure(panelId, email);
      return { success: true, data: res.data };
    } catch (err: any) {
      const apiError = this.classifyError(err, endpoint, startMs);
      this.logger.error(
        `[UPDATE_CLIENT] FAILED email=${email} error=${apiError.code}: ${apiError.message}`,
      );
      this.markPanelUpdateFailure(panelId, email);
      await this.logProvisioningEvent({
        operation: 'UPDATE_CLIENT',
        adminId,
        panelId,
        panelName: panel.name,
        email,
        endpoint,
        durationMs: apiError.durationMs,
        success: false,
        errorCode: apiError.code,
        errorMessage: apiError.message,
      });
      return { success: false, error: apiError };
    }
  }

  async attachInboundsToClient(
    panelId: string,
    email: string,
    inboundIds: number[],
    adminId?: string,
  ): Promise<PanelApiResult> {
    const { panel, base, headers, agent } =
      await this.getPanelHttpContext(panelId);
    const endpoint = `${base}/panel/api/clients/${encodeURIComponent(email)}/attach`;
    const body = { inboundIds };
    const startMs = Date.now();

    this.logger.log(
      `[ATTACH_INBOUNDS] PANEL_BASE=${base} METHOD=POST URL=${endpoint} IDENTIFIER=email:"${email}" INBOUND_IDS=[${inboundIds.join(',')}]`,
    );

    try {
      const res = await this.retryRequest(
        () =>
          axios.post(endpoint, body, {
            headers: { ...headers, 'Content-Type': 'application/json' },
            httpsAgent: agent,
            timeout: PANEL_REQUEST_TIMEOUT_MS,
          }),
        `ATTACH_INBOUNDS email=${email}`,
      );

      const durationMs = Date.now() - startMs;
      const ok = res.data?.success === true;

      this.logger.log(
        `[ATTACH_INBOUNDS] RESPONSE HTTP=${res.status} success=${ok} msg="${res.data?.msg || ''}" duration=${durationMs}ms`,
      );

      if (!ok) {
        return {
          success: false,
          error: {
            code: 'PANEL_ERROR',
            message: res.data?.msg || '',
            httpStatus: res.status,
            panelMessage: res.data?.msg,
            endpoint,
            durationMs,
          },
        };
      }
      return { success: true, data: res.data };
    } catch (err: any) {
      const apiError = this.classifyError(err, endpoint, startMs);
      this.logger.error(
        `[ATTACH_INBOUNDS] FAILED email=${email} error=${apiError.code}: ${apiError.message}`,
      );
      return { success: false, error: apiError };
    }
  }

  async detachInboundsFromClient(
    panelId: string,
    email: string,
    inboundIds: number[],
    adminId?: string,
  ): Promise<PanelApiResult> {
    const { panel, base, headers, agent } =
      await this.getPanelHttpContext(panelId);
    const endpoint = `${base}/panel/api/clients/${encodeURIComponent(email)}/detach`;
    const body = { inboundIds };
    const startMs = Date.now();

    this.logger.log(
      `[DETACH_INBOUNDS] PANEL_BASE=${base} METHOD=POST URL=${endpoint} IDENTIFIER=email:"${email}" INBOUND_IDS=[${inboundIds.join(',')}]`,
    );

    try {
      const res = await this.retryRequest(
        () =>
          axios.post(endpoint, body, {
            headers: { ...headers, 'Content-Type': 'application/json' },
            httpsAgent: agent,
            timeout: PANEL_REQUEST_TIMEOUT_MS,
          }),
        `DETACH_INBOUNDS email=${email}`,
      );

      const durationMs = Date.now() - startMs;
      const ok = res.data?.success === true;

      this.logger.log(
        `[DETACH_INBOUNDS] RESPONSE HTTP=${res.status} success=${ok} msg="${res.data?.msg || ''}" duration=${durationMs}ms`,
      );

      if (!ok) {
        return {
          success: false,
          error: {
            code: 'PANEL_ERROR',
            message: res.data?.msg || '',
            httpStatus: res.status,
            panelMessage: res.data?.msg,
            endpoint,
            durationMs,
          },
        };
      }
      return { success: true, data: res.data };
    } catch (err: any) {
      const apiError = this.classifyError(err, endpoint, startMs);
      this.logger.error(
        `[DETACH_INBOUNDS] FAILED email=${email} error=${apiError.code}: ${apiError.message}`,
      );
      return { success: false, error: apiError };
    }
  }

  /**
   * DELETE CLIENT on panel using native POST /panel/api/clients/del/{email}
   * Identifier: EMAIL (not UUID)
   * NOT idempotent: returns success:false if client not found.
   * Treat CLIENT_NOT_FOUND as a successful rollback (client was never there).
   */
  async deleteClientOnPanel(
    panelId: string,
    email: string,
    adminId?: string,
    isRollback = false,
  ): Promise<PanelApiResult> {
    const { panel, base, headers, agent } =
      await this.getPanelHttpContext(panelId);
    const endpoint = `${base}/panel/api/clients/del/${encodeURIComponent(email)}`;
    const startMs = Date.now();

    this.logger.log(
      `[DELETE_CLIENT] PANEL_BASE=${base} METHOD=POST URL=${endpoint} ` +
        `IDENTIFIER=email:"${email}" isRollback=${isRollback}`,
    );

    try {
      const res = await this.retryRequest(
        () =>
          axios.post(
            endpoint,
            {},
            {
              headers: { ...headers, 'Content-Type': 'application/json' },
              httpsAgent: agent,
              timeout: PANEL_REQUEST_TIMEOUT_MS,
            },
          ),
        `DELETE_CLIENT email=${email}`,
      );

      const durationMs = Date.now() - startMs;
      const panelMsg: string = res.data?.msg || '';
      const lower = panelMsg.toLowerCase();
      const notFound = lower.includes('not found');
      const ok = res.data?.success === true || notFound;

      this.logger.log(
        `[DELETE_CLIENT] RESPONSE HTTP=${res.status} success=${res.data?.success} ` +
          `msg="${panelMsg}" notFound=${notFound} effectiveOk=${ok} duration=${durationMs}ms`,
      );

      await this.logProvisioningEvent({
        operation: 'DELETE_CLIENT',
        adminId,
        panelId,
        panelName: panel.name,
        email,
        endpoint,
        httpStatus: res.status,
        durationMs,
        success: ok,
        errorCode:
          !ok && notFound
            ? 'CLIENT_NOT_FOUND'
            : !ok
              ? 'PANEL_ERROR'
              : undefined,
        errorMessage: ok ? undefined : panelMsg,
      });

      if (!ok) {
        const code: ProvisioningErrorCode = notFound
          ? 'CLIENT_NOT_FOUND'
          : 'PANEL_ERROR';
        return {
          success: false,
          error: {
            code,
            message: panelMsg,
            httpStatus: res.status,
            panelMessage: panelMsg,
            endpoint,
            durationMs,
          },
        };
      }
      return { success: true, data: res.data };
    } catch (err: any) {
      const apiError = this.classifyError(err, endpoint, startMs);
      this.logger.error(
        `[DELETE_CLIENT] FAILED email=${email} error=${apiError.code}: ${apiError.message}`,
      );
      await this.logProvisioningEvent({
        operation: 'DELETE_CLIENT',
        adminId,
        panelId,
        panelName: panel.name,
        email,
        endpoint,
        durationMs: apiError.durationMs,
        success: false,
        errorCode: apiError.code,
        errorMessage: apiError.message,
      });
      return { success: false, error: apiError };
    }
  }

  /**
   * Protocol share URLs for a client via authenticated panel API.
   * Used when the public /sub/ host is unreachable from HMPanel.
   * `subLinks/{subId}` is the same result set as the native sub feed, so it
   * wins; `links/{email}` fans out over every managed host / external proxy
   * (3x-ui "Copy URL") and can carry a different transport/host.
   */
  async getClientProtocolLinks(
    panelId: string,
    opts: { email?: string; subId?: string | null },
  ): Promise<string[]> {
    const email = String(opts.email || '').trim();
    const subId = String(opts.subId || '').trim();
    if (!email && !subId) return [];

    const { base, headers, agent } = await this.getPanelHttpContext(panelId);
    const endpoints: string[] = [];
    if (subId) {
      endpoints.push(
        `${base}/panel/api/clients/subLinks/${encodeURIComponent(subId)}`,
      );
    }
    if (email) {
      endpoints.push(
        `${base}/panel/api/clients/links/${encodeURIComponent(email)}`,
      );
    }

    const extractLinks = (obj: any): string[] => {
      const rows = Array.isArray(obj)
        ? obj
        : Array.isArray(obj?.links)
          ? obj.links
          : Array.isArray(obj?.urls)
            ? obj.urls
            : [];
      return rows
        .map((l: any) => String(l || '').trim())
        .filter((l: string) => /^[a-z0-9+.-]+:\/\//i.test(l));
    };

    for (const endpoint of endpoints) {
      try {
        const res = await axios.get(endpoint, {
          headers,
          httpsAgent: agent,
          timeout: PANEL_REQUEST_TIMEOUT_MS,
        });
        if (res.data?.success) {
          const links = extractLinks(res.data.obj);
          if (links.length > 0) {
            this.logger.log(
              `[CLIENT_LINKS] ${endpoint} → ${links.length} URI(s)`,
            );
            return links;
          }
          this.logger.warn(
            `[CLIENT_LINKS] ${endpoint} success but empty obj`,
          );
        } else {
          this.logger.warn(
            `[CLIENT_LINKS] ${endpoint} success=${res.data?.success} msg=${res.data?.msg || ''}`,
          );
        }
      } catch (err: any) {
        this.logger.warn(
          `[CLIENT_LINKS] ${endpoint} failed: ${err.message}`,
        );
      }
    }
    return [];
  }

  /**
   * Live up/down for one client from the panel, without the verbose verify logs.
   * Used by PAYG volume metering (every 10s / hourly). Keep timeout short so a
   * slow panel cannot stall the whole tick.
   */
  async getClientTrafficBytes(
    panelId: string,
    email: string,
    opts?: { timeoutMs?: number },
  ): Promise<{ up: bigint; down: bigint } | null> {
    const trimmed = String(email || '').trim();
    if (!panelId || !trimmed) return null;
    const timeout = Math.max(1000, Math.min(8_000, Number(opts?.timeoutMs) || 4_000));
    try {
      const { panel, base, headers, agent } = await this.getPanelHttpContext(panelId);
      if (isExternalPanelType(panel.panelType)) {
        const driver = this.panelDrivers.get(panel.panelType);
        if (!driver?.getClient) return null;
        if (!(await this.panelGate.canOperate(panel))) return null;
        const snap = await this.raceTimeout(driver.getClient(panelId, trimmed), timeout);
        if (!snap) return null;
        return { up: snap.up ?? 0n, down: snap.down ?? 0n };
      }
      const encoded = encodeURIComponent(trimmed);
      // /clients/traffic/{email} returns the ClientTraffic row (real up/down).
      // /clients/get/{email} returns the client config record, which has no
      // counters on 3.x. Reading it as 0/0 wiped PAYG usage, so it is only a
      // fallback, and only when it actually carries counters.
      try {
        const res = await axios.get(
          `${base}/panel/api/clients/traffic/${encoded}`,
          { headers, httpsAgent: agent, timeout },
        );
        if (res.data?.success === true) {
          const counters = readTrafficCounters(res.data.obj);
          if (counters) return counters;
        }
      } catch {
        /* try /clients/get */
      }
      const res = await axios.get(`${base}/panel/api/clients/get/${encoded}`, {
        headers,
        httpsAgent: agent,
        timeout,
      });
      if (res.data?.success !== true || res.data?.obj == null) return null;
      const obj = res.data.obj;
      const client = this.parseClientGetObj(obj).client;
      return (
        readTrafficCounters(client?.traffic) ||
        readTrafficCounters(obj?.traffic) ||
        readTrafficCounters(client)
      );
    } catch {
      return null;
    }
  }

  /**
   * Cheap online-email list for one panel. Returns [] when nobody is online,
   * null when the panel did not answer or has no cheap onlines API — callers
   * must not fall back to a full inbound dump on the 10s PAYG path.
   */
  async getOnlineClientEmails(panelId: string): Promise<string[] | null> {
    if (!panelId) return null;
    try {
      const panel = await this.prisma.panel.findUnique({
        where: { id: panelId },
        select: { panelType: true },
      });
      if (panel && isExternalPanelType(panel.panelType)) {
        // Native getOnlines lists every user. Too expensive for a 10s tick.
        return null;
      }
      const { base, headers, agent } = await this.getPanelHttpContext(panelId);
      for (const path of [
        '/panel/api/clients/onlines',
        '/panel/api/inbounds/onlines',
      ]) {
        try {
          const res = await axios.post(
            `${base}${path}`,
            {},
            { headers, httpsAgent: agent, timeout: 4_000 },
          );
          if (res.data?.success) {
            return extractOnlineEmails(res.data.obj ?? res.data);
          }
        } catch {
          /* try next path */
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Host endpoints from 3x-ui (Hosts page). Remarks here are the names
   * that should appear on subscription configs — not the client email.
   */
  async getPanelHostEndpoints(panelId: string): Promise<
    Array<{
      address?: string | null;
      hosts?: unknown;
      port?: number | null;
      remark?: string | null;
      inboundId?: number | null;
      isDisabled?: boolean;
    }>
  > {
    try {
      const { base, headers, agent } = await this.getPanelHttpContext(panelId);
      const endpoints = [
        `${base}/panel/api/hosts/list`,
        `${base}/panel/api/inbounds/hosts`,
      ];
      for (const endpoint of endpoints) {
        try {
          const res = await axios.get(endpoint, {
            headers,
            httpsAgent: agent,
            timeout: PANEL_REQUEST_TIMEOUT_MS,
          });
          if (!res.data?.success) continue;
          const rows = Array.isArray(res.data.obj)
            ? res.data.obj
            : Array.isArray(res.data.obj?.hosts)
              ? res.data.obj.hosts
              : Array.isArray(res.data.obj?.list)
                ? res.data.obj.list
                : [];
          if (rows.length) {
            this.logger.log(
              `[HOSTS] ${endpoint} → ${rows.length} host row(s)`,
            );
            return this.flattenHostEndpointRows(rows);
          }
        } catch (err: any) {
          this.logger.debug(
            `[HOSTS] ${endpoint} failed: ${err.message}`,
          );
        }
      }
    } catch (err: any) {
      this.logger.warn(`[HOSTS] panel=${panelId} ${err.message}`);
    }
    return [];
  }

  private flattenHostEndpointRows(rows: any[]): any[] {
    const out: any[] = [];
    for (const row of rows || []) {
      if (!row || typeof row !== 'object') continue;
      if (
        Array.isArray(row.hosts) &&
        row.hosts.length &&
        typeof row.hosts[0] === 'string'
      ) {
        for (const addr of row.hosts) {
          out.push({ ...row, address: addr });
        }
        continue;
      }
      if (
        Array.isArray(row.hosts) &&
        row.hosts.length &&
        typeof row.hosts[0] === 'object'
      ) {
        out.push(...this.flattenHostEndpointRows(row.hosts));
        continue;
      }
      out.push(row);
    }
    return out;
  }

  async getPanelHostsByInbound(
    panelId: string,
    inboundId: number,
  ): Promise<
    Array<{
      address?: string | null;
      hosts?: unknown;
      port?: number | null;
      remark?: string | null;
      inboundId?: number | null;
      isDisabled?: boolean;
    }>
  > {
    if (!inboundId) return [];
    try {
      const { base, headers, agent } = await this.getPanelHttpContext(panelId);
      const endpoint = `${base}/panel/api/hosts/byInbound/${inboundId}`;
      const res = await axios.get(endpoint, {
        headers,
        httpsAgent: agent,
        timeout: PANEL_REQUEST_TIMEOUT_MS,
      });
      if (!res.data?.success) return [];
      const rows = Array.isArray(res.data.obj) ? res.data.obj : [];
      return this.flattenHostEndpointRows(rows);
    } catch {
      return [];
    }
  }

  /**
   * VERIFY CLIENT EXISTS using GET /panel/api/clients/get/{email}
   * Returns { exists: true, data } when found.
   * Returns { exists: false } when success:false (record not found).
   * This is the authoritative existence check — do NOT use /traffic/{email}.
   */
  async verifyClientExists(
    panelId: string,
    email: string,
    adminId?: string,
  ): Promise<{
    exists: boolean;
    data?: any;
    error?: string;
    inboundIds?: number[];
  }> {
    const { panel, base, headers, agent } =
      await this.getPanelHttpContext(panelId);
    const endpoint = `${base}/panel/api/clients/get/${encodeURIComponent(email)}`;
    const startMs = Date.now();

    this.logger.log(
      `[VERIFY_CLIENT] PANEL_BASE=${base} METHOD=GET URL=${endpoint} ` +
        `IDENTIFIER=email:"${email}"`,
    );

    try {
      const res = await axios.get(endpoint, {
        headers,
        httpsAgent: agent,
        timeout: PANEL_REQUEST_TIMEOUT_MS,
      });
      const durationMs = Date.now() - startMs;
      const exists = res.data?.success === true && res.data?.obj !== null;
      const parsed = exists
        ? this.parseClientGetObj(res.data.obj)
        : { client: null, inboundIds: [] as number[] };
      const inboundIds = parsed.inboundIds;

      this.logger.log(
        `[VERIFY_CLIENT] RESPONSE HTTP=${res.status} success=${res.data?.success} ` +
          `obj=${res.data?.obj !== null ? 'present' : 'null'} exists=${exists} ` +
          `inboundIds=[${inboundIds.join(',')}] duration=${durationMs}ms`,
      );

      await this.logProvisioningEvent({
        operation: 'VERIFY_CLIENT',
        adminId,
        panelId,
        panelName: panel.name,
        email,
        endpoint,
        httpStatus: res.status,
        durationMs,
        success: exists,
        verificationResult: exists,
        errorCode: exists ? undefined : 'VERIFICATION_FAILED',
        errorMessage: exists
          ? undefined
          : res.data?.msg || 'Client not found on panel',
      });

      return {
        exists: exists && !!parsed.client,
        data: exists
          ? { ...res.data.obj, client: parsed.client, inboundIds }
          : undefined,
        inboundIds,
      };
    } catch (err: any) {
      const durationMs = Date.now() - startMs;
      this.logger.error(
        `[VERIFY_CLIENT] ERROR email=${email} err=${err.message}`,
      );
      return { exists: false, error: err.message, inboundIds: [] };
    }
  }

  /**
   * VERIFY CLIENT IS MISSING (post-delete check) using GET /panel/api/clients/get/{email}
   * Returns true  when client is confirmed absent (success:false from panel).
   * Returns false when client still exists.
   *
   * IMPORTANT: /clients/traffic/{email} returns success:true + obj:null for missing
   * clients (confirmed in live probe). Do NOT use it as a delete sentinel.
   */
  async verifyClientMissing(
    panelId: string,
    email: string,
    adminId?: string,
  ): Promise<boolean> {
    const result = await this.verifyClientExists(panelId, email, adminId);
    return !result.exists;
  }

  /**
   * Post-update verification: panel quota/enable must match expected values
   * before local DB debits or sync accepts panel state.
   */
  async verifyClientPanelState(
    panelId: string,
    email: string,
    expected: { totalBytes?: bigint; enable?: boolean },
    adminId?: string,
  ): Promise<{ verified: boolean; message?: string }> {
    const check = await this.verifyClientExists(panelId, email, adminId);
    if (!check.exists || !check.data) {
      return {
        verified: false,
        message: `Client "${email}" not found on panel after update.`,
      };
    }

    const clientObj = check.data.client ?? check.data;
    const panelTotal = BigInt(
      Math.round(Number(clientObj.totalGB ?? clientObj.total ?? 0)),
    );

    if (expected.totalBytes !== undefined) {
      const tolerance = 1024n;
      const diff =
        panelTotal > expected.totalBytes
          ? panelTotal - expected.totalBytes
          : expected.totalBytes - panelTotal;
      if (diff > tolerance) {
        return {
          verified: false,
          message:
            `Panel total mismatch for ${email}. ` +
            `Expected ${expected.totalBytes} bytes but panel has ${panelTotal}.`,
        };
      }
    }

    if (
      expected.enable !== undefined &&
      Boolean(clientObj.enable) !== expected.enable
    ) {
      return {
        verified: false,
        message:
          `Panel enable mismatch for ${email}. ` +
          `Expected ${expected.enable} but panel has ${clientObj.enable}.`,
      };
    }

    return { verified: true };
  }

  /**
   * RESET CLIENT TRAFFIC using native POST /panel/api/clients/resetTraffic/{email}
   * This replaces the old updateInboundFull() approach which modified clientStats
   * in memory and had no real effect on many 3x-ui versions.
   */
  async resetClientTrafficOnPanel(
    panelId: string,
    email: string,
    adminId?: string,
  ): Promise<PanelApiResult> {
    const { panel, base, headers, agent } =
      await this.getPanelHttpContext(panelId);
    const endpoint = `${base}/panel/api/clients/resetTraffic/${encodeURIComponent(email)}`;
    const startMs = Date.now();

    this.logger.log(
      `[RESET_TRAFFIC] PANEL_BASE=${base} METHOD=POST URL=${endpoint} ` +
        `IDENTIFIER=email:"${email}"`,
    );

    try {
      const res = await this.retryRequest(
        () =>
          axios.post(
            endpoint,
            {},
            {
              headers: { ...headers, 'Content-Type': 'application/json' },
              httpsAgent: agent,
              timeout: PANEL_REQUEST_TIMEOUT_MS,
            },
          ),
        `RESET_TRAFFIC email=${email}`,
      );

      const durationMs = Date.now() - startMs;
      const ok = res.data?.success === true;

      this.logger.log(
        `[RESET_TRAFFIC] RESPONSE HTTP=${res.status} success=${ok} ` +
          `msg="${res.data?.msg || ''}" duration=${durationMs}ms`,
      );

      await this.logProvisioningEvent({
        operation: 'RESET_TRAFFIC',
        adminId,
        panelId,
        panelName: panel.name,
        email,
        endpoint,
        httpStatus: res.status,
        durationMs,
        success: ok,
        errorCode: ok ? undefined : 'PANEL_ERROR',
        errorMessage: ok ? undefined : res.data?.msg,
      });

      if (!ok) {
        const panelMsg = res.data?.msg || '';
        const code: ProvisioningErrorCode = panelMsg
          .toLowerCase()
          .includes('record not found')
          ? 'CLIENT_NOT_FOUND'
          : 'PANEL_ERROR';
        return {
          success: false,
          error: {
            code,
            message: panelMsg,
            httpStatus: res.status,
            panelMessage: panelMsg,
            endpoint,
            durationMs,
          },
        };
      }
      return { success: true, data: res.data };
    } catch (err: any) {
      const apiError = this.classifyError(err, endpoint, startMs);
      this.logger.error(
        `[RESET_TRAFFIC] FAILED email=${email} error=${apiError.code}: ${apiError.message}`,
      );
      await this.logProvisioningEvent({
        operation: 'RESET_TRAFFIC',
        adminId,
        panelId,
        panelName: panel.name,
        email,
        endpoint,
        durationMs: apiError.durationMs,
        success: false,
        errorCode: apiError.code,
        errorMessage: apiError.message,
      });
      return { success: false, error: apiError };
    }
  }

  // ─── Legacy shims (kept for backward-compat with callers not yet migrated) ───
  // These now delegate to the new native methods.

  /** @deprecated Use createClientOnPanel() */
  async addClient(panelId: string, _inboundPort: number, settingsPayload: any) {
    throw new BadRequestException(
      'addClient() is deprecated. Callers must use createClientOnPanel() with numeric inbound IDs. ' +
        'Trigger a panel sync to populate panelInboundId fields.',
    );
  }

  /** @deprecated Use updateClientOnPanel() */
  async updateClient(
    panelId: string,
    _inboundPort: number,
    _uuid: string,
    clientPayload: any,
  ) {
    throw new BadRequestException(
      'updateClient() is deprecated and was the source of "Native updateClient failed 404". ' +
        'It called /panel/api/inbounds/updateClient/{UUID} which does not exist. ' +
        'Callers must use updateClientOnPanel(panelId, email, payload).',
    );
  }

  /** @deprecated Use deleteClientOnPanel() */
  async delClient(
    panelId: string,
    _inboundPort: number,
    _uuid: string,
    email?: string,
  ) {
    if (!email)
      throw new BadRequestException(
        'delClient() requires email. Use deleteClientOnPanel().',
      );
    return this.deleteClientOnPanel(panelId, email, undefined, true);
  }

  /** @deprecated Use verifyClientMissing() */
  async verifyClientDeleted(
    panelId: string,
    _inboundPort: number,
    _uuid: string,
    email: string,
  ): Promise<boolean> {
    return this.verifyClientMissing(panelId, email);
  }

  /** @deprecated Use verifyClientExists() */
  async verifyClientState(
    panelId: string,
    _inboundPort: number,
    _uuid: string,
  ): Promise<any | null> {
    this.logger.warn(
      `[DEPRECATED] verifyClientState() called without email. Cannot verify without email. Returning null.`,
    );
    return null;
  }

  /** @deprecated Use resetClientTrafficOnPanel() */
  async resetClientTraffic(
    panelId: string,
    _inboundPort: number,
    email: string,
  ) {
    return this.resetClientTrafficOnPanel(panelId, email);
  }

  // --- Native 3x-ui Group APIs (under /panel/api/clients/groups/*) ---

  async assignClientToGroup(
    panelId: string,
    emails: string[],
    groupName: string,
  ) {
    const panel = await this.findOne(panelId);
    const apiBaseUrl = resolvePanelApiBaseUrl(panel);
    try {
      const response = await axios.post(
        `${apiBaseUrl}/panel/api/clients/groups/bulkAdd`,
        {
          emails,
          group: groupName,
        },
        {
          headers: {
            Authorization: panel.apiToken
              ? `Bearer ${panel.apiToken}`
              : undefined,
          },
          timeout: 5000,
        },
      );
      if (!response.data || !response.data.success) {
        throw new Error(
          response.data?.msg || 'Panel API rejected group assignment',
        );
      }
      return response.data;
    } catch (err: any) {
      // Non-fatal: group assignment failure should not block client creation
      this.logger.warn(
        `Failed to assign client(s) to group "${groupName}" on panel ${panelId}: ${err.message}`,
      );
    }
  }

  async removeClientFromGroup(
    panelId: string,
    emails: string[],
    groupName: string,
  ) {
    const panel = await this.findOne(panelId);
    const apiBaseUrl = resolvePanelApiBaseUrl(panel);
    try {
      const response = await axios.post(
        `${apiBaseUrl}/panel/api/clients/groups/bulkRemove`,
        {
          emails,
          group: groupName,
        },
        {
          headers: {
            Authorization: panel.apiToken
              ? `Bearer ${panel.apiToken}`
              : undefined,
          },
          timeout: 5000,
        },
      );
      if (!response.data || !response.data.success) {
        throw new Error(
          response.data?.msg || 'Panel API rejected group removal',
        );
      }
      return response.data;
    } catch (err: any) {
      this.logger.warn(
        `Failed to remove client(s) from group "${groupName}" on panel ${panelId}: ${err.message}`,
      );
    }
  }

  async listGroups(panelId: string) {
    const panel = await this.findOne(panelId);
    const apiBaseUrl = resolvePanelApiBaseUrl(panel);
    try {
      const response = await axios.get(
        `${apiBaseUrl}/panel/api/clients/groups`,
        {
          headers: {
            Authorization: panel.apiToken
              ? `Bearer ${panel.apiToken}`
              : undefined,
          },
          timeout: 5000,
        },
      );
      if (!response.data || !response.data.success) {
        throw new Error(response.data?.msg || 'Panel API rejected listGroups');
      }
      return response.data.obj || [];
    } catch (err: any) {
      this.logger.warn(
        `Failed to list groups from panel ${panelId}: ${err.message}`,
      );
      return [];
    }
  }

  async deleteGroup(panelId: string, groupName: string) {
    const panel = await this.findOne(panelId);
    const apiBaseUrl = resolvePanelApiBaseUrl(panel);
    try {
      const response = await axios.post(
        `${apiBaseUrl}/panel/api/clients/groups/delete`,
        {
          name: groupName,
        },
        {
          headers: {
            Authorization: panel.apiToken
              ? `Bearer ${panel.apiToken}`
              : undefined,
          },
          timeout: 5000,
        },
      );
      if (!response.data || !response.data.success) {
        throw new Error(response.data?.msg || 'Panel API rejected deleteGroup');
      }
      return response.data;
    } catch (err: any) {
      throw new BadRequestException(
        `Failed to delete group on panel: ${err.message}`,
      );
    }
  }

  /**
   * Rename a 3x-ui client group (admin username).
   * Returns: 'renamed' | 'skipped' (group absent) | throws on hard failure.
   * Fallback when /groups/rename is missing: bulkAdd emails to newName + delete old group.
   */
  async renameClientGroup(
    panelId: string,
    oldName: string,
    newName: string,
    opts?: { adminId?: string },
  ): Promise<'renamed' | 'skipped'> {
    if (!oldName || !newName || oldName === newName) return 'skipped';

    const panel = await this.findOne(panelId);
    const apiBaseUrl = resolvePanelApiBaseUrl(panel);
    const panelLabel = panel.name || panelId;
    const authHeaders = {
      Authorization: panel.apiToken ? `Bearer ${panel.apiToken}` : undefined,
    };

    // Strict list — unreachable panel must fail the rename (not silent skip).
    let groups: any[] = [];
    try {
      const response = await axios.get(`${apiBaseUrl}/panel/api/clients/groups`, {
        headers: authHeaders,
        timeout: 10000,
      });
      if (!response.data || !response.data.success) {
        throw new Error(response.data?.msg || 'Panel API rejected listGroups');
      }
      groups = response.data.obj || [];
    } catch (err: any) {
      throw new BadRequestException(
        `Panel "${panelLabel}" is unreachable; username was not changed (${err?.response?.data?.msg || err?.message || err})`,
      );
    }

    const hasOld = (groups || []).some((g) => {
      const name = typeof g === 'string' ? g : g?.name || g?.group || '';
      return String(name).toLowerCase() === oldName.toLowerCase();
    });
    if (!hasOld) return 'skipped';

    try {
      const response = await axios.post(
        `${apiBaseUrl}/panel/api/clients/groups/rename`,
        { oldName, newName },
        { headers: authHeaders, timeout: 15000 },
      );
      if (!response.data || !response.data.success) {
        throw new Error(
          response.data?.msg || 'Panel API rejected groups/rename',
        );
      }
      return 'renamed';
    } catch (err: any) {
      if (err instanceof BadRequestException) throw err;

      const status = err?.response?.status;
      const missing =
        status === 404 ||
        status === 405 ||
        /not found|unknown|404/i.test(
          String(err?.response?.data?.msg || err?.message || ''),
        );

      if (!missing) {
        throw new BadRequestException(
          `Failed to rename group "${oldName}" → "${newName}" on panel "${panelLabel}": ${err?.response?.data?.msg || err.message}`,
        );
      }

      // Fallback for older panels without /groups/rename
      this.logger.warn(
        `groups/rename unavailable on panel ${panelId}; falling back to bulkAdd + deleteGroup`,
      );
      let emails: string[] = [];
      if (opts?.adminId) {
        const clients = await this.prisma.client.findMany({
          where: { adminId: opts.adminId, panelId },
          select: { email: true },
        });
        emails = clients.map((c) => c.email).filter(Boolean);
      }
      if (emails.length) {
        const add = await axios.post(
          `${apiBaseUrl}/panel/api/clients/groups/bulkAdd`,
          { emails, group: newName },
          { headers: authHeaders, timeout: 15000 },
        );
        if (!add.data?.success) {
          throw new BadRequestException(
            `Fallback bulkAdd failed on panel "${panelLabel}": ${add.data?.msg || 'rejected'}`,
          );
        }
      } else {
        try {
          await axios.post(
            `${apiBaseUrl}/panel/api/clients/groups/create`,
            { name: newName },
            { headers: authHeaders, timeout: 10000 },
          );
        } catch {
          /* may already exist */
        }
      }
      await this.deleteGroup(panelId, oldName);
      return 'renamed';
    }
  }

  private panelUpdateFailKey(panelId: string, email: string) {
    return `${panelId}:${email.trim().toLowerCase()}`;
  }

  private isPanelUpdateInCooldown(panelId: string, email: string): boolean {
    const until = this.panelUpdateFailUntil.get(
      this.panelUpdateFailKey(panelId, email),
    );
    return !!until && Date.now() < until;
  }

  private markPanelUpdateFailure(panelId: string, email: string) {
    this.panelUpdateFailUntil.set(
      this.panelUpdateFailKey(panelId, email),
      Date.now() + PANEL_UPDATE_FAIL_COOLDOWN_MS,
    );
  }

  private clearPanelUpdateFailure(panelId: string, email: string) {
    this.panelUpdateFailUntil.delete(this.panelUpdateFailKey(panelId, email));
  }

  /**
   * Clients whose 3x-ui volume is below the one HMPanel recorded. Read from
   * the last sync; refreshed with a traffic sync when missing or stale.
   */
  async getVolumeConflicts(panelId: string) {
    await this.findOne(panelId);
    let snap = this.volumeConflicts.get(panelId);
    if (!snap || Date.now() - snap.at > 2 * 60_000) {
      await this.sync(panelId, { mode: 'traffic' });
      snap = this.volumeConflicts.get(panelId);
    }
    return {
      checkedAt: snap?.at ?? null,
      items: snap?.items ?? [],
      nodeIssues: this.nodeIssues.get(panelId) ?? [],
    };
  }

  /**
   * Manual only (panel page button): write HMPanel's volume to 3x-ui for the
   * listed conflicts (or all of them). Nothing else on the client changes.
   */
  async pushVolumesFromHmpanel(panelId: string, emails?: string[]) {
    await this.findOne(panelId);
    await this.sync(panelId, { mode: 'traffic' });
    const items = this.volumeConflicts.get(panelId)?.items ?? [];
    const wanted =
      Array.isArray(emails) && emails.length
        ? new Set(emails.map((e) => String(e).trim()))
        : null;
    const targets = items
      .filter((c) => !wanted || wanted.has(c.email))
      .slice(0, VOLUME_PUSH_LIMIT);

    let pushed = 0;
    const failed: Array<{ email: string; error: string }> = [];
    for (const c of targets) {
      const expiry = BigInt(c.expiryTime || '0');
      const result = await this.updateClientOnPanel(panelId, c.email, {
        totalGB: Number(c.hmpanelTotal),
        ...(expiry > 0n ? { expiryTime: Number(expiry) } : {}),
      });
      if (result.success) pushed++;
      else
        failed.push({
          email: c.email,
          error: result.error?.message || 'panel rejected the update',
        });
    }
    this.logger.log(
      `[VOLUME_PUSH] ${pushed}/${targets.length} client volume(s) written from HMPanel to panel ${panelId}${failed.length ? ` (${failed.length} failed)` : ''}`,
    );
    if (pushed) {
      await this.prisma.auditLog
        .create({
          data: {
            action: 'PANEL_VOLUME_PUSH',
            entity: 'Panel',
            entityId: panelId,
            details: {
              pushed,
              failed: failed.length,
              emails: targets.map((t) => t.email).slice(0, 200),
            } as any,
          },
        })
        .catch(() => undefined);
      await this.sync(panelId, { mode: 'traffic' }).catch(() => undefined);
    }
    return {
      total: targets.length,
      pushed,
      failed,
      remaining: Math.max(0, items.length - targets.length),
    };
  }

  private async isZeroCapHealActive(panelId: string): Promise<boolean> {
    if (this.zeroCapHealDone.has(panelId)) return false;
    const key = `${ZERO_CAP_HEAL_KEY_PREFIX}${panelId}`;
    try {
      const row = await this.prisma.systemSetting.findUnique({ where: { key } });
      if (!row) {
        await this.prisma.systemSetting.createMany({
          data: [{ key, value: JSON.stringify({ startedAt: Date.now() }) }],
          skipDuplicates: true,
        });
        return true;
      }
      const state = JSON.parse(row.value || '{}');
      if (state?.done) {
        this.zeroCapHealDone.add(panelId);
        return false;
      }
      if (Date.now() - Number(state?.startedAt || 0) > ZERO_CAP_HEAL_WINDOW_MS) {
        await this.finishZeroCapHeal(panelId);
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  private async finishZeroCapHeal(panelId: string) {
    const key = `${ZERO_CAP_HEAL_KEY_PREFIX}${panelId}`;
    const value = JSON.stringify({ done: true, finishedAt: Date.now() });
    await this.prisma.systemSetting
      .upsert({ where: { key }, create: { key, value }, update: { value } })
      .catch(() => undefined);
    this.zeroCapHealDone.add(panelId);
  }

  /**
   * A USAGE client switched off on 3x-ui while its owner still has traffic was
   * not turned off by this app. Record what the panel reported so the cause
   * can be traced; sync re-enables it if it still has volume left.
   */
  private async notePanelSideUsageDisable(
    panel: { id: string; name: string },
    clientId: string,
    email: string,
    reason: string,
    remote: { inboundIds?: unknown; expiryTime?: unknown; _raw?: any },
  ) {
    const key = this.panelUpdateFailKey(panel.id, email);
    const last = this.panelSideDisableNotedAt.get(key) || 0;
    if (Date.now() - last < PANEL_SIDE_DISABLE_NOTE_INTERVAL_MS) return;
    this.panelSideDisableNotedAt.set(key, Date.now());

    const raw = remote._raw || {};
    const traffic = raw.traffic && typeof raw.traffic === 'object' ? raw.traffic : {};
    const details = {
      panel: panel.name,
      reason,
      recordEnable: raw.enable ?? null,
      trafficEnable: traffic.enable ?? null,
      recordTotalGB: raw.totalGB ?? null,
      trafficTotal: traffic.total ?? null,
      used: Number(traffic.up ?? raw.up ?? 0) + Number(traffic.down ?? raw.down ?? 0),
      expiryTime: Number(remote.expiryTime ?? 0),
      inboundIds: Array.isArray(remote.inboundIds) ? remote.inboundIds : [],
    };
    this.logger.warn(
      `[USAGE] ${email} on ${panel.name} was turned off by the panel while its owner still has traffic. ${JSON.stringify(details)}`,
    );
    try {
      await this.prisma.auditLog.create({
        data: {
          action: 'CLIENT_PANEL_DISABLED',
          entity: 'Client',
          entityId: clientId,
          details,
        },
      });
    } catch (err: any) {
      this.logger.warn(`[USAGE] Could not record panel-side disable for ${email}: ${err?.message || err}`);
    }
  }

  /**
   * Enable/disable a client on every panel it is attached to.
   * Uses updateClientOnPanel (email path) — never the deprecated UUID updateClient.
   * Failed updates enter a cooldown so processSuspensions does not hammer the panel.
   */
  private async setClientEnableOnPanels(
    client: {
      id: string;
      email?: string | null;
      inbounds?: Array<{ inbound?: { panelId?: string } | null } | null>;
    },
    enable: boolean,
  ) {
    const email = String(client.email || '').trim();
    const panelIds = new Set<string>();
    for (const ci of client.inbounds || []) {
      const panelId = ci?.inbound?.panelId;
      if (panelId) panelIds.add(panelId);
    }
    if (!panelIds.size) return;
    if (!email) {
      throw new Error(`Client ${client.id} has no email; cannot update panel`);
    }
    for (const panelId of panelIds) {
      if (this.isPanelUpdateInCooldown(panelId, email)) {
        this.logger.warn(
          `[SUSPEND] Skipping updateClientOnPanel for ${email} on ${panelId} (cooldown after prior failure)`,
        );
        throw new Error(
          `updateClientOnPanel skipped for client ${client.id} on panel ${panelId} (cooldown)`,
        );
      }
      const result = await this.updateClientOnPanel(panelId, email, { enable });
      if (!result.success) {
        this.markPanelUpdateFailure(panelId, email);
        throw new Error(
          result.error?.message ||
            `updateClientOnPanel failed for client ${client.id} on panel ${panelId}`,
        );
      }
      this.clearPanelUpdateFailure(panelId, email);
    }
  }

  async processSuspensions() {
    const now = new Date();
    const graceExpiredAt = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    // PER_PANEL keeps Admin.balance at 0; remaining stock lives on AdminPanelQuota.
    // Never start/end grace from Admin.balance alone.
    const candidates = await this.prisma.admin.findMany({
      where: {
        role: 'RESELLER',
        unlimitedTraffic: false,
        status: 'active',
        OR: [{ trafficMode: 'USAGE' }, { gracePeriodStart: { not: null } }],
      },
      select: {
        id: true,
        trafficMode: true,
        gracePeriodStart: true,
      },
    });

    for (const admin of candidates) {
      // Only a real USAGE pool can suspend clients. Admin.trafficMode USAGE
      // with per-panel ALLOCATION quotas (the column default) still has its
      // traffic assigned to clients — an empty leftover must not disable them.
      const remaining = await this.adminQuota.usagePoolRemaining(admin.id);
      const exhausted = Number.isFinite(remaining) && remaining <= 0;

      if (!exhausted) {
        if (admin.gracePeriodStart) {
          await this.clearGracePeriod(admin.id);
        }
        continue;
      }

      if (admin.trafficMode === 'USAGE' && !admin.gracePeriodStart) {
        await this.prisma.admin.update({
          where: { id: admin.id },
          data: { gracePeriodStart: now },
        });
        await this.prisma.auditLog.create({
          data: {
            adminId: admin.id,
            action: 'GRACE_STARTED',
            entity: 'Admin',
            entityId: admin.id,
            details: {
              message: 'Admin traffic exhausted. 24h grace period started.',
            },
          },
        });
        continue;
      }

      if (
        admin.gracePeriodStart &&
        admin.gracePeriodStart <= graceExpiredAt
      ) {
        await this.suspendBalanceExhaustedClients(admin.id);
      }
    }
  }

  private async clearGracePeriod(adminId: string) {
    await this.prisma.admin.update({
      where: { id: adminId },
      data: { gracePeriodStart: null },
    });
    await this.prisma.auditLog.create({
      data: {
        adminId,
        action: 'BALANCE_RESTORED',
        entity: 'Admin',
        entityId: adminId,
        details: {
          message: 'Admin traffic restored above zero. Grace period ended.',
        },
      },
    });
    await this.reactivateBalanceExhaustedClients(adminId);
  }

  private async reactivateBalanceExhaustedClients(adminId: string) {
    const clientsToReactivate = await this.prisma.client.findMany({
      where: {
        adminId,
        disableReason: 'BALANCE_EXHAUSTED',
        enable: false,
      },
      take: 100,
      include: {
        inbounds: {
          include: {
            inbound: { include: { panel: true } },
          },
        },
      },
    });
    if (!clientsToReactivate.length) return;

    for (const client of clientsToReactivate) {
      try {
        await this.setClientEnableOnPanels(client, true);
        await this.prisma.client.update({
          where: { id: client.id },
          data: { enable: true, disableReason: null },
        });
      } catch (error) {
        console.error(`Failed to reactivate client ${client.id}:`, error);
      }
    }
    await this.prisma.auditLog.create({
      data: {
        adminId,
        action: 'CLIENTS_REACTIVATED',
        entity: 'Client',
        entityId: adminId,
        details: {
          message: `Reactivated ${clientsToReactivate.length} clients after balance restoration.`,
        },
      },
    });
  }

  private async suspendBalanceExhaustedClients(adminId: string) {
    let suspended = 0;
    const failedIds: string[] = [];
    const skippedIds: string[] = [];
    for (let round = 0; round < 50; round++) {
      const remaining = await this.adminQuota.usagePoolRemaining(adminId);
      if (!Number.isFinite(remaining) || remaining > 0) break;

      const excluded = [...failedIds, ...skippedIds];
      const clientsToSuspend = await this.prisma.client.findMany({
        where: {
          adminId,
          enable: true,
          ...(excluded.length ? { id: { notIn: excluded } } : {}),
        },
        take: 100,
        include: {
          inbounds: {
            include: {
              inbound: { include: { panel: true } },
            },
          },
        },
      });
      if (!clientsToSuspend.length) break;

      for (const client of clientsToSuspend) {
        const panelId = client.inbounds.find((link) => link.inbound?.panelId)
          ?.inbound?.panelId;
        if (panelId) {
          const panelRemaining =
            await this.adminQuota.usagePoolRemainingForPanel(adminId, panelId);
          if (!Number.isFinite(panelRemaining) || panelRemaining > 0) {
            skippedIds.push(client.id);
            continue;
          }
        }
        try {
          this.logger.warn(
            `[SUSPEND] Disabling ${client.email || client.id} admin=${adminId} usageRemaining=${remaining}`,
          );
          await this.setClientEnableOnPanels(client, false);
          await this.prisma.client.update({
            where: { id: client.id },
            data: { enable: false, disableReason: 'BALANCE_EXHAUSTED' },
          });
          suspended++;
        } catch (error) {
          failedIds.push(client.id);
          this.logger.warn(
            `Failed to suspend client ${client.id}: ${(error as Error)?.message || error}`,
          );
        }
      }
    }
    if (!suspended) return;
    await this.prisma.auditLog.create({
      data: {
        adminId,
        action: 'CLIENTS_SUSPENDED',
        entity: 'Client',
        entityId: adminId,
        details: {
          message: `Suspended ${suspended} clients due to balance exhaustion.`,
        },
      },
    });
  }

  /**
   * Keeps only the online emails that belong to `adminId`'s own clients.
   * Resellers must never see (or count) other admins' online users.
   */
  async scopeOnlineToAdmin(
    adminId: string,
    keys: string[],
  ): Promise<Set<string>> {
    if (keys.length === 0) return new Set();
    const owned = await this.prisma.client.findMany({
      where: { adminId },
      select: { email: true },
    });
    return new Set(owned.map((c) => c.email.trim().toLowerCase()));
  }

  async getLiveOnlineEmailsForAdmin(
    adminId: string,
    panelIds?: string[],
  ): Promise<string[]> {
    const all = await this.getLiveOnlineEmails(panelIds);
    const owned = await this.scopeOnlineToAdmin(adminId, all);
    return all.filter((e) => owned.has(e.trim().toLowerCase()));
  }

  async getOnlineClientIpsForAdmin(adminId: string): Promise<Record<string, number>> {
    const all = await this.getOnlineClientIps();
    const owned = await this.scopeOnlineToAdmin(adminId, Object.keys(all));
    const out: Record<string, number> = {};
    for (const [email, n] of Object.entries(all)) {
      if (owned.has(email.trim().toLowerCase())) out[email] = n;
    }
    return out;
  }

  async getLiveOnlineEmails(panelIds?: string[]): Promise<string[]> {
    const whereClause: any = { status: 'online' };
    if (panelIds && panelIds.length > 0) {
      whereClause.id = { in: panelIds };
    }

    const panels = await this.prisma.panel.findMany({
      where: whereClause,
      select: {
        id: true,
        apiToken: true,
        apiBaseUrl: true,
        url: true,
        panelType: true,
      },
    });

    const onlineEmails = new Set<string>();

    await Promise.all(
      panels.map(async (p) => {
        if (isExternalPanelType(p.panelType)) {
          const driver = this.panelDrivers.get(p.panelType);
          if (!driver?.getOnlines) return;
          if (!(await this.panelGate.canOperate(p))) return;
          try {
            const names = await driver.getOnlines(p.id);
            for (const e of names) {
              if (e) onlineEmails.add(e.trim().toLowerCase());
            }
          } catch (err: any) {
            this.logger.debug(`native onlines failed for ${p.id}: ${err?.message}`);
          }
          return;
        }
        let panelEmails: string[] = [];
        let success = false;
        const apiBaseUrl = resolvePanelApiBaseUrl(p);
        const headers = {
          Authorization: p.apiToken ? `Bearer ${p.apiToken}` : undefined,
        };

        const tryOnlinesPost = async (path: string): Promise<string[] | null> => {
          try {
            const res = await axios.post(`${apiBaseUrl}${path}`, {}, {
              headers,
              timeout: 5000,
            });
            if (res.data?.success) {
              return extractOnlineEmails(res.data.obj ?? res.data);
            }
          } catch (err: any) {
            this.logger.debug(
              `Onlines ${path} failed for panel ${p.id}: ${err?.message}`,
            );
          }
          return null;
        };

        this.logger.debug(`Fetching live onlines for panel ${p.id}`);
        let emails = await tryOnlinesPost('/panel/api/clients/onlines');
        if (emails == null) {
          emails = await tryOnlinesPost('/panel/api/inbounds/onlines');
        }
        if (emails != null) {
          panelEmails = emails;
          success = true;
        } else {
          try {
            const listRes = await axios.get(
              `${apiBaseUrl}/panel/api/inbounds/list`,
              { headers, timeout: 8000 },
            );
            if (
              listRes.data &&
              listRes.data.success &&
              Array.isArray(listRes.data.obj)
            ) {
              const now = Date.now();
              listRes.data.obj.forEach((inb: any) => {
                if (Array.isArray(inb.clientStats)) {
                  inb.clientStats.forEach((cs: any) => {
                    if (
                      cs.email &&
                      cs.lastOnline &&
                      now - cs.lastOnline < 120000
                    ) {
                      panelEmails.push(cs.email.trim().toLowerCase());
                    }
                  });
                }
              });
              success = true;
            }
          } catch (fallbackErr: any) {
            this.logger.warn(
              `Fallback inbounds/list failed for panel ${p.id}: ${fallbackErr.message}`,
            );
          }
        }

        if (success) {
          this.panelOnlineCache[p.id] = {
            emails: panelEmails,
            timestamp: Date.now(),
          };
          panelEmails.forEach((e) => onlineEmails.add(e));
        } else {
          const cached = this.panelOnlineCache[p.id];
          if (cached && Date.now() - cached.timestamp < 90000) {
            this.logger.debug(`Using cache fallback for panel ${p.id} onlines`);
            cached.emails.forEach((e) => onlineEmails.add(e));
          }
        }
      }),
    );

    return Array.from(onlineEmails);
  }

  async getOnlineClientIps(): Promise<Record<string, number>> {
    const now = Date.now();
    if (now - this.onlineIpsCache.timestamp < 30000) {
      return this.onlineIpsCache.data;
    }

    const panels = await this.prisma.panel.findMany({
      where: { status: 'online' },
      select: {
        id: true,
        apiToken: true,
        apiBaseUrl: true,
        url: true,
        panelType: true,
      },
    });

    const result: Record<string, number> = {};

    await Promise.all(
      panels.map(async (p) => {
        if (isExternalPanelType(p.panelType)) return;
        try {
          const apiBaseUrl = resolvePanelApiBaseUrl(p);
          const headers = {
            Authorization: p.apiToken ? `Bearer ${p.apiToken}` : undefined,
          };
          let counts: Record<string, number> | null = null;
          try {
            const res = await axios.get(
              `${apiBaseUrl}/panel/api/server/clientIps`,
              { headers, timeout: 5000 },
            );
            if (res.data?.success && res.data.obj != null) {
              counts = extractOnlineIpCounts(res.data.obj);
            }
          } catch {
            counts = null;
          }
          if (counts == null) {
            const res = await axios.post(
              `${apiBaseUrl}/panel/api/inbounds/clientIps`,
              {},
              { headers, timeout: 5000 },
            );
            if (res.data?.success && res.data.obj != null) {
              counts = extractOnlineIpCounts(res.data.obj);
            }
          }
          if (!counts) return;
          for (const [email, n] of Object.entries(counts)) {
            result[email] = (result[email] || 0) + n;
          }
        } catch {
          // Soft fail
        }
      }),
    );

    this.onlineIpsCache = { data: result, timestamp: Date.now() };
    return result;
  }

  /**
   * Live IP sessions for one client email, plus its registered HWID devices
   * on panels that have the HWID API. Soft-fails per panel.
   */
  async getOnlineSessionsForEmail(email: string): Promise<{
    email: string;
    sessions: OnlineSession[];
    hwid: { supported: boolean; devices: HwidDevice[] };
  }> {
    const normalized = String(email || '')
      .trim()
      .toLowerCase();
    if (!normalized) {
      return { email: '', sessions: [], hwid: { supported: false, devices: [] } };
    }

    const now = Date.now();
    let allDetails = this.onlineSessionsCache.data;
    if (now - this.onlineSessionsCache.timestamp >= 15000) {
      allDetails = await this.fetchAllOnlineIpDetails();
      this.onlineSessionsCache = { data: allDetails, timestamp: Date.now() };
      // Keep count cache in sync when we already paid for the round-trip.
      const counts: Record<string, number> = {};
      for (const [e, sessions] of Object.entries(allDetails)) {
        counts[e] = sessions.length;
      }
      this.onlineIpsCache = { data: counts, timestamp: Date.now() };
    }

    // HWID devices are registered slots, not live connections, so they are
    // returned next to the IP sessions instead of being merged into them.
    const sessions = [...(allDetails[normalized] || [])];
    const hwidClients = await this.prisma.client.findMany({
      where: {
        email: { equals: normalized, mode: 'insensitive' },
        panel: { status: 'online' },
      },
      select: { email: true, panel: { select: HWID_PANEL_SELECT } },
    });
    const hwidTargets = hwidClients.filter((c) => panelSupportsHwid(c.panel));
    const devices: HwidDevice[] = [];
    let hwidSupported = false;
    for (const c of hwidTargets) {
      const list = await this.fetchHwidDevices(c.panel, c.email);
      if (list == null) continue;
      hwidSupported = true;
      devices.push(...list);
    }

    return {
      email: normalized,
      sessions,
      hwid: { supported: hwidSupported, devices },
    };
  }

  /**
   * Registered HWID device count per client email (lower-cased keys), for the
   * clients on screen. Emails on panels without the HWID API are left out.
   */
  async getHwidUsage(
    emails: string[],
    adminId?: string,
  ): Promise<Record<string, number>> {
    const wanted = Array.from(
      new Set(
        (Array.isArray(emails) ? emails : [])
          .map((e) => String(e ?? '').trim())
          .filter(Boolean),
      ),
    ).slice(0, 200);
    if (!wanted.length) return {};

    const clients = await this.prisma.client.findMany({
      where: {
        email: { in: wanted },
        ...(adminId ? { adminId } : {}),
        panel: { status: 'online' },
      },
      select: { email: true, panel: { select: HWID_PANEL_SELECT } },
    });
    const targets = clients.filter((c) => panelSupportsHwid(c.panel));

    const out: Record<string, number> = {};
    const CONCURRENCY = 6;
    for (let i = 0; i < targets.length; i += CONCURRENCY) {
      await Promise.all(
        targets.slice(i, i + CONCURRENCY).map(async (c) => {
          const list = await this.fetchHwidDevices(c.panel, c.email);
          if (list == null) return;
          const key = c.email.trim().toLowerCase();
          out[key] = (out[key] ?? 0) + list.length;
        }),
      );
    }
    return out;
  }

  /** POST /panel/api/clients/hwids/{email}; null when the panel call fails. */
  private async fetchHwidDevices(
    panel: HwidPanel,
    email: string,
  ): Promise<HwidDevice[] | null> {
    const key = `${panel.id}|${email.trim().toLowerCase()}`;
    const hit = this.hwidDevicesCache.get(key);
    if (hit && Date.now() - hit.at < 60_000) return hit.devices;
    try {
      const apiBaseUrl = resolvePanelApiBaseUrl(panel);
      const res = await axios.post(
        `${apiBaseUrl}/panel/api/clients/hwids/${encodeURIComponent(email.trim())}`,
        {},
        {
          headers: {
            Authorization: panel.apiToken ? `Bearer ${panel.apiToken}` : undefined,
          },
          timeout: 5000,
        },
      );
      if (!res.data?.success) return null;
      const devices = extractHwidRegistrations(res.data.obj ?? []);
      if (this.hwidDevicesCache.size > 5000) this.hwidDevicesCache.clear();
      this.hwidDevicesCache.set(key, { devices, at: Date.now() });
      return devices;
    } catch {
      return null;
    }
  }

  private async fetchAllOnlineIpDetails(): Promise<
    Record<string, OnlineSession[]>
  > {
    const panels = await this.prisma.panel.findMany({
      where: { status: 'online' },
      select: {
        id: true,
        apiToken: true,
        apiBaseUrl: true,
        url: true,
        panelType: true,
      },
    });

    const result: Record<string, OnlineSession[]> = {};

    await Promise.all(
      panels.map(async (p) => {
        if (isExternalPanelType(p.panelType)) return;
        try {
          const apiBaseUrl = resolvePanelApiBaseUrl(p);
          const headers = {
            Authorization: p.apiToken ? `Bearer ${p.apiToken}` : undefined,
          };
          let details: Record<string, OnlineSession[]> | null = null;
          try {
            const res = await axios.get(
              `${apiBaseUrl}/panel/api/server/clientIps`,
              { headers, timeout: 5000 },
            );
            if (res.data?.success && res.data.obj != null) {
              details = extractOnlineIpDetails(res.data.obj);
            }
          } catch {
            details = null;
          }
          if (details == null) {
            const res = await axios.post(
              `${apiBaseUrl}/panel/api/inbounds/clientIps`,
              {},
              { headers, timeout: 5000 },
            );
            if (res.data?.success && res.data.obj != null) {
              details = extractOnlineIpDetails(res.data.obj);
            }
          }
          if (!details) return;
          for (const [email, sessions] of Object.entries(details)) {
            const prev = result[email] ?? [];
            const seen = new Set(prev.map((s) => s.ip));
            for (const s of sessions) {
              if (!s.ip || seen.has(s.ip)) continue;
              seen.add(s.ip);
              prev.push(s);
            }
            result[email] = prev;
          }
        } catch {
          // Soft fail
        }
      }),
    );

    return result;
  }
}
