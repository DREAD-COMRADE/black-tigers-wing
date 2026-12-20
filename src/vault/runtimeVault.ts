import type {
  CategoryLockedTotal,
  KnownSpecIssue,
  ManifestLineItem,
  MonthlyRunningCostLine,
  OpenQuestionItem,
  PayrollRoleLocked,
} from '../budgetModel/data/types';
import type { SourcedHardwareLink } from '../db/sourcedHardwareLinks';
import type { Asset, Paise, Section5Allowance } from '../types/models';
import type { RebalancedArtSeatTemplate } from '../utils/artSpecializations';
import { decryptVaultPayload, type EncryptedVaultEnvelope } from '../utils/vaultCrypto';

export interface PdfStageAllocation {
  id: string;
  name: string;
  window: string;
  targetAmount: Paise;
  basePlanCost: Paise;
  allowances: Paise;
  recoverableExtras: Paise;
  gate: string;
  notes: string;
}

export interface PdfSetupSummary {
  standardSeatsTotal: Paise;
  upgraded3DSeatsTotal: Paise;
  seatContingency8Pct: Paise;
  totalSeatsWithContingency: Paise;
  blockAItInfra: Paise;
  blockBFitoutWithGenerator: Paise;
  blockBFitoutWithoutGenerator: Paise;
  sharedContingency10PctWithGen: Paise;
  sharedContingency10PctWithoutGen: Paise;
  totalSetupWithGenerator: Paise;
  totalSetupWithoutGenerator: Paise;
  y1RunningMonthlyTotal: Paise;
  y1RunningAnnualTotal: Paise;
  suggested6MonthReserve: Paise;
}

export interface HardwareTierSpec {
  model: string;
  towerPriceIncGstInr: number;
  specs: Asset['specs'];
  screenDesc: string;
  monitorPriceIncGstInr: number;
}

export interface SharedStudioAssetTemplate {
  id: string;
  tag: string;
  type: string;
  model: string;
  qty: number;
  totalInr: number;
}

export interface RoleToHardwareTier {
  tier: string;
  seats: number;
  roles: string;
  gpu: string;
  cpuRam: string;
  storage: string;
}

export interface StudioVaultData {
  version: 1;
  specVersion: string;
  categoryLockedTotals: CategoryLockedTotal[];
  manifestLines: ManifestLineItem[];
  payrollRoles: PayrollRoleLocked[];
  incrementPolicyNotes: string[];
  roleToHardwareTiers: RoleToHardwareTier[];
  sourcedHardwareLinks: Record<number, SourcedHardwareLink>;
  pdfStageAllocations: PdfStageAllocation[];
  pdfSetupSummary: PdfSetupSummary;
  section5Allowances: Section5Allowance[];
  rebalancedArtSeats: RebalancedArtSeatTemplate[];
  artDisplayNameByPersonId: Record<string, string>;
  artMonthlyPoolInr: number;
  defaultCategoryBudgetsInr: Record<string, number>;
  defaultRunningCosts: MonthlyRunningCostLine[];
  knownSpecIssues: KnownSpecIssue[];
  openQuestions: OpenQuestionItem[];
  hardwareTierSpecs: {
    t1: HardwareTierSpec;
    t2: HardwareTierSpec;
    t3a: HardwareTierSpec;
    t3b: HardwareTierSpec;
  };
  sharedStudioAssets: SharedStudioAssetTemplate[];
  salaryUpgradesInr: Record<string, { prevAmountsInr: number[]; nextAmountInr: number }>;
  prevStageAmountsInr: Record<string, number>;
  planDefaults: {
    annualIncrementPercent: number;
    defaultRetentionPercent: number;
    retentionLockMonths: number;
    healthInsuranceAnnualPerPersonInr: number;
    officeRentDepositInr: number;
    recoverableGstCreditInr: number;
    generatorCapexInr: number;
    year4HardwareRefreshInr: number;
    meritPoolPercent: number;
    hardwareCartAllocatedBudgetInr: number;
    hardwareSeatPlanBudgetInr: number;
  };
}

let activeVault: StudioVaultData | null = null;

type HydrateListener = (data: StudioVaultData | null) => void;
const listeners = new Set<HydrateListener>();

export function onVaultHydrate(listener: HydrateListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isVaultUnlocked(): boolean {
  return activeVault !== null;
}

export function getUnlockedVault(): StudioVaultData | null {
  return activeVault;
}

export function hydrateRuntimeVault(data: StudioVaultData): void {
  activeVault = data;
  for (const listener of listeners) {
    listener(data);
  }
}

export function clearRuntimeVault(): void {
  activeVault = null;
  for (const listener of listeners) {
    listener(null);
  }
}

export async function unlockStudioVaultFromUrl(
  password: string,
  url = './studio-vault.enc.json',
): Promise<StudioVaultData> {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Unable to fetch encrypted studio vault (HTTP ${res.status}).`);
  }
  const envelope = (await res.json()) as EncryptedVaultEnvelope;
  const decrypted = await decryptVaultPayload<StudioVaultData>(envelope, password);
  if (!decrypted || decrypted.version !== 1 || !Array.isArray(decrypted.manifestLines)) {
    throw new Error('Decrypted vault payload is invalid.');
  }
  hydrateRuntimeVault(decrypted);
  return decrypted;
}
