import { type ReactNode, useEffect } from 'react';
import { useTheme } from './ThemeContext';

interface ModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  maxWidth?: string;
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidth = 'max-w-xl',
}: ModalProps) {
  const t = useTheme();

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidth} rounded border ${t.surface} shadow-2xl max-h-[90vh] flex flex-col`}
      >
        <div className={`flex items-start justify-between px-5 py-4 border-b ${t.border}`}>
          <div>
            <h3 className="text-base font-semibold tracking-tight">{title}</h3>
            {subtitle && <p className={`text-xs mt-0.5 ${t.muted}`}>{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`px-2.5 py-1 text-xs rounded ${t.btnSecondary} cursor-pointer`}
          >
            Close
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
