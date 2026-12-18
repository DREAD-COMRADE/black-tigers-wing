import { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { hashPasscode } from '../utils/csv';
import { notify } from '../utils/feedback';

interface PasscodeLockProps {
  studioName: string;
  tamilName?: string;
  passcodeHash: string;
  showSplash?: boolean;
  onSplashComplete?: () => void;
  onUnlock: () => void;
}

export function PasscodeLock({
  studioName,
  tamilName = 'கரும்புலிகள் பிரிவு',
  passcodeHash,
  showSplash = false,
  onSplashComplete,
  onUnlock,
}: PasscodeLockProps) {
  const [splashing, setSplashing] = useState(showSplash);
  const [pin, setPin] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!splashing) return;
    const timer = window.setTimeout(() => {
      setSplashing(false);
      onSplashComplete?.();
    }, 1500);

    function skipSplash() {
      window.clearTimeout(timer);
      setSplashing(false);
      onSplashComplete?.();
    }

    window.addEventListener('keydown', skipSplash, { once: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', skipSplash);
    };
  }, [splashing, onSplashComplete]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = pin.trim();
    if (!trimmed) {
      setError('Please enter your studio password.');
      return;
    }
    const hashed = await hashPasscode(trimmed);
    if (hashed === passcodeHash) {
      setError('');
      setPin('');
      notify.success('Studio unlocked', `Welcome to ${studioName}`);
      onUnlock();
    } else {
      setError('Incorrect password. Please try again.');
    }
  }

  if (splashing) {
    return (
      <div
        role="button"
        tabIndex={0}
        aria-label="Skip intro splash screen"
        onClick={() => {
          setSplashing(false);
          onSplashComplete?.();
        }}
        onKeyDown={() => {
          setSplashing(false);
          onSplashComplete?.();
        }}
        className="min-h-screen bg-black text-zinc-100 flex flex-col items-center justify-center p-6 cursor-pointer select-none animate-fade-in"
      >
        <div className="flex flex-col items-center text-center space-y-5 max-w-lg animate-modal-in">
          <img
            src="./splash-black-tigers.png"
            alt={`${studioName} (${tamilName})`}
            className="w-[78vw] max-w-md max-h-[52vh] object-contain mx-auto"
          />
          <div className="space-y-1.5">
            <h1 className="text-xl sm:text-2xl font-semibold tracking-[0.18em] uppercase text-zinc-100">
              {studioName}
            </h1>
            <p className="text-sm sm:text-base font-medium text-amber-400/80 tracking-wide">
              {tamilName}
            </p>
          </div>
          <div className="w-44 h-1 rounded-full bg-zinc-900 overflow-hidden border border-zinc-800">
            <div className="h-full w-full bg-amber-600/80 animate-pulse" />
          </div>
          <p className="text-[11px] uppercase tracking-widest text-zinc-600">
            Initializing secure portal · Click anywhere to continue
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-zinc-100 flex flex-col items-center justify-center p-4 sm:p-6 animate-fade-in">
      <div className="w-full max-w-md flex flex-col items-center space-y-6 animate-modal-in">
        <div className="text-center space-y-2">
          <img
            src="./splash-black-tigers.png"
            alt={`${studioName} (${tamilName})`}
            className="h-32 sm:h-40 w-auto object-contain mx-auto"
          />
          <h1 className="text-xl sm:text-2xl font-semibold tracking-[0.14em] uppercase text-zinc-100">
            {studioName}
          </h1>
          <p className="text-sm font-medium text-amber-400/80">{tamilName}</p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="w-full border border-zinc-800 bg-zinc-950/95 rounded-2xl p-6 space-y-4 shadow-2xl"
        >
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg border border-amber-800/45 bg-amber-950/30 flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4 text-amber-300/90" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Studio Access Portal</h2>
              <p className="text-xs text-zinc-400">
                Authorized personnel only. Enter password to unlock.
              </p>
            </div>
          </div>

          <div>
            <label htmlFor="studio-password-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Password
            </label>
            <div className="relative flex items-center">
              <input
                id="studio-password-input"
                type={showPassword ? 'text' : 'password'}
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value);
                  if (error) setError('');
                }}
                autoComplete="current-password"
                autoFocus
                placeholder="Enter studio password"
                className="w-full pl-3 pr-10 py-2 text-sm bg-black border border-zinc-700 text-zinc-100 placeholder-zinc-500 rounded-lg focus:outline-none focus:border-zinc-300 focus:ring-2 focus:ring-zinc-400/25"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 p-1 rounded-md text-zinc-400 hover:text-zinc-100 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-rose-400/90 underline">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="w-full py-2.5 text-sm font-medium rounded-lg bg-zinc-100 text-zinc-950 hover:bg-white border border-zinc-100 inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
          >
            <Lock className="w-4 h-4" />
            <span>Unlock Studio</span>
          </button>
        </form>
      </div>
    </div>
  );
}
