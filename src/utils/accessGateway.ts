import type { AccessMethod } from './accessEmailTemplate';

export interface AccessGatewayConfig {
  version: number;
  gatewayUrl: string;
  adminEmail: string;
  enforceServerApproval: boolean;
  allowPasswordlessRequest: boolean;
  requireApprovalForPassword: boolean;
  alertOnFailedPassword: boolean;
  requestTtlSeconds: number;
}

export interface AccessPolicy {
  adminEmail: string;
  allowPasswordlessRequest: boolean;
  requireApprovalForPassword: boolean;
  alertOnFailedPassword: boolean;
  requestTtlSeconds: number;
}

export interface PendingAccessRequest {
  requestId: string;
  authCode: string;
  station: string;
  device?: string;
  note?: string;
  method: AccessMethod | string;
  status: string;
  timeZ: string;
  createdAt: number;
  expiresAt: number;
}

export interface AccessAuditEntry {
  id: string;
  authCode?: string;
  time: string;
  timeZ?: string;
  station: string;
  device?: string;
  method: string;
  status: string;
}

export interface RequestAccessResponse {
  ok: boolean;
  code?: string;
  error?: string;
  status?: 'pending' | 'approved';
  requestId?: string;
  authCode?: string;
  station?: string;
  method?: AccessMethod;
  timeZ?: string;
  expiresAt?: number;
  pollSecret?: string;
  vaultKey?: string;
  adminSessionToken?: string;
}

export interface PollAccessResponse {
  ok: boolean;
  status: 'pending' | 'approved' | 'denied' | 'expired' | 'consumed' | 'cancelled';
  error?: string;
  expiresAt?: number;
  vaultKey?: string;
  adminSessionToken?: string;
  method?: AccessMethod | string;
  station?: string;
}

export interface PingGatewayResponse {
  ok: boolean;
  service?: string;
  adminEmail?: string;
  policy?: AccessPolicy;
  error?: string;
}

export interface AdminAccessStateResponse {
  ok: boolean;
  code?: string;
  error?: string;
  policy?: AccessPolicy;
  pendingRequests?: PendingAccessRequest[];
  auditLog?: AccessAuditEntry[];
}

export interface AccessDecisionParams {
  action: 'approve' | 'deny';
  id: string;
  token: string;
  isTest?: boolean;
}

export interface AccessDecisionResult {
  ok: boolean;
  outcome: 'approved' | 'denied' | 'expired' | 'invalid';
  authCode?: string;
  station?: string;
  method?: string;
  timeZ?: string;
  message?: string;
  error?: string;
}

export const DEFAULT_ACCESS_CONFIG: AccessGatewayConfig = {
  version: 1,
  gatewayUrl: '',
  adminEmail: 'dreadcomrade@gmail.com',
  enforceServerApproval: true,
  allowPasswordlessRequest: true,
  requireApprovalForPassword: true,
  alertOnFailedPassword: true,
  requestTtlSeconds: 600,
};

const GATEWAY_OVERRIDE_KEY = 'gds_access_gateway_url';
const STATION_ID_KEY = 'gds_access_station_id';

// Held strictly in RAM — wiped on lock/reload
let inMemoryAdminSessionToken: string | null = null;

export function getAdminSessionToken(): string | null {
  return inMemoryAdminSessionToken;
}

export function setAdminSessionToken(token: string | null | undefined): void {
  inMemoryAdminSessionToken = token && token.trim() ? token.trim() : null;
}

export function clearAdminSessionToken(): void {
  inMemoryAdminSessionToken = null;
}

