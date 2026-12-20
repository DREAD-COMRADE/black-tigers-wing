import type { PerformanceTierConfig, StudioPlanExtras } from '../types/models';
import {
  getUnlockedVault,
  onVaultHydrate,
  type PdfSetupSummary,
  type PdfStageAllocation,
} from '../vault/runtimeVault';
import { inrToPaise } from './format';

export const DEFAULT_PERFORMANCE_TIERS: PerformanceTierConfig[] = [
  { id: 'tier_a', label: 'Tier A — Exceeds (+12%)', percentRaise: 12, bonusPercent: 10 },
  { id: 'tier_b', label: 'Tier B — Strong (+8%)', percentRaise: 8, bonusPercent: 7.5 },
  { id: 'tier_c', label: 'Tier C — Solid (+5%)', percentRaise: 5, bonusPercent: 5 },
  { id: 'baseline', label: 'Baseline — Meets (0%)', percentRaise: 0, bonusPercent: 0 },
];

export const MILESTONE_DEFINITIONS = [
  {
    key: 'stage_1_vertical_slice' as const,
    label: 'Stage 1 — Vertical Slice & Pitch Pack',
    stageId: 'stg_01',
    defaultPayMonth: '2028-11',
    defaultPercentAnnualGross: 5,
    trigger: 'Playable vertical slice and pitch pack approved at end of Year 2',
  },
  {
    key: 'stage_2_alpha' as const,
    label: 'Stage 2 — Feature-Complete Alpha',
    stageId: 'stg_02',
    defaultPayMonth: '2029-11',
    defaultPercentAnnualGross: 7.5,
    trigger: 'Feature-complete Alpha build milestone gate cleared at end of Year 3',
  },
  {
    key: 'stage_3_launch' as const,
    label: 'Stage 3 — Launch & Greenlight Bonus',
    stageId: 'stg_03',
    defaultPayMonth: '2031-11',
    defaultPercentAnnualGross: 10,
    trigger: 'Beta, release candidate, commercial launch & next-game greenlight (Years 4–5)',
  },
] as const;

const EMPTY_SETUP_SUMMARY: PdfSetupSummary = {
  standardSeatsTotal: 0,
  upgraded3DSeatsTotal: 0,
  seatContingency8Pct: 0,
  totalSeatsWithContingency: 0,
  blockAItInfra: 0,
  blockBFitoutWithGenerator: 0,
  blockBFitoutWithoutGenerator: 0,
  sharedContingency10PctWithGen: 0,
  sharedContingency10PctWithoutGen: 0,
  totalSetupWithGenerator: 0,
  totalSetupWithoutGenerator: 0,
  y1RunningMonthlyTotal: 0,
  y1RunningAnnualTotal: 0,
  suggested6MonthReserve: 0,
};

export const PDF_STAGE_ALLOCATIONS: PdfStageAllocation[] = [];
export const PDF_SETUP_SUMMARY: PdfSetupSummary = { ...EMPTY_SETUP_SUMMARY };

onVaultHydrate((vault) => {
  PDF_STAGE_ALLOCATIONS.splice(
    0,
    PDF_STAGE_ALLOCATIONS.length,
    ...(vault ? vault.pdfStageAllocations.map((s) => ({ ...s })) : []),
  );
  Object.assign(PDF_SETUP_SUMMARY, vault ? vault.pdfSetupSummary : EMPTY_SETUP_SUMMARY);
});

export function createDefaultPlanExtras(): StudioPlanExtras {
  const vault = getUnlockedVault();
  const d = vault?.planDefaults;
  return {
    annualIncrementPercent: d?.annualIncrementPercent ?? 9,
    defaultRetentionPercent: d?.defaultRetentionPercent ?? 5,
    retentionLockMonths: d?.retentionLockMonths ?? 12,
    healthInsuranceAnnualPerPerson: inrToPaise(d?.healthInsuranceAnnualPerPersonInr ?? 0),
    officeRentDeposit: inrToPaise(d?.officeRentDepositInr ?? 0),
    recoverableGstCredit: inrToPaise(d?.recoverableGstCreditInr ?? 0),
    generatorCapex: inrToPaise(d?.generatorCapexInr ?? 0),
    year4HardwareRefresh: inrToPaise(d?.year4HardwareRefreshInr ?? 0),
    meritPoolPercent: d?.meritPoolPercent ?? 9,
    performanceTiers: DEFAULT_PERFORMANCE_TIERS,
    hardwareCartAllocatedBudget: inrToPaise(d?.hardwareCartAllocatedBudgetInr ?? 0),
    specVersion: vault?.specVersion ?? '2026-12-20-aes256gcm-vault',
    section5Allowances: vault
      ? vault.section5Allowances.map((a) => ({ ...a }))
      : [],
  };
}
