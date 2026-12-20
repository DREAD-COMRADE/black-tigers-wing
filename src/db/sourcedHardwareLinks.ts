import { onVaultHydrate } from '../vault/runtimeVault';

export interface SourcedHardwareLink {
  vendorName: string;
  productLink: string;
  linkNote?: string;
}

export const SOURCED_HARDWARE_LINKS: Record<number, SourcedHardwareLink> = {};

onVaultHydrate((vault) => {
  for (const key of Object.keys(SOURCED_HARDWARE_LINKS)) {
    delete SOURCED_HARDWARE_LINKS[Number(key)];
  }
  if (vault) {
    for (const [k, v] of Object.entries(vault.sourcedHardwareLinks)) {
      SOURCED_HARDWARE_LINKS[Number(k)] = { ...v };
    }
  }
});
