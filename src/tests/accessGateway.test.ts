import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildAccessDecisionPageHtml,
  buildAccessRequestEmail,
  formatAuthSecTag,
  formatUtcZTime,
} from '../utils/accessEmailTemplate';
import {
  cancelAccessRequest,
  clearAdminSessionToken,
  getAdminSessionToken,
  isAllowedGatewayUrl,
  parseAccessDecisionHash,
  pollAccessRequest,
  requestAdminAccess,
  setAdminSessionToken,
  submitAccessDecision,
} from '../utils/accessGateway';
import { decryptVaultPayload, encryptVaultPayload } from '../utils/vaultCrypto';

const ROOT_DIR = path.resolve(process.cwd());

afterEach(() => {
  vi.restoreAllMocks();
  clearAdminSessionToken();
});

describe('accessEmailTemplate', () => {
  it('formats UTC Zulu time and AUTH-SEC header tags', () => {
    expect(formatUtcZTime(new Date('2026-12-23T07:42:00Z'))).toBe('0742Z');
    expect(formatAuthSecTag(4)).toBe('AUTH-SEC // 04');
    expect(formatAuthSecTag(12)).toBe('AUTH-SEC // 12');
  });

  it('builds tactical dark HUD HTML for ADMIN REQ [NO PWD] without inline SVG', () => {
    const email = buildAccessRequestEmail({
      authCode: 'AUTH-SEC // 04',
      station: 'TERMINAL-04',
      device: 'Chrome · Windows',
      method: 'ADMIN REQ [NO PWD]',
      timeZ: '0742Z',
      requestId: 'REQ-1234',
      ttlMinutes: 10,
      approveUrl: 'https://script.google.com/macros/s/test/exec?action=approve&id=1&token=a',
      denyUrl: 'https://script.google.com/macros/s/test/exec?action=deny&id=1&token=b',
    });

    expect(email.subject).toContain('AUTH-SEC // 04');
    expect(email.subject).toContain('ADMIN REQ [NO PWD]');
    expect(email.html).toContain('ACCESS REQUEST');
    expect(email.html).toContain('ADMIN CONSOLE VERIFICATION');
    expect(email.html).toContain('STATION:');
    expect(email.html).toContain('TERMINAL-04');
    expect(email.html).toContain('METHOD:');
    expect(email.html).toContain('ADMIN REQ [NO PWD]');
    expect(email.html).toContain('TIME:');
    expect(email.html).toContain('0742Z');
    expect(email.html).toContain('AUTHORIZE');
    expect(email.html).toContain('DENY');
    expect(email.html).toContain('action=approve');
    expect(email.html).toContain('action=deny');
    expect(email.html.toLowerCase()).not.toContain('<svg');
  });

  it('builds tactical dark HUD HTML for PWD ENTRY', () => {
    const email = buildAccessRequestEmail({
      authCode: 'AUTH-SEC // 05',
      station: 'TERMINAL-09',
      method: 'PWD ENTRY',
      timeZ: '0815Z',
      requestId: 'REQ-5678',
      ttlMinutes: 10,
      approveUrl: 'https://script.google.com/macros/s/test/exec?action=approve',
      denyUrl: 'https://script.google.com/macros/s/test/exec?action=deny',
    });

    expect(email.subject).toContain('PWD ENTRY');
    expect(email.html).toContain('PWD ENTRY');
    expect(email.html).toContain('AUTHORIZE');
    expect(email.html).toContain('DENY');
    expect(email.html.toLowerCase()).not.toContain('<svg');
  });

  it('omits AUTHORIZE and DENY buttons on PWD ENTRY [FAILED] alerts', () => {
    const email = buildAccessRequestEmail({
      authCode: 'AUTH-SEC // 06',
      station: 'TERMINAL-02',
      method: 'PWD ENTRY [FAILED]',
      timeZ: '0900Z',
      requestId: 'ALERT-99',
      ttlMinutes: 10,
    });

    expect(email.subject).toContain('ALERT');
    expect(email.html).toContain('SECURITY ALERT // ACCESS BLOCKED');
    expect(email.html).toContain('PWD ENTRY [FAILED]');
    expect(email.html).not.toContain('>AUTHORIZE<');
    expect(email.html).not.toContain('>DENY<');
    expect(email.html.toLowerCase()).not.toContain('<svg');
  });

  it('escapes untrusted HTML inside station/note fields', () => {
    const email = buildAccessRequestEmail({
      authCode: 'AUTH-SEC // 07',
      station: '<script>alert(1)</script>',
      note: '<b>evil</b>',
      method: 'ADMIN REQ [NO PWD]',
      timeZ: '0900Z',
      requestId: 'REQ-XSS',
      ttlMinutes: 10,
      approveUrl: 'https://example.com/a',
      denyUrl: 'https://example.com/d',
    });

    expect(email.html).not.toContain('<script>');
    expect(email.html).not.toContain('<b>evil</b>');
    expect(email.html).toContain('&lt;script&gt;');
  });

  it('renders tactical confirmation pages for approved, denied, and expired outcomes', () => {
    const approved = buildAccessDecisionPageHtml({
      outcome: 'approved',
      authCode: 'AUTH-SEC // 04',
      station: 'TERMINAL-04',
      method: 'ADMIN REQ [NO PWD]',
      timeZ: '0742Z',
    });
    expect(approved).toContain('ACCESS AUTHORIZED');
    expect(approved).toContain('STATUS: APPROVED');

    const denied = buildAccessDecisionPageHtml({
      outcome: 'denied',
      authCode: 'AUTH-SEC // 04',
      station: 'TERMINAL-04',
      method: 'PWD ENTRY',
      timeZ: '0742Z',
    });
    expect(denied).toContain('ACCESS DENIED');
    expect(denied).toContain('VAULT SEALED');

    const expired = buildAccessDecisionPageHtml({
      outcome: 'expired',
      authCode: 'AUTH-SEC // 04',
      station: 'TERMINAL-04',
      method: 'PWD ENTRY',
      timeZ: '0742Z',
    });
    expect(expired).toContain('REQUEST EXPIRED');
  });
});

