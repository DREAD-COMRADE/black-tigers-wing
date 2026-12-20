import { AlertTriangle } from 'lucide-react';
import { Modal } from './Modal';
import { useTheme } from './ThemeContext';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const t = useTheme();
  return (
    <Modal open={open} title={title} onClose={onCancel} maxWidth="max-w-md">
      <div className="space-y-5 text-sm">
        <div className="flex items-start gap-3">
          <div
            className={`shrink-0 h-9 w-9 rounded-lg border flex items-center justify-center ${t.surfaceMuted}`}
          >
            <AlertTriangle className="w-4 h-4" />
          </div>
          <p className={`text-xs leading-relaxed pt-1 ${t.muted}`}>{message}</p>
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className={`px-3 py-1.5 text-xs ${t.btnSecondary} cursor-pointer`}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-1.5 text-xs ${t.btnPrimary} cursor-pointer`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
