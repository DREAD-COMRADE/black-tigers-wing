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
      <div className="space-y-4 text-sm">
        <p className={`text-xs leading-relaxed ${t.muted}`}>{message}</p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
