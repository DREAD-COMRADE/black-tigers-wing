import { toast } from 'sonner';

const canToast = () => typeof window !== 'undefined' && typeof document !== 'undefined';

export const notify = {
  success(title: string, description?: string): void {
    if (!canToast()) return;
    toast.success(title, description ? { description } : undefined);
  },
  info(title: string, description?: string): void {
    if (!canToast()) return;
    toast.info(title, description ? { description } : undefined);
  },
  warning(title: string, description?: string): void {
    if (!canToast()) return;
    toast.warning(title, description ? { description } : undefined);
  },
  error(title: string, description?: string): void {
    if (!canToast()) return;
    toast.error(title, description ? { description } : undefined);
  },
};
