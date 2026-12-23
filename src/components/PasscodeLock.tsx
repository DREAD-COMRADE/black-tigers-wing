import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  MailCheck,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  X,
} from 'lucide-react';
import { Modal } from './Modal';
import { useTheme } from './ThemeContext';
import { notify } from '../utils/feedback';
import {
  cancelAccessRequest,
  getDeviceSummary,
  getOrCreateStationId,
  isAllowedGatewayUrl,
  loadAccessConfig,
  pollAccessRequest,
  requestAdminAccess,
  setLocalGatewayUrlOverride,
  type AccessGatewayConfig,
} from '../utils/accessGateway';
import type { AccessMethod } from '../utils/accessEmailTemplate';

export interface ApprovalMeta {
  method: AccessMethod | string;
  station: string;
}

export interface AdminGateCardProps {
  studioName: string;
  tamilName?: string;
  sectionLabel?: string;
  onApproveVaultKey: (
    vaultKey: string,
    adminSessionToken: string | null,
    meta: ApprovalMeta,
  ) => Promise<void>;
  onUnlock: () => void;
  onBackToOverview?: () => void;
  compact?: boolean;
}

type GateTab = 'password' | 'request';
type GatePhase = 'form' | 'waiting' | 'denied' | 'expired';

interface PendingState {
  requestId: string;
  pollSecret: string;
  authCode: string;
  station: string;
  method: AccessMethod | string;
  timeZ: string;
  expiresAt: number;
}

