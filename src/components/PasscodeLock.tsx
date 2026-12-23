import { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { Modal } from './Modal';
import { useTheme } from './ThemeContext';
import { notify } from '../utils/feedback';

export interface AdminGateCardProps {
  studioName: string;
  tamilName?: string;
  sectionLabel?: string;
  onVerifyPassword: (password: string) => Promise<void>;
  onUnlock: () => void;
  onBackToOverview?: () => void;
  compact?: boolean;
}

export function AdminGateCard({
  studioName,
  tamilName = '',
  sectionLabel,
  onVerifyPassword,
  onUnlock,
  onBackToOverview,
  compact = false,
}: AdminGateCardProps) {
  const t = useTheme();
  const [pin, setPin] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = pin.trim();
    if (!trimmed) {
      setError('Please enter the admin password.');
      return;
    }
    setChecking(true);
    setError('');
    try {
      await onVerifyPassword(trimmed);
      setPin('');
      notify.success('Vault decrypted', 'Full studio controls unlocked in memory');
      onUnlock();
    } catch {
      setError('Incorrect admin password or corrupted vault.');
    } finally {
      setChecking(false);
    }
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

      <form
        onSubmit={handleSubmit}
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
            <Lock className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold">Admin Access Required</h3>
            <p className={`text-xs mt-0.5 leading-relaxed ${t.muted}`}>
              {sectionLabel
                ? `${sectionLabel} contains detailed studio records and editing tools. Public Overview stays open to everyone.`
                : 'Enter the admin password to view detailed insights, team records, hardware procurement, and editing controls.'}
            </p>
          </div>
        </div>

        <div>
          <label htmlFor="admin-password-input" className="block text-xs font-medium mb-1.5">
            Admin Password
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
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium underline">
            {error}
          </p>
        )}

        <div className="flex flex-col gap-2">
          <button
            type="submit"
            disabled={checking}
            className={`w-full py-2.5 text-sm ${t.btnPrimary} cursor-pointer`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{checking ? 'Decrypting vault...' : 'Unlock Admin Vault'}</span>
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
  );
}

interface AdminLoginModalProps {
  open: boolean;
  studioName: string;
  tamilName?: string;
  onVerifyPassword: (password: string) => Promise<void>;
  onClose: () => void;
  onUnlock: () => void;
}

export function AdminLoginModal({
  open,
  studioName,
  tamilName,
  onVerifyPassword,
  onClose,
  onUnlock,
}: AdminLoginModalProps) {
  return (
    <Modal
      open={open}
      title="Admin Vault Login"
      subtitle="Decrypt studio vault locally in memory (AES-256-GCM)"
      onClose={onClose}
      maxWidth="max-w-md"
    >
      <AdminGateCard
        studioName={studioName}
        tamilName={tamilName}
        onVerifyPassword={onVerifyPassword}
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
