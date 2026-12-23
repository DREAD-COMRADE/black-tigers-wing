import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Mail,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useTheme } from './ThemeContext';
import {
  buildAccessRequestEmail,
  formatIstTime,
  formatUtcZTime,
  type AccessMethod,
} from '../utils/accessEmailTemplate';
import {
  clearLocalGatewayUrlOverride,
  getAdminAccessState,
  getAdminSessionToken,
  getLocalGatewayUrlOverride,
  isAllowedGatewayUrl,
  loadAccessConfig,
  pingAccessGateway,
  resolvePendingAccessRequest,
  sendTestAccessEmail,
  setLocalGatewayUrlOverride,
  updateAccessPolicy,
  type AccessAuditEntry,
  type AccessGatewayConfig,
  type AccessPolicy,
  type PendingAccessRequest,
} from '../utils/accessGateway';
import { downloadTextFile } from '../utils/csv';
import { notify } from '../utils/feedback';

export function AccessSettingsPanel() {
  const t = useTheme();
  const [config, setConfig] = useState<AccessGatewayConfig | null>(null);
  const [gatewayDraft, setGatewayDraft] = useState('');
  const [hasLocalOverride, setHasLocalOverride] = useState(false);
  const [pingStatus, setPingStatus] = useState<{
    checked: boolean;
    ok: boolean;
    message: string;
  }>({ checked: false, ok: false, message: '' });

  const [policy, setPolicy] = useState<AccessPolicy>({
    adminEmail: 'dreadcomrade@gmail.com',
    allowPasswordlessRequest: true,
    requireApprovalForPassword: true,
    alertOnFailedPassword: true,
    requestTtlSeconds: 600,
  });
  const [pendingRequests, setPendingRequests] = useState<PendingAccessRequest[]>([]);
  const [auditLog, setAuditLog] = useState<AccessAuditEntry[]>([]);
  const [loadingState, setLoadingState] = useState(false);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [sendingTest, setSendingTest] = useState<AccessMethod | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [stateError, setStateError] = useState('');
  const [previewMethod, setPreviewMethod] = useState<AccessMethod>('ADMIN REQ [NO PWD]');
  const [showGuide, setShowGuide] = useState(false);

  const loadGatewayAndState = useCallback(async () => {
    const cfg = await loadAccessConfig();
    setConfig(cfg);
    setGatewayDraft(cfg.gatewayUrl);
    setHasLocalOverride(Boolean(getLocalGatewayUrlOverride()));
    setPolicy({
      adminEmail: cfg.adminEmail,
      allowPasswordlessRequest: cfg.allowPasswordlessRequest,
      requireApprovalForPassword: cfg.requireApprovalForPassword,
      alertOnFailedPassword: cfg.alertOnFailedPassword,
      requestTtlSeconds: cfg.requestTtlSeconds,
    });

    if (!cfg.gatewayUrl) return;
    setLoadingState(true);
    setStateError('');
    try {
      const token = getAdminSessionToken();
      if (!token) {
        const ping = await pingAccessGateway(cfg.gatewayUrl);
        if (ping.ok && ping.policy) {
          setPolicy(ping.policy);
        }
        setPingStatus({
          checked: true,
          ok: ping.ok,
          message: ping.ok
            ? `Online · ${ping.adminEmail ?? cfg.adminEmail}`
            : ping.error || 'Unable to reach gateway.',
        });
        setStateError('Re-authenticate via approval email to edit live policy or view audit logs.');
        return;
      }

      const state = await getAdminAccessState(cfg.gatewayUrl, token);
      if (state.ok) {
        if (state.policy) setPolicy(state.policy);
        setPendingRequests(state.pendingRequests ?? []);
        setAuditLog(state.auditLog ?? []);
        setPingStatus({
          checked: true,
          ok: true,
          message: `Connected · ${state.policy?.adminEmail ?? cfg.adminEmail}`,
        });
      } else {
        setStateError(state.error || 'Unable to fetch live access state.');
      }
    } catch (err) {
      setStateError(err instanceof Error ? err.message : 'Unable to reach approval gateway.');
    } finally {
      setLoadingState(false);
    }
  }, []);

  useEffect(() => {
    void loadGatewayAndState();
  }, [loadGatewayAndState]);

  async function handleSaveGatewayOverride(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = gatewayDraft.trim();
    if (trimmed && !isAllowedGatewayUrl(trimmed)) {
      notify.error(
        'Invalid gateway URL',
        'Use a Google Apps Script URL (https://script.google.com/macros/s/.../exec).',
      );
      return;
    }
    try {
      setLocalGatewayUrlOverride(trimmed);
      notify.success(
        trimmed ? 'Gateway URL saved locally' : 'Local gateway override cleared',
      );
      await loadGatewayAndState();
    } catch (err) {
      notify.error('Could not save URL', err instanceof Error ? err.message : undefined);
    }
  }

  async function handlePing() {
    const url = gatewayDraft.trim() || config?.gatewayUrl || '';
    if (!url) {
      setPingStatus({ checked: true, ok: false, message: 'No gateway URL configured.' });
      return;
    }
    try {
      const res = await pingAccessGateway(url);
      setPingStatus({
        checked: true,
        ok: res.ok,
        message: res.ok
          ? `Online · ${res.service ?? 'studio-access-gateway'} · ${res.adminEmail ?? ''}`
          : res.error || 'Gateway returned an error.',
      });
      if (res.ok) notify.success('Gateway online', res.adminEmail ?? undefined);
    } catch (err) {
      setPingStatus({
        checked: true,
        ok: false,
        message: err instanceof Error ? err.message : 'Ping failed.',
      });
    }
  }

  function handleDownloadAccessConfig() {
    const nextConfig: AccessGatewayConfig = {
      version: 1,
      gatewayUrl: (gatewayDraft.trim() || config?.gatewayUrl || '').trim(),
      adminEmail: policy.adminEmail.trim() || 'dreadcomrade@gmail.com',
      enforceServerApproval: true,
      allowPasswordlessRequest: policy.allowPasswordlessRequest,
      requireApprovalForPassword: policy.requireApprovalForPassword,
      alertOnFailedPassword: policy.alertOnFailedPassword,
      requestTtlSeconds: policy.requestTtlSeconds,
    };
    downloadTextFile(
      'access-config.json',
      JSON.stringify(nextConfig, null, 2),
      'application/json',
    );
    notify.success('access-config.json downloaded', 'Replace public/access-config.json and push');
  }

  async function handleSavePolicy(e: React.FormEvent) {
    e.preventDefault();
    if (!config?.gatewayUrl) {
      notify.error('Gateway not configured', 'Connect your Apps Script Web App URL first.');
      return;
    }
    setSavingPolicy(true);
    setStateError('');
    try {
      const res = await updateAccessPolicy(config.gatewayUrl, policy);
      if (!res.ok) {
        setStateError(res.error || 'Failed to update gateway policy.');
        return;
      }
      if (res.policy) setPolicy(res.policy);
      notify.success('Access policy saved to gateway', policy.adminEmail);
    } catch (err) {
      setStateError(err instanceof Error ? err.message : 'Failed to save policy.');
    } finally {
      setSavingPolicy(false);
    }
  }

  async function handleSendTest(method: AccessMethod) {
    if (!config?.gatewayUrl) {
      notify.error('Gateway not configured', 'Connect your Apps Script Web App URL first.');
      return;
    }
    setSendingTest(method);
    setStateError('');
    try {
      const res = await sendTestAccessEmail(config.gatewayUrl, method);
      if (!res.ok) {
        setStateError(res.error || 'Unable to send test email.');
        return;
      }
      notify.success(
        'Test email dispatched',
        `${method} sent to ${res.sentTo ?? policy.adminEmail}`,
      );
    } catch (err) {
      setStateError(err instanceof Error ? err.message : 'Unable to send test email.');
    } finally {
      setSendingTest(null);
    }
  }

  async function handleResolvePending(requestId: string, decision: 'approve' | 'deny') {
    if (!config?.gatewayUrl) return;
    setResolvingId(requestId);
    try {
      const res = await resolvePendingAccessRequest(config.gatewayUrl, requestId, decision);
      if (!res.ok) {
        setStateError(res.error || 'Could not resolve request.');
        return;
      }
      notify.success(
        decision === 'approve' ? 'Request authorized' : 'Request denied',
        requestId,
      );
      await loadGatewayAndState();
    } catch (err) {
      setStateError(err instanceof Error ? err.message : 'Could not resolve request.');
    } finally {
      setResolvingId(null);
    }
  }

  const emailPreview = useMemo(() => {
    const now = new Date();
    return buildAccessRequestEmail({
      authCode: 'AUTH-SEC // 04',
      station: 'TERMINAL-04',
      device: 'Chrome · Windows',
      note: 'Founder Laptop',
      method: previewMethod,
      timeZ: formatUtcZTime(now),
      timeIst: formatIstTime(now),
      requestId: 'PREVIEW-04',
      ttlMinutes: Math.max(1, Math.round(policy.requestTtlSeconds / 60)),
      approveUrl: '#preview-authorize',
      denyUrl: '#preview-deny',
      shieldIconUrl: './icons/auth-shield.png',
    });
  }, [previewMethod, policy.requestTtlSeconds]);

  const statusBadge = (status: string) => {
    if (status === 'approved') return t.badgeSuccess;
    if (status === 'pending') return t.badgeStrong;
    return t.badge;
  };

  return (
    <div className="space-y-4">
      {stateError && (
        <div className={`px-3 py-2 rounded-lg border text-xs ${t.bannerWarning}`}>
          {stateError}
        </div>
      )}

      {/* 1. Gateway Connection & 2. Email Approval Policy */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form
          onSubmit={handleSaveGatewayOverride}
          className={`border rounded-xl p-4 ${t.surface} space-y-3 text-sm`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold flex items-center gap-2">
                <ShieldCheck className="w-4 h-4" />
                <span>Approval Gateway Connection</span>
              </h4>
              <p className={`text-xs mt-0.5 ${t.muted}`}>
                Free Google Apps Script Web App holding the vault decryption key and sending
                approval emails from your Gmail.
              </p>
            </div>
            {pingStatus.checked && (
              <span className={`px-2 py-0.5 text-[10px] ${pingStatus.ok ? t.badgeSuccess : t.badge}`}>
                {pingStatus.ok ? 'Online' : 'Offline'}
              </span>
            )}
          </div>

          <div>
            <label htmlFor="settings-gateway-url" className="block text-xs font-medium mb-1">
              Gateway Web App URL
            </label>
            <input
              id="settings-gateway-url"
              type="url"
              value={gatewayDraft}
              onChange={(e) => setGatewayDraft(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              className={`w-full px-3 py-1.5 rounded text-xs font-mono ${t.input}`}
            />
            {hasLocalOverride && (
              <p className={`text-[11px] mt-1 ${t.muted}`}>
                Using a local browser override.{' '}
                <button
                  type="button"
                  onClick={() => {
                    clearLocalGatewayUrlOverride();
                    void loadGatewayAndState();
                  }}
                  className="underline cursor-pointer"
                >
                  Clear override
                </button>
              </p>
            )}
          </div>

          {pingStatus.checked && (
            <p className={`text-xs font-mono ${pingStatus.ok ? t.textSuccess : t.muted}`}>
              {pingStatus.message}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <button type="submit" className={`px-3 py-1.5 text-xs ${t.btnPrimary} cursor-pointer`}>
              Save Local URL
            </button>
            <button
              type="button"
              onClick={handlePing}
              className={`px-3 py-1.5 text-xs ${t.btnSecondary} cursor-pointer`}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Ping Gateway</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadAccessConfig}
              className={`px-3 py-1.5 text-xs ${t.btnSecondary} cursor-pointer`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download access-config.json</span>
            </button>
          </div>
        </form>

        <form
          onSubmit={handleSavePolicy}
          className={`border rounded-xl p-4 ${t.surface} space-y-3 text-sm`}
        >
          <div>
            <h4 className="text-sm font-semibold flex items-center gap-2">
              <Mail className="w-4 h-4" />
              <span>Email Approval Policy</span>
            </h4>
            <p className={`text-xs mt-0.5 ${t.muted}`}>
              Controls when confirmation emails are dispatched and which login methods are allowed.
            </p>
          </div>

          <div>
            <label htmlFor="settings-admin-email" className="block text-xs font-medium mb-1">
              Approver Admin Email
            </label>
            <input
              id="settings-admin-email"
              type="email"
              value={policy.adminEmail}
              onChange={(e) => setPolicy({ ...policy, adminEmail: e.target.value })}
              className={`w-full px-3 py-1.5 rounded text-xs ${t.input}`}
              required
            />
          </div>

          <div className="space-y-2 text-xs">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={policy.requireApprovalForPassword}
                onChange={(e) =>
                  setPolicy({ ...policy, requireApprovalForPassword: e.target.checked })
                }
                className="mt-0.5 accent-emerald-600"
              />
              <span>
                <strong>Require email approval for PWD ENTRY</strong>
                <span className={`block ${t.muted}`}>
                  Even with the correct password, show Waiting for Confirmation until authorized.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={policy.allowPasswordlessRequest}
                onChange={(e) =>
                  setPolicy({ ...policy, allowPasswordlessRequest: e.target.checked })
                }
                className="mt-0.5 accent-emerald-600"
              />
              <span>
                <strong>Allow ADMIN REQ [NO PWD]</strong>
                <span className={`block ${t.muted}`}>
                  Let visitors request passwordless login via your email approval button.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={policy.alertOnFailedPassword}
                onChange={(e) =>
                  setPolicy({ ...policy, alertOnFailedPassword: e.target.checked })
                }
                className="mt-0.5 accent-emerald-600"
              />
              <span>
                <strong>Alert on failed password attempts</strong>
                <span className={`block ${t.muted}`}>
                  Send a rate-limited PWD ENTRY [FAILED] security alert email.
                </span>
              </span>
            </label>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <label htmlFor="settings-request-ttl" className="font-medium whitespace-nowrap">
              Request Expiry
            </label>
            <select
              id="settings-request-ttl"
              value={policy.requestTtlSeconds}
              onChange={(e) =>
                setPolicy({ ...policy, requestTtlSeconds: Number(e.target.value) })
              }
              className={`px-2.5 py-1 rounded text-xs ${t.input}`}
            >
              <option value={300}>5 minutes</option>
              <option value={600}>10 minutes</option>
              <option value={900}>15 minutes</option>
            </select>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="submit"
              disabled={savingPolicy}
              className={`px-3 py-1.5 text-xs ${t.btnPrimary} cursor-pointer`}
            >
              {savingPolicy ? 'Saving...' : 'Save Policy to Gateway'}
            </button>
            <button
              type="button"
              disabled={sendingTest !== null}
              onClick={() => handleSendTest('ADMIN REQ [NO PWD]')}
              className={`px-2.5 py-1.5 text-xs ${t.btnSecondary} cursor-pointer`}
            >
              {sendingTest === 'ADMIN REQ [NO PWD]' ? 'Sending...' : 'Test Email (NO PWD)'}
            </button>
            <button
              type="button"
              disabled={sendingTest !== null}
              onClick={() => handleSendTest('PWD ENTRY')}
              className={`px-2.5 py-1.5 text-xs ${t.btnSecondary} cursor-pointer`}
            >
              {sendingTest === 'PWD ENTRY' ? 'Sending...' : 'Test Email (PWD ENTRY)'}
            </button>
          </div>
        </form>
      </div>

      {/* 3. Pending Requests & Access Audit Log */}
      <div className={`border rounded-xl p-4 ${t.surface} space-y-4 text-xs`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold">Pending Requests &amp; Access Audit Log</h4>
            <p className={t.muted}>
              Live verification queue and latest gateway events ({auditLog.length} recorded).
            </p>
          </div>
          <button
            type="button"
            disabled={loadingState}
            onClick={() => void loadGatewayAndState()}
            className={`px-3 py-1.5 text-xs ${t.btnSecondary} cursor-pointer`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingState ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {pendingRequests.length > 0 && (
          <div className={`p-3 rounded-lg border ${t.border} ${t.surfaceMuted} space-y-2`}>
            <p className="font-mono text-[11px] uppercase tracking-wider font-semibold">
              Active Pending Requests ({pendingRequests.length})
            </p>
            <div className="space-y-2">
              {pendingRequests.map((req) => (
                <div
                  key={req.requestId}
                  className={`flex flex-wrap items-center justify-between gap-2 p-2.5 rounded border ${t.border} ${t.surface}`}
                >
                  <div className="font-mono space-y-0.5">
                    <div className="font-semibold">
                      {req.station} · {req.method}
                    </div>
                    <div className={`text-[10px] ${t.muted}`}>
                      {req.authCode} · {req.timeZ}
                      {req.device ? ` · ${req.device}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={resolvingId === req.requestId}
                      onClick={() => handleResolvePending(req.requestId, 'approve')}
                      className={`px-2.5 py-1 text-[11px] ${t.btnPrimary} cursor-pointer`}
                    >
                      <Check className="w-3 h-3" />
                      <span>Authorize</span>
                    </button>
                    <button
                      type="button"
                      disabled={resolvingId === req.requestId}
                      onClick={() => handleResolvePending(req.requestId, 'deny')}
                      className={`px-2.5 py-1 text-[11px] ${t.btnSecondary} cursor-pointer`}
                    >
                      <X className="w-3 h-3" />
                      <span>Deny</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="max-h-64 overflow-y-auto overflow-x-auto">
          <table className="w-full min-w-[520px]">
            <thead>
              <tr className={`${t.tableHeader} text-left`}>
                <th className="py-2 px-2">Time</th>
                <th className="py-2 px-2">Code</th>
                <th className="py-2 px-2">Station</th>
                <th className="py-2 px-2">Method</th>
                <th className="py-2 px-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {auditLog.map((entry) => (
                <tr key={entry.id} className={`border-b ${t.border} last:border-b-0`}>
                  <td className="py-2 px-2 font-mono whitespace-nowrap">
                    {entry.timeZ || entry.time.slice(11, 16) + 'Z'}
                  </td>
                  <td className={`py-2 px-2 font-mono ${t.muted}`}>{entry.authCode || '—'}</td>
                  <td className="py-2 px-2 font-mono">
                    {entry.station}
                    {entry.device && (
                      <span className={`block text-[10px] ${t.muted}`}>{entry.device}</span>
                    )}
                  </td>
                  <td className="py-2 px-2 font-mono">{entry.method}</td>
                  <td className="py-2 px-2">
                    <span className={`px-2 py-0.5 text-[10px] uppercase ${statusBadge(entry.status)}`}>
                      {entry.status}
                    </span>
                  </td>
                </tr>
              ))}
              {auditLog.length === 0 && (
                <tr>
                  <td colSpan={5} className={`py-5 text-center ${t.muted}`}>
                    {config?.gatewayUrl
                      ? 'No access events recorded yet.'
                      : 'Connect your approval gateway to view live access events.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. Tactical Email Theme Preview & Setup Guide */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={`border rounded-xl p-4 ${t.surface} space-y-3`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold">Tactical Email Theme Preview</h4>
              <p className={`text-xs ${t.muted}`}>
                Exact HTML layout sent to <code>{policy.adminEmail}</code>.
              </p>
            </div>
            <div className="flex flex-wrap gap-1">
              {(
                [
                  ['ADMIN REQ [NO PWD]', 'NO PWD'],
                  ['PWD ENTRY', 'PWD'],
                  ['PWD ENTRY [FAILED]', 'FAILED'],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPreviewMethod(m)}
                  className={`px-2 py-1 text-[10px] font-mono rounded cursor-pointer ${
                    previewMethod === m ? t.tabActive : t.tabInactive
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <p className={`text-[11px] font-mono truncate ${t.muted}`}>
            Subject: {emailPreview.subject}
          </p>
          <iframe
            title="Access Email Preview"
            srcDoc={emailPreview.html}
            sandbox=""
            className="w-full h-[460px] rounded-lg border border-zinc-800 bg-[#0A0C0F]"
          />
        </div>

        <div className={`border rounded-xl p-4 ${t.surface} space-y-3 text-xs h-fit`}>
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className="w-full flex items-center justify-between text-left cursor-pointer"
          >
            <div>
              <h4 className="text-sm font-semibold">Google Apps Script Setup Guide</h4>
              <p className={t.muted}>Free 2-minute setup using your dreadcomrade@gmail.com account</p>
            </div>
            {showGuide ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showGuide && (
            <ol className={`list-decimal list-inside space-y-2 leading-relaxed pt-2 border-t ${t.border}`}>
              <li>
                Open <strong>script.google.com</strong> signed in as{' '}
                <strong>dreadcomrade@gmail.com</strong> and click <strong>New Project</strong>.
              </li>
              <li>
                Paste the contents of your local gitignored file{' '}
                <code>.vault-source/StudioAccessGateway.gs</code> into <code>Code.gs</code> and save.
              </li>
              <li>
                Select function <code>initializeProperties</code> in the toolbar and click{' '}
                <strong>Run</strong> once (approve the Gmail &amp; Mail permission prompt).
              </li>
              <li>
                Click <strong>Deploy → New deployment → Web app</strong>, set{' '}
                <strong>Execute as: Me</strong> and <strong>Who has access: Anyone</strong>, then
                paste the generated <code>https://script.google.com/macros/s/.../exec</code> URL on
                the left (and download <code>access-config.json</code> into <code>public/</code>).
              </li>
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}