function formatCountdown(expiresAt: number, now: number): string {
  const remainingSec = Math.max(0, Math.ceil((expiresAt - now) / 1000));
  const mm = String(Math.floor(remainingSec / 60)).padStart(2, '0');
  const ss = String(remainingSec % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function AdminGateCard({
  studioName,
  tamilName = '',
  sectionLabel,
  onApproveVaultKey,
  onUnlock,
  onBackToOverview,
  compact = false,
}: AdminGateCardProps) {
  const t = useTheme();
  const [config, setConfig] = useState<AccessGatewayConfig | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [tab, setTab] = useState<GateTab>('password');
  const [phase, setPhase] = useState<GatePhase>('form');
  const [pin, setPin] = useState('');
  const [note, setNote] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [pending, setPending] = useState<PendingState | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showGatewayForm, setShowGatewayForm] = useState(false);
  const [gatewayDraft, setGatewayDraft] = useState('');
  const stationId = getOrCreateStationId();
  const pollingBusyRef = useRef(false);
  const unmountedRef = useRef(false);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  const refreshConfig = useCallback(async () => {
    setLoadingConfig(true);
    try {
      const cfg = await loadAccessConfig();
      if (!unmountedRef.current) {
        setConfig(cfg);
        setGatewayDraft(cfg.gatewayUrl);
      }
    } finally {
      if (!unmountedRef.current) setLoadingConfig(false);
    }
  }, []);

  useEffect(() => {
    void refreshConfig();
  }, [refreshConfig]);

  // Countdown tick while waiting for admin approval
  useEffect(() => {
    if (phase !== 'waiting' || !pending) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (now >= pending.expiresAt) {
        setPhase('expired');
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, pending]);

  // Poll approval gateway every 2.5 seconds while waiting
  useEffect(() => {
    if (phase !== 'waiting' || !pending || !config?.gatewayUrl) return;
    const activeGatewayUrl = config.gatewayUrl;
    const activePending = pending;
    let cancelled = false;

    async function checkOnce() {
      if (pollingBusyRef.current || cancelled) return;
      pollingBusyRef.current = true;
      try {
        const res = await pollAccessRequest(
          activeGatewayUrl,
          activePending.requestId,
          activePending.pollSecret,
        );
        if (cancelled || unmountedRef.current) return;

        if (res.status === 'approved' && res.vaultKey) {
          try {
            await onApproveVaultKey(res.vaultKey, res.adminSessionToken ?? null, {
              method: res.method ?? activePending.method,
              station: res.station ?? activePending.station,
            });
            setPin('');
            setPending(null);
            notify.success(
              'Access authorized',
              `${activePending.method} approved · Vault decrypted in memory`,
            );
            onUnlock();
          } catch (decryptErr) {
            setPhase('form');
            setPending(null);
            setError(
              decryptErr instanceof Error
                ? decryptErr.message
                : 'Vault decryption failed after authorization.',
            );
          }
          return;
        }

        if (res.status === 'denied') {
          setPhase('denied');
          notify.error('Access denied', 'Admin rejected this verification request.');
          return;
        }

        if (res.status === 'expired' || res.status === 'consumed' || res.status === 'cancelled') {
          setPhase('expired');
          return;
        }
      } catch {
        // Keep waiting quietly across transient network blips
      } finally {
        pollingBusyRef.current = false;
      }
    }

    const timer = window.setInterval(() => {
      void checkOnce();
    }, 2500);
    void checkOnce();

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [phase, pending, config?.gatewayUrl, onApproveVaultKey, onUnlock]);

  async function handleSaveGatewayUrl(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const trimmed = gatewayDraft.trim();
    if (!isAllowedGatewayUrl(trimmed)) {
      setError(
        'Enter a valid Google Apps Script URL (https://script.google.com/macros/s/.../exec).',
      );
      return;
    }
    try {
      setLocalGatewayUrlOverride(trimmed);
      setShowGatewayForm(false);
      await refreshConfig();
      notify.success('Gateway URL saved', 'Connected locally in this browser');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid gateway URL.');
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    const gatewayUrl = config?.gatewayUrl ?? '';
    if (!gatewayUrl) {
      setShowGatewayForm(true);
      setError('Approval gateway URL is not configured yet.');
      return;
    }

    if (tab === 'password' && !pin.trim()) {
      setError('Please enter the admin password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await requestAdminAccess(gatewayUrl, {
        kind: tab === 'password' ? 'password' : 'passwordless',
        station: stationId,
        device: getDeviceSummary(),
        note: note.trim(),
        password: tab === 'password' ? pin.trim() : undefined,
      });

      if (!res.ok) {
        setError(res.error || 'Access request rejected.');
        return;
      }

      if (res.status === 'approved' && res.vaultKey) {
        await onApproveVaultKey(res.vaultKey, res.adminSessionToken ?? null, {
          method: res.method ?? 'PWD ENTRY',
          station: res.station ?? stationId,
        });
        setPin('');
        notify.success('Vault decrypted', 'Full studio controls unlocked in memory');
        onUnlock();
        return;
      }

      if (res.status === 'pending' && res.requestId && res.pollSecret) {
        setPending({
          requestId: res.requestId,
          pollSecret: res.pollSecret,
          authCode: res.authCode || 'AUTH-SEC // 01',
          station: res.station || stationId,
          method: res.method || (tab === 'password' ? 'PWD ENTRY' : 'ADMIN REQ [NO PWD]'),
          timeZ: res.timeZ || '',
          expiresAt: res.expiresAt || Date.now() + 10 * 60 * 1000,
        });
        setNowMs(Date.now());
        setPin('');
        setPhase('waiting');
        notify.info(
          'Approval email sent',
          `Waiting for authorization from ${config?.adminEmail ?? 'dreadcomrade@gmail.com'}`,
        );
        return;
      }

      setError('Unexpected response from approval gateway.');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to reach approval gateway. Check your connection.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelWaiting() {
    if (pending && config?.gatewayUrl) {
      void cancelAccessRequest(config.gatewayUrl, pending.requestId, pending.pollSecret).catch(
        () => undefined,
      );
    }
    setPending(null);
    setPhase('form');
    setError('');
  }

  const adminEmail = config?.adminEmail || 'dreadcomrade@gmail.com';
  const gatewayMissing = !loadingConfig && !config?.gatewayUrl;

  if (phase === 'waiting' && pending) {
    return (
      <div
        className={
          compact
            ? 'w-full space-y-4'
            : 'w-full max-w-md mx-auto py-8 sm:py-12 flex flex-col items-center animate-fade-in'
        }
      >
        <div className="relative w-full bg-zinc-950 text-zinc-100 border border-zinc-700/80 p-6 sm:p-7 shadow-2xl">
          {/* Corner brackets */}
          <span className="pointer-events-none absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t-2 border-l-2 border-zinc-500" />
          <span className="pointer-events-none absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t-2 border-r-2 border-zinc-500" />
          <span className="pointer-events-none absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b-2 border-l-2 border-zinc-500" />
          <span className="pointer-events-none absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b-2 border-r-2 border-zinc-500" />

          <div className="flex justify-end mb-2">
            <span className="font-mono text-[10px] tracking-[0.14em] text-zinc-400">
              {pending.authCode}
            </span>
          </div>

          <div className="flex flex-col items-center text-center space-y-2">
            <img
              src="./icons/auth-shield.png"
              alt="Access Verification Shield"
              className="w-12 h-12 object-contain"
            />
            <h3 className="text-lg sm:text-xl font-bold tracking-[0.14em] uppercase">
              Waiting for Confirmation
            </h3>
            <p className="font-mono text-[11px] tracking-[0.16em] text-zinc-400 uppercase">
              Admin Console Verification
            </p>
          </div>

          <div className="mt-6 border-t border-zinc-800 divide-y divide-zinc-800 font-mono text-xs">
            <div className="py-3 flex items-center gap-3">
              <span className="text-zinc-400 w-24 shrink-0 text-[11px] tracking-wider">
                &bull; STATION:
              </span>
              <span className="text-zinc-100 font-semibold truncate">{pending.station}</span>
            </div>
            <div className="py-3 flex items-center gap-3">
              <span className="text-zinc-400 w-24 shrink-0 text-[11px] tracking-wider">
                &bull; METHOD:
              </span>
              <span className="text-zinc-100 font-semibold">{pending.method}</span>
            </div>
            <div className="py-3 flex items-center gap-3">
              <span className="text-zinc-400 w-24 shrink-0 text-[11px] tracking-wider">
                &bull; TIME:
              </span>
              <span className="text-zinc-100 font-semibold">
                {pending.timeZ}{' '}
                <span className="text-zinc-400 font-normal text-[11px]">
                  ({formatCountdown(pending.expiresAt, nowMs)} left)
                </span>
              </span>
            </div>
          </div>

          <div className="mt-5 px-3 py-2.5 border border-zinc-800 bg-zinc-900/70 flex items-center justify-center gap-2 text-[11px] font-mono text-zinc-300">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <span>Awaiting approval email at {adminEmail}</span>
          </div>

          <p className="mt-3 text-center text-[11px] text-zinc-400 leading-relaxed">
            The vault stays encrypted until <strong>AUTHORIZE</strong> is clicked in the email.
            This screen unlocks automatically once approved.
          </p>

          <button
            type="button"
            onClick={handleCancelWaiting}
            className="mt-5 w-full py-2.5 text-xs font-mono uppercase tracking-[0.14em] border border-zinc-600 text-zinc-200 hover:bg-zinc-900 transition-colors cursor-pointer flex items-center justify-center gap-2"
          >
            <X className="w-3.5 h-3.5" />
            <span>Cancel Request</span>
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'denied' || phase === 'expired') {
    const isDenied = phase === 'denied';
    return (
      <div
        className={
          compact
            ? 'w-full space-y-4'
            : 'w-full max-w-md mx-auto py-8 sm:py-12 flex flex-col items-center animate-fade-in'
        }
      >
        <div className="relative w-full bg-zinc-950 text-zinc-100 border border-zinc-700/80 p-6 sm:p-7 shadow-2xl space-y-5">
          <span className="pointer-events-none absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t-2 border-l-2 border-zinc-500" />
          <span className="pointer-events-none absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t-2 border-r-2 border-zinc-500" />
          <span className="pointer-events-none absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b-2 border-l-2 border-zinc-500" />
          <span className="pointer-events-none absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b-2 border-r-2 border-zinc-500" />

          <div className="flex flex-col items-center text-center space-y-2 pt-2">
            {isDenied ? (
              <ShieldOff className="w-10 h-10 text-zinc-200" />
            ) : (
              <ShieldAlert className="w-10 h-10 text-zinc-300" />
            )}
            <h3 className="text-xl font-bold tracking-[0.14em] uppercase">
              {isDenied ? 'Access Denied' : 'Request Expired'}
            </h3>
            <p className="font-mono text-[11px] tracking-[0.14em] text-zinc-400 uppercase">
              {isDenied ? 'Verification Rejected · Vault Sealed' : 'Verification Window Closed'}
            </p>
            <p className="text-xs text-zinc-400 leading-relaxed max-w-xs pt-1">
              {isDenied
                ? 'The admin denied this login request. No decryption key was released.'
                : 'This approval request timed out or was cancelled before authorization.'}
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                setPending(null);
                setError('');
                setPhase('form');
              }}
              className="w-full py-2.5 text-xs font-mono uppercase tracking-[0.14em] bg-zinc-100 text-zinc-950 hover:bg-white font-semibold transition-colors cursor-pointer"
            >
              Submit New Request
            </button>
            {onBackToOverview && (
              <button
                type="button"
                onClick={onBackToOverview}
                className="w-full py-2 text-xs font-mono uppercase tracking-[0.12em] border border-zinc-700 text-zinc-300 hover:bg-zinc-900 transition-colors cursor-pointer"
              >
                Back to Public Overview
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={
        compact
          ? 'w-full space-y-4'
          : 'w-full max-w-md mx-auto py-8 sm:py-12 flex flex-col items-center space-y-5 animate-fade-in'
      }
    >
      {!compact && (
        <div className="text-center space-y-2">
          <img
            src="./splash-black-tigers.png"
            alt={tamilName ? `${studioName} (${tamilName})` : studioName}
            className="h-24 sm:h-28 w-auto object-contain mx-auto"
          />
          <h2 className="text-lg font-semibold tracking-tight">{studioName}</h2>
          {tamilName && <p className={`text-xs ${t.muted}`}>{tamilName}</p>}
        </div>
      )}

      <div
        className={
          compact
            ? 'space-y-4'
            : `w-full border rounded-2xl p-6 space-y-4 shadow-xl ${t.surface}`
        }
      >
        <div className="flex items-start gap-3">
          <div
            className={`h-9 w-9 rounded-lg border flex items-center justify-center shrink-0 ${t.surfaceMuted}`}
          >
            <img
              src="./icons/auth-shield.png"
              alt="Shield"
              className="w-5 h-5 object-contain"
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Admin Access Verification</h3>
              <span className="font-mono text-[10px] px-1.5 py-0.5 border border-zinc-700 rounded text-zinc-400">
                {stationId}
              </span>
            </div>
            <p className={`text-xs mt-0.5 leading-relaxed ${t.muted}`}>
              {sectionLabel
                ? `${sectionLabel} requires email approval from ${adminEmail}.`
                : `Both password entry and passwordless requests require email authorization from ${adminEmail}.`}
            </p>
          </div>
        </div>

        {/* Mode switch tabs */}
        <div
          className={`grid grid-cols-2 gap-1 p-1 rounded-lg border ${t.border} ${t.surfaceMuted}`}
          role="tablist"
          aria-label="Login method"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'password'}
            onClick={() => {
              setTab('password');
              setError('');
            }}
            className={`py-2 px-2 text-xs font-medium rounded-md flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              tab === 'password' ? t.btnPrimary : `${t.muted} hover:opacity-85`
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Password Entry</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'request'}
            onClick={() => {
              setTab('request');
              setError('');
            }}
            className={`py-2 px-2 text-xs font-medium rounded-md flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              tab === 'request' ? t.btnPrimary : `${t.muted} hover:opacity-85`
            }`}
          >
            <MailCheck className="w-3.5 h-3.5" />
            <span>Request Admin</span>
          </button>
        </div>

        {gatewayMissing && (
          <div className={`p-3 rounded-lg border ${t.border} ${t.surfaceMuted} space-y-2 text-xs`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-medium">Approval gateway URL not configured yet</p>
                <p className={`text-[11px] mt-0.5 ${t.muted}`}>
                  Connect your deployed Google Apps Script Web App URL to enable email approval.
                  The vault cannot be decrypted without server confirmation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGatewayForm((v) => !v)}
                className="text-[11px] underline shrink-0 cursor-pointer"
              >
                {showGatewayForm ? 'Hide' : 'Connect'}
              </button>
            </div>
          </div>
        )}

        {showGatewayForm && (
          <form onSubmit={handleSaveGatewayUrl} className="space-y-2 p-3 rounded-lg border border-zinc-700 bg-zinc-950/60">
            <label htmlFor="gateway-url-input" className="block text-[11px] font-medium">
              Google Apps Script Web App URL
            </label>
            <input
              id="gateway-url-input"
              type="url"
              value={gatewayDraft}
              onChange={(e) => setGatewayDraft(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              className={`w-full px-3 py-1.5 text-xs font-mono ${t.input}`}
              required
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowGatewayForm(false)}
                className={`px-2.5 py-1 text-[11px] ${t.btnSecondary} cursor-pointer`}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`px-3 py-1 text-[11px] ${t.btnPrimary} cursor-pointer`}
              >
                Save URL
              </button>
            </div>
          </form>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {tab === 'password' ? (
            <div>
              <label htmlFor="admin-password-input" className="block text-xs font-medium mb-1.5">
                Admin Password <span className={`font-mono text-[10px] ${t.muted}`}>(PWD ENTRY)</span>
              </label>
              <div className="relative flex items-center">
                <input
                  id="admin-password-input"
                  type={showPassword ? 'text' : 'password'}
                  value={pin}
                  onChange={(e) => {
                    setPin(e.target.value);
                    if (error) setError('');
                  }}
                  autoComplete="current-password"
                  autoFocus
                  placeholder="Enter admin password"
                  className={`w-full pl-3 pr-10 py-2 text-sm ${t.input}`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className={`absolute right-2 p-1 rounded-md ${t.muted} hover:opacity-80 cursor-pointer`}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className={`text-[11px] mt-1 ${t.muted}`}>
                Even with a valid password, a confirmation email is sent to {adminEmail}.
              </p>
            </div>
          ) : (
            <div className={`p-3 rounded-lg border ${t.border} ${t.surfaceMuted} space-y-1 text-xs`}>
              <p className="font-mono text-[11px] tracking-wider font-semibold">
                METHOD: ADMIN REQ [NO PWD]
              </p>
              <p className={`text-[11px] leading-relaxed ${t.muted}`}>
                Send an approval email to <strong>{adminEmail}</strong>. Once approved, this
                terminal unlocks automatically without needing a password.
              </p>
            </div>
          )}

          <div>
            <label htmlFor="admin-station-note" className="block text-xs font-medium mb-1">
              Station / Requester Note <span className={t.muted}>(optional)</span>
            </label>
            <input
              id="admin-station-note"
              type="text"
              maxLength={80}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g., Founder Laptop · Checking payroll"
              className={`w-full px-3 py-1.5 text-xs ${t.input}`}
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium underline">
              {error}
            </p>
          )}

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="submit"
              disabled={submitting || loadingConfig || gatewayMissing}
              className={`w-full py-2.5 text-sm ${t.btnPrimary} cursor-pointer`}
            >
              {tab === 'password' ? (
                <ShieldCheck className="w-4 h-4" />
              ) : (
                <MailCheck className="w-4 h-4" />
              )}
              <span>
                {submitting
                  ? 'Sending verification email...'
                  : tab === 'password'
                    ? 'Verify & Request Approval'
                    : 'Request Login from Admin'}
              </span>
            </button>
            {onBackToOverview && (
              <button
                type="button"
                onClick={onBackToOverview}
                className={`w-full py-2 text-xs ${t.btnSecondary} cursor-pointer`}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Public Overview</span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

interface AdminLoginModalProps {
  open: boolean;
  studioName: string;
  tamilName?: string;
  onApproveVaultKey: AdminGateCardProps['onApproveVaultKey'];
  onClose: () => void;
  onUnlock: () => void;
}

export function AdminLoginModal({
  open,
  studioName,
  tamilName,
  onApproveVaultKey,
  onClose,
  onUnlock,
}: AdminLoginModalProps) {
  return (
    <Modal
      open={open}
      title="Admin Console Verification"
      subtitle="Server-gated email approval · AES-256-GCM vault"
      onClose={onClose}
      maxWidth="max-w-md"
    >
      <AdminGateCard
        studioName={studioName}
        tamilName={tamilName}
        onApproveVaultKey={onApproveVaultKey}
        onUnlock={onUnlock}
        compact
      />
    </Modal>
  );
}

export function PasscodeLock(props: Omit<AdminGateCardProps, 'compact'>) {
  return (
    <div className="min-h-screen bg-black text-zinc-100 flex items-center justify-center p-4 sm:p-6">
      <AdminGateCard {...props} />
    </div>
  );
}
