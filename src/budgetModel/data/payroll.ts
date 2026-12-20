import { onVaultHydrate, type RoleToHardwareTier } from '../../vault/runtimeVault';
import type { PayrollRoleLocked } from './types';

export const PAYROLL_ROLES_LOCKED: PayrollRoleLocked[] = [];
export const LOCKED_INCREMENT_POLICY_NOTES: string[] = [];
export const ROLE_TO_HARDWARE_TIERS: RoleToHardwareTier[] = [];

onVaultHydrate((vault) => {
  PAYROLL_ROLES_LOCKED.splice(
    0,
    PAYROLL_ROLES_LOCKED.length,
    ...(vault ? vault.payrollRoles.map((r) => ({ ...r })) : []),
  );
  LOCKED_INCREMENT_POLICY_NOTES.splice(
    0,
    LOCKED_INCREMENT_POLICY_NOTES.length,
    ...(vault ? [...vault.incrementPolicyNotes] : []),
  );
  ROLE_TO_HARDWARE_TIERS.splice(
    0,
    ROLE_TO_HARDWARE_TIERS.length,
    ...(vault ? vault.roleToHardwareTiers.map((t) => ({ ...t })) : []),
  );
});
