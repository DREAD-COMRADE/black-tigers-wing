import type { ReactNode } from 'react';
import { useTheme } from './ThemeContext';

interface ReadOnlyFieldProps {
  label: string;
  value: ReactNode;
  mono?: boolean;
  span?: 1 | 2 | 3;
}

export function ReadOnlyField({ label, value, mono = false, span = 1 }: ReadOnlyFieldProps) {
  const t = useTheme();
  const spanClass =
    span === 3 ? 'sm:col-span-3' : span === 2 ? 'sm:col-span-2' : '';

  const isEmpty = value === null || value === undefined || value === '';

  return (
    <div className={`py-1.5 border-b ${t.border} ${spanClass}`}>
      <dt className={`text-[11px] uppercase tracking-wider ${t.muted}`}>{label}</dt>
      <dd className={`text-sm mt-0.5 break-words ${mono ? 'font-mono' : ''}`}>
        {isEmpty ? '—' : value}
      </dd>
    </div>
  );
}
