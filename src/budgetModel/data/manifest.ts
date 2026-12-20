import { onVaultHydrate } from '../../vault/runtimeVault';
import type { CategoryLockedTotal, ManifestLineItem } from './types';

export const CATEGORY_LOCKED_TOTALS: CategoryLockedTotal[] = [];
export const HARDWARE_MANIFEST_LOCKED: ManifestLineItem[] = [];

onVaultHydrate((vault) => {
  CATEGORY_LOCKED_TOTALS.splice(
    0,
    CATEGORY_LOCKED_TOTALS.length,
    ...(vault ? vault.categoryLockedTotals.map((c) => ({ ...c })) : []),
  );
  HARDWARE_MANIFEST_LOCKED.splice(
    0,
    HARDWARE_MANIFEST_LOCKED.length,
    ...(vault ? vault.manifestLines.map((l) => ({ ...l })) : []),
  );
});
