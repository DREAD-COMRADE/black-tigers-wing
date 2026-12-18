import { type ReactNode, useEffect } from 'react';
import { X } from 'lucide-react';
import { useTheme } from './ThemeContext';

interface ModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  maxWidth?: string;
  footer?: ReactNode;
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidth = 'max-w-xl',
  footer,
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 overflow-y-auto animate-fade-in"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidth} rounded-xl border ${t.surface} shadow-2xl max-h-[90vh] flex flex-col animate-modal-in`}
      >
        <div className={`flex items-start justify-between gap-3 px-5 py-4 border-b ${t.border}`}>
          <div className="min-w-0">
            <h3 className="text-base font-semibold tracking-tight">{title}</h3>
            {subtitle && <p className={`text-xs mt-0.5 ${t.muted}`}>{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className={`p-1.5 rounded-lg ${t.btnSecondary} cursor-pointer shrink-0`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
        {footer && (
          <div className={`px-5 py-3.5 border-t ${t.border} flex items-center justify-end gap-2`}>
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