describe('accessGateway client flows', () => {
  const MOCK_GW = 'https://script.google.com/macros/s/test-deployment/exec';

  it('validates allowed gateway URLs strictly', () => {
    expect(isAllowedGatewayUrl(MOCK_GW)).toBe(true);
    expect(isAllowedGatewayUrl('http://127.0.0.1:4174')).toBe(true);
    expect(isAllowedGatewayUrl('http://localhost:4174')).toBe(true);
    expect(isAllowedGatewayUrl('https://evil.example.com/exec')).toBe(false);
    expect(isAllowedGatewayUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedGatewayUrl('')).toBe(false);
  });

  it('completes passwordless request -> pending -> approved -> decrypts vault envelope', async () => {
    const masterKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    const envelope = await encryptVaultPayload({ version: 1, secretMarker: 'ok' }, masterKey, 10_000);

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            status: 'pending',
            requestId: 'REQ-1',
            authCode: 'AUTH-SEC // 01',
            station: 'TERMINAL-04',
            method: 'ADMIN REQ [NO PWD]',
            timeZ: '0742Z',
            expiresAt: Date.now() + 600_000,
            pollSecret: 'poll-secret-1',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, status: 'pending' }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            status: 'approved',
            vaultKey: masterKey,
            adminSessionToken: 'sess-token-1',
            method: 'ADMIN REQ [NO PWD]',
            station: 'TERMINAL-04',
          }),
          { status: 200 },
        ),
      );

    const req = await requestAdminAccess(MOCK_GW, {
      kind: 'passwordless',
      station: 'TERMINAL-04',
    });
    expect(req.ok).toBe(true);
    expect(req.status).toBe('pending');
    expect(req.method).toBe('ADMIN REQ [NO PWD]');

    const poll1 = await pollAccessRequest(MOCK_GW, req.requestId!, req.pollSecret!);
    expect(poll1.status).toBe('pending');
    expect(poll1.vaultKey).toBeUndefined();

    const poll2 = await pollAccessRequest(MOCK_GW, req.requestId!, req.pollSecret!);
    expect(poll2.status).toBe('approved');
    expect(poll2.vaultKey).toBe(masterKey);

    setAdminSessionToken(poll2.adminSessionToken);
    expect(getAdminSessionToken()).toBe('sess-token-1');

    const decrypted = await decryptVaultPayload<{ version: number; secretMarker: string }>(
      envelope,
      poll2.vaultKey!,
    );
    expect(decrypted.secretMarker).toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('rejects wrong password and keeps denied valid PWD ENTRY locked', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: false,
            code: 'INVALID_PASSWORD',
            error: 'Incorrect admin password.',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            status: 'pending',
            requestId: 'REQ-PWD',
            pollSecret: 'ps-2',
            method: 'PWD ENTRY',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, status: 'denied' }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, status: 'cancelled' }), { status: 200 }),
      );

    const wrong = await requestAdminAccess(MOCK_GW, {
      kind: 'password',
      station: 'TERMINAL-04',
      password: 'wrong-password',
    });
    expect(wrong.ok).toBe(false);
    expect(wrong.code).toBe('INVALID_PASSWORD');

    const validPending = await requestAdminAccess(MOCK_GW, {
      kind: 'password',
      station: 'TERMINAL-04',
      password: 'correct-password',
    });
    expect(validPending.ok).toBe(true);
    expect(validPending.status).toBe('pending');
    expect(validPending.vaultKey).toBeUndefined();

    const denied = await pollAccessRequest(MOCK_GW, 'REQ-PWD', 'ps-2');
    expect(denied.status).toBe('denied');
    expect(denied.vaultKey).toBeUndefined();

    const cancelled = await cancelAccessRequest(MOCK_GW, 'REQ-PWD', 'ps-2');
    expect(cancelled.status).toBe('cancelled');
  });

  it('parses #access-decision hashes cleanly and ignores unrelated hashes', () => {
    expect(
      parseAccessDecisionHash('#access-decision?action=approve&id=REQ-1&token=abc'),
    ).toEqual({ action: 'approve', id: 'REQ-1', token: 'abc' });
    expect(
      parseAccessDecisionHash('#/access-decision?action=deny&id=REQ-2&token=xyz'),
    ).toEqual({ action: 'deny', id: 'REQ-2', token: 'xyz' });
    expect(parseAccessDecisionHash('#access-decision?action=approve&test=1')).toEqual({
      action: 'approve',
      id: '',
      token: '',
      isTest: true,
    });
    expect(parseAccessDecisionHash('#access-decision?action=approve')).toBeNull();
    expect(parseAccessDecisionHash('#access-decision?action=maybe&id=1&token=a')).toBeNull();
    expect(parseAccessDecisionHash('#public/public')).toBeNull();
  });

  it('submits JSON decide request with credentials: omit', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          outcome: 'approved',
          authCode: 'AUTH-SEC // 09',
          station: 'TERMINAL-04',
          method: 'ADMIN REQ [NO PWD]',
          timeZ: '0830Z',
        }),
        { status: 200 },
      ),
    );

    const res = await submitAccessDecision(MOCK_GW, 'approve', 'REQ-9', 'tok-9');
    expect(res.ok).toBe(true);
    expect(res.outcome).toBe('approved');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0]!;
    expect(init?.credentials).toBe('omit');
    expect(JSON.parse(String(init?.body))).toEqual({
      action: 'decide',
      decision: 'approve',
      requestId: 'REQ-9',
      token: 'tok-9',
    });
  });
});

