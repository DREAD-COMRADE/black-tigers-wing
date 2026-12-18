import { useTheme } from '../ThemeContext';
import { cn } from '../../lib/utils';

export function Skeleton({ className }: { className?: string }) {
  const t = useTheme();
  return (
    <div
      className={cn(
        'animate-pulse rounded-md',
        t.dark ? 'bg-zinc-800/75' : 'bg-zinc-200/80',
        className,
      )}
    />
  );
}

export function DashboardSkeleton() {
  const t = useTheme();
  return (
    <div className="space-y-6 animate-fade-in" aria-label="Loading studio records">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className={`${t.card} space-y-4`}>
            <div className="flex items-center justify-between">
              <Skeleton className="h-3 w-36" />
              <Skeleton className="h-4 w-4 rounded-sm" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-6 w-28" />
                <Skeleton className="h-2.5 w-24" />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-3 w-16" />
                <Skeleton className="h-6 w-24" />
                <Skeleton className="h-2.5 w-20" />
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className={`lg:col-span-2 ${t.card} space-y-4`}>
          <div className="flex items-center justify-between">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-3 w-24" />
          </div>
          <Skeleton className="h-60 w-full rounded-lg" />
        </div>
        <div className={`${t.card} space-y-3`}>
          <Skeleton className="h-4 w-32" />
          {[0, 1, 2, 3].map((row) => (
            <Skeleton key={row} className="h-14 w-full rounded-lg" />
          ))}
        </div>
      </div>
    </div>
  );
}
