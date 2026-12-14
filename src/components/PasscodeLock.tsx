import { useState } from 'react';
import { useTheme } from './ThemeContext';
import { hashPasscode } from '../utils/csv';

interface PasscodeLockProps {
  studioName: string;
  passcodeHash: string;
  onUnlock: () => void;
}

export function PasscodeLock({ studioName, passcodeHash, onUnlock }: PasscodeLockProps) {
  const t = useTheme();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const hashed = await hashPasscode(pin.trim());
    if (hashed === passcodeHash) {
      setError('');
      setPin('');
      onUnlock();
    } else {
      setError('Incorrect passcode. Please try again.');
    }
  }

  return (
    <div className={`min-h-screen flex items-center justify-center p-6 ${t.page}`}>
      <form
        onSubmit={handleSubmit}
        className={`w-full max-w-sm border rounded p-6 space-y-4 ${t.surface}`}
      >
        <div>
          <p className={`text-xs uppercase tracking-widest ${t.muted}`}>{studioName}</p>
          <h1 className="text-xl font-semibold mt-1">Director Screen Lock</h1>
          <p className={`text-xs mt-1 ${t.muted}`}>
            Enter your studio passcode to access local financial records.
          </p>
        </div>

        <div>
          <label className="block text-xs font-medium mb-1">Passcode</label>
          <input
            type="password"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            autoFocus
            placeholder="Enter passcode"
            className={`w-full px-3 py-2 text-sm rounded ${t.input}`}
          />
        </div>

        {error && <p className="text-xs font-medium underline">{error}</p>}

        <button
          type="submit"
          className={`w-full py-2 text-sm rounded ${t.btnPrimary} cursor-pointer`}
        >
          Unlock Studio
        </button>
      </form>
    </div>
  );
}
