import type { Paise, PerformanceTierConfig, StudioPlanExtras } from '../types/models';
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

export const PDF_STAGE_ALLOCATIONS = [
  {
    id: 'stg_01',
    name: 'Stage 1',
    window: 'Years 1–2 (Dec 2026 – Nov 2028)',
    targetAmount: inrToPaise(30470000),
    basePlanCost: inrToPaise(29565000),
    allowances: 0 as Paise,
    recoverableExtras: inrToPaise(540000 + 363690),
    gate: 'Playable vertical slice and pitch pack (end of Year 2)',
    notes: 'Covers ₹62.96L one-time setup, Y1–Y2 payroll + running costs (₹232.69L), ₹5.40L refundable rent deposit, and ₹3.64L recoverable GST.',
  },
  {
    id: 'stg_02',
    name: 'Stage 2',
    window: 'Year 3 (Dec 2028 – Nov 2029)',
    targetAmount: inrToPaise(15300000),
    basePlanCost: inrToPaise(12900000),
    allowances: inrToPaise(2400000),
    recoverableExtras: 0 as Paise,
    gate: 'Feature-complete alpha (end of Year 3)',
    notes: 'Covers Year 3 base running + 9% incremented payroll (₹129.00L) plus ₹24.00L Stage 2 allowance slice (Producer, Legal IP ₹8L, QA/plugins/DAW part).',
  },
  {
    id: 'stg_03',
    name: 'Stage 3',
    window: 'Years 4–5 (Dec 2029 – Nov 2031)',
    targetAmount: inrToPaise(35166000),
    basePlanCost: inrToPaise(29266000),
    allowances: inrToPaise(5900000),
    recoverableExtras: 0 as Paise,
    gate: 'Beta, release candidate, launch results, next-game greenlight (Years 4–5)',
    notes: 'Covers Y4–Y5 base operating costs incl. ₹5.98L Y4 hardware refresh (₹292.66L) plus ₹59.00L allowance slice (Marketing ₹35L + Producer & audio/QA remainder).',
  },
] as const;

export const PDF_SETUP_SUMMARY = {
  standardSeatsTotal: inrToPaise(8 * 207062),
  upgraded3DSeatsTotal: inrToPaise(5 * 379401),
  seatContingency8Pct: inrToPaise(284280),
  totalSeatsWithContingency: inrToPaise(3837781),
  blockAItInfra: inrToPaise(726195),
  blockBFitoutWithGenerator: inrToPaise(1509000),
  blockBFitoutWithoutGenerator: inrToPaise(1009000),
  sharedContingency10PctWithGen: inrToPaise(223520),
  sharedContingency10PctWithoutGen: inrToPaise(173520),
  totalSetupWithGenerator: inrToPaise(6296496),
  totalSetupWithoutGenerator: inrToPaise(5746496),
  y1RunningMonthlyTotal: inrToPaise(935864),
  y1RunningAnnualTotal: inrToPaise(11230371),
  suggested6MonthReserve: inrToPaise(5615186),
};

export function createDefaultPlanExtras(): StudioPlanExtras {
  return {
    annualIncrementPercent: 9,
    defaultRetentionPercent: 5,
    retentionLockMonths: 12,
    healthInsuranceAnnualPerPerson: inrToPaise(15000),
    officeRentDeposit: inrToPaise(1200000),
    recoverableGstCredit: inrToPaise(960000),
    generatorCapex: inrToPaise(500000),
    year4HardwareRefresh: inrToPaise(598100),
    meritPoolPercent: 9,
    performanceTiers: DEFAULT_PERFORMANCE_TIERS,
    hardwareCartAllocatedBudget: inrToPaise(5821938),
    specVersion: '2026-12-18-salary-rebalance',
    section5Allowances: [
      {
        id: 's5_mkt',
        label: 'Marketing, trailers, events & store fees',
        amount: inrToPaise(3500000),
        stageWindow: 'Stage 3 (Years 4–5)',
        notes: 'Launch marketing, trailers, store fees, events & showcases',
      },
      {
        id: 's5_pm',
        label: 'Producer / Project Manager',
        amount: inrToPaise(3000000),
        stageWindow: 'Stages 2–3 (Years 2–5)',
        notes: 'External or contract production oversight from production ramp onward',
      },
      {
        id: 's5_leg',
        label: 'Legal (IP, contracts & compliance)',
        amount: inrToPaise(800000),
        stageWindow: 'Stage 2 (Year 3)',
        notes: 'IP filings, publishing agreements, contractor & studio compliance',
      },
      {
        id: 's5_qa',
        label: 'Plugins, music licensing, QA, voice & DAW',
        amount: inrToPaise(1000000),
        stageWindow: 'Stages 2–3 (Years 3–5)',
        notes: 'External QA pass, voice talent, licensed music & Unreal/audio plugins',
      },
    ],
  };
}