export function isAllowedGatewayUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'script.google.com' &&
      parsed.pathname.includes('/macros/')
    ) {
      return true;
    }
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function getLocalGatewayUrlOverride(): string {
  try {
    return localStorage.getItem(GATEWAY_OVERRIDE_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function setLocalGatewayUrlOverride(url: string): void {
  const trimmed = url.trim();
  if (!trimmed) {
    clearLocalGatewayUrlOverride();
    return;
  }
  if (!isAllowedGatewayUrl(trimmed)) {
    throw new Error(
      'Gateway URL must be a Google Apps Script Web App URL (https://script.google.com/macros/s/.../exec).',
    );
  }
  try {
    localStorage.setItem(GATEWAY_OVERRIDE_KEY, trimmed);
  } catch {
    // ignore storage errors
  }
}

export function clearLocalGatewayUrlOverride(): void {
  try {
    localStorage.removeItem(GATEWAY_OVERRIDE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function getOrCreateStationId(): string {
  try {
    const existing = localStorage.getItem(STATION_ID_KEY)?.trim();
    if (existing) return existing;
    const num = Math.floor(1 + Math.random() * 98);
    const id = `TERMINAL-${String(num).padStart(2, '0')}`;
    localStorage.setItem(STATION_ID_KEY, id);
    return id;
  } catch {
    return 'TERMINAL-01';
  }
}

export function getDeviceSummary(): string {
  if (typeof navigator === 'undefined') return 'Web Browser';
  const ua = navigator.userAgent || '';
  let browser = 'Browser';
  if (ua.includes('Edg/')) browser = 'Edge';
  else if (ua.includes('Chrome/')) browser = 'Chrome';
  else if (ua.includes('Firefox/')) browser = 'Firefox';
  else if (ua.includes('Safari/')) browser = 'Safari';

  let os = '';
  if (ua.includes('Android')) os = 'Android';
  else if (ua.includes('iPhone') || ua.includes('iPad')) os = 'iOS';
  else if (ua.includes('Windows')) os = 'Windows';
  else if (ua.includes('Mac OS')) os = 'macOS';
  else if (ua.includes('Linux')) os = 'Linux';

  return os ? `${browser} · ${os}` : browser;
}

export async function loadAccessConfig(url = './access-config.json'): Promise<AccessGatewayConfig> {
  let fileCfg: Partial<AccessGatewayConfig> = {};
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (res.ok) {
      fileCfg = (await res.json()) as Partial<AccessGatewayConfig>;
    }
  } catch {
    // keep defaults if offline
  }

  let paramGateway = '';
  if (typeof window !== 'undefined') {
    try {
      const fromQuery = new URLSearchParams(window.location.search).get('gateway')?.trim() ?? '';
      if (fromQuery && isAllowedGatewayUrl(fromQuery)) {
        paramGateway = fromQuery;
      }
    } catch {
      // ignore invalid URL search
    }
  }

  const localOverride = getLocalGatewayUrlOverride();
  const resolvedGateway =
    (paramGateway && isAllowedGatewayUrl(paramGateway) ? paramGateway : '') ||
    (localOverride && isAllowedGatewayUrl(localOverride) ? localOverride : '') ||
    (fileCfg.gatewayUrl?.trim() && isAllowedGatewayUrl(fileCfg.gatewayUrl.trim())
      ? fileCfg.gatewayUrl.trim()
      : '');

  return {
    version: fileCfg.version ?? 1,
    gatewayUrl: resolvedGateway,
    adminEmail: fileCfg.adminEmail?.trim() || DEFAULT_ACCESS_CONFIG.adminEmail,
    enforceServerApproval:
      fileCfg.enforceServerApproval ?? DEFAULT_ACCESS_CONFIG.enforceServerApproval,
    allowPasswordlessRequest:
      fileCfg.allowPasswordlessRequest ?? DEFAULT_ACCESS_CONFIG.allowPasswordlessRequest,
    requireApprovalForPassword:
      fileCfg.requireApprovalForPassword ?? DEFAULT_ACCESS_CONFIG.requireApprovalForPassword,
    alertOnFailedPassword:
      fileCfg.alertOnFailedPassword ?? DEFAULT_ACCESS_CONFIG.alertOnFailedPassword,
    requestTtlSeconds: fileCfg.requestTtlSeconds ?? DEFAULT_ACCESS_CONFIG.requestTtlSeconds,
  };
}

async function postGateway<T>(gatewayUrl: string, body: Record<string, unknown>): Promise<T> {
  if (!gatewayUrl || !isAllowedGatewayUrl(gatewayUrl)) {
    throw new Error('Approval gateway URL is not configured.');
  }
  const res = await fetch(gatewayUrl, {
    method: 'POST',
    // Omit Google account cookies so multi-account Android/Gmail browsers never trigger Drive errors
    credentials: 'omit',
    // text/plain avoids CORS preflight OPTIONS on Google Apps Script Web Apps
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    redirect: 'follow',
    cache: 'no-store',
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Approval gateway HTTP ${res.status}.`);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error('Approval gateway returned an invalid JSON response.');
  }
}

export function pingAccessGateway(gatewayUrl: string): Promise<PingGatewayResponse> {
  return postGateway<PingGatewayResponse>(gatewayUrl, { action: 'ping' });
}

export function requestAdminAccess(
  gatewayUrl: string,
  params: {
    kind: 'passwordless' | 'password';
    station: string;
    device?: string;
    note?: string;
    password?: string;
  },
): Promise<RequestAccessResponse> {
  return postGateway<RequestAccessResponse>(gatewayUrl, {
    action: 'request',
    kind: params.kind,
    station: params.station,
    device: params.device ?? getDeviceSummary(),
    note: params.note ?? '',
    ...(params.kind === 'password' ? { password: params.password ?? '' } : {}),
  });
}

export function pollAccessRequest(
  gatewayUrl: string,
  requestId: string,
  pollSecret: string,
): Promise<PollAccessResponse> {
  return postGateway<PollAccessResponse>(gatewayUrl, {
    action: 'poll',
    requestId,
    pollSecret,
  });
}

export function cancelAccessRequest(
  gatewayUrl: string,
  requestId: string,
  pollSecret: string,
): Promise<{ ok: boolean; status: string }> {
  return postGateway<{ ok: boolean; status: string }>(gatewayUrl, {
    action: 'cancel',
    requestId,
    pollSecret,
  });
}

export function getAdminAccessState(
  gatewayUrl: string,
  adminSessionToken = getAdminSessionToken(),
): Promise<AdminAccessStateResponse> {
  return postGateway<AdminAccessStateResponse>(gatewayUrl, {
    action: 'get_admin_access_state',
    adminSessionToken: adminSessionToken ?? '',
  });
}

export function updateAccessPolicy(
  gatewayUrl: string,
  policy: AccessPolicy,
  adminSessionToken = getAdminSessionToken(),
): Promise<{ ok: boolean; policy?: AccessPolicy; error?: string }> {
  return postGateway<{ ok: boolean; policy?: AccessPolicy; error?: string }>(gatewayUrl, {
    action: 'update_policy',
    adminSessionToken: adminSessionToken ?? '',
    policy,
  });
}

export function resolvePendingAccessRequest(
  gatewayUrl: string,
  requestId: string,
  decision: 'approve' | 'deny',
  adminSessionToken = getAdminSessionToken(),
): Promise<{ ok: boolean; status?: string; error?: string }> {
  return postGateway<{ ok: boolean; status?: string; error?: string }>(gatewayUrl, {
    action: 'resolve_pending',
    adminSessionToken: adminSessionToken ?? '',
    requestId,
    decision,
  });
}

export function sendTestAccessEmail(
  gatewayUrl: string,
  method: AccessMethod,
  adminSessionToken = getAdminSessionToken(),
): Promise<{ ok: boolean; sentTo?: string; method?: string; error?: string }> {
  return postGateway<{ ok: boolean; sentTo?: string; method?: string; error?: string }>(gatewayUrl, {
    action: 'send_test_email',
    adminSessionToken: adminSessionToken ?? '',
    method,
  });
}

export function parseAccessDecisionHash(hash: string): AccessDecisionParams | null {
  const cleaned = (hash || '').trim();
  const match = cleaned.match(/^#\/?access-decision(?:\?(.*))?$/i);
  if (!match) return null;
  const params = new URLSearchParams(match[1] ?? '');
  const actionRaw = (params.get('action') ?? '').trim().toLowerCase();
  if (actionRaw !== 'approve' && actionRaw !== 'deny') return null;
  const isTest = params.get('test') === '1';
  const id = (params.get('id') ?? '').trim();
  const token = (params.get('token') ?? '').trim();
  if (!isTest && (!id || !token)) return null;
  return {
    action: actionRaw,
    id,
    token,
    ...(isTest ? { isTest: true } : {}),
  };
}

export function submitAccessDecision(
  gatewayUrl: string,
  decision: 'approve' | 'deny',
  requestId: string,
  token: string,
): Promise<AccessDecisionResult> {
  return postGateway<AccessDecisionResult>(gatewayUrl, {
    action: 'decide',
    decision,
    requestId,
    token,
  });
}