describe('committed access artifacts security audit', () => {
  it('ensures public/access-config.json has no secrets or localhost URLs', () => {
    const cfgPath = path.join(ROOT_DIR, 'public', 'access-config.json');
    expect(fs.existsSync(cfgPath)).toBe(true);
    const raw = fs.readFileSync(cfgPath, 'utf8');
    expect(raw).not.toContain('127.0.0.1');
    expect(raw).not.toContain('localhost');
    expect(raw).not.toContain('vaultMasterKey');
    expect(raw).not.toContain('adminPasswordHash');
    const envPwd = process.env.STUDIO_ADMIN_PASSWORD?.trim();
    if (envPwd) expect(raw).not.toContain(envPwd);
    const parsed = JSON.parse(raw) as {
      adminEmail: string;
      enforceServerApproval: boolean;
      requireApprovalForPassword: boolean;
    };
    expect(parsed.adminEmail).toBe('dreadcomrade@gmail.com');
    expect(parsed.enforceServerApproval).toBe(true);
    expect(parsed.requireApprovalForPassword).toBe(true);
  });

  it('ensures apps-script/Code.gs template contains only placeholders and zero real secrets', () => {
    const gsPath = path.join(ROOT_DIR, 'apps-script', 'Code.gs');
    expect(fs.existsSync(gsPath)).toBe(true);
    const raw = fs.readFileSync(gsPath, 'utf8');
    expect(raw).toContain('__VAULT_MASTER_KEY__');
    expect(raw).toContain('__ADMIN_PASSWORD_SALT__');
    expect(raw).toContain('__ADMIN_PASSWORD_HASH__');
    expect(raw).toContain("action === 'decide'");
    expect(raw).toContain('#access-decision?action=approve&id=');
    expect(raw).toContain('#access-decision?action=deny&id=');
    expect(raw).toContain('https://dread-comrade.github.io/black-tigers-wing/');
    expect(raw).not.toContain('127.0.0.1');
    const envPwd = process.env.STUDIO_ADMIN_PASSWORD?.trim();
    if (envPwd) expect(raw).not.toContain(envPwd);

    const secretsFile = path.join(ROOT_DIR, '.vault-source', 'access-secrets.json');
    if (fs.existsSync(secretsFile)) {
      const secrets = JSON.parse(fs.readFileSync(secretsFile, 'utf8')) as {
        vaultMasterKey: string;
        adminPasswordSalt: string;
        adminPasswordHash: string;
      };
      expect(raw).not.toContain(secrets.vaultMasterKey);
      expect(raw).not.toContain(secrets.adminPasswordSalt);
      expect(raw).not.toContain(secrets.adminPasswordHash);
    }
  });
});
