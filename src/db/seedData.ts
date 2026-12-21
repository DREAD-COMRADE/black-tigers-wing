import { CATEGORY_LOCKED_TOTALS, HARDWARE_MANIFEST_LOCKED } from '../budgetModel/data/manifest';
import { PAYROLL_ROLES_LOCKED } from '../budgetModel/data/payroll';
import { createDefaultBudgetAssumptions } from '../budgetModel/data/assumptions';
import { getUnlockedVault, type HardwareTierSpec } from '../vault/runtimeVault';
import { SOURCED_HARDWARE_LINKS } from './sourcedHardwareLinks';
import type {
  Asset,
  HardwareCartCategory,
  HardwareCartItem,
  Incentive,
  Person,
  PriceQuote,
  RunningCost,
  Stage,
  StudioSettings,
} from '../types/models';
import { DEFAULT_TAX_RATES } from '../calculations/payroll';
import { REBALANCED_ART_BY_PERSON_ID } from '../utils/artSpecializations';
import { createDefaultEmployeeDirectory } from '../utils/employeeId';
import { inrToPaise } from '../utils/format';
import {
  MILESTONE_DEFINITIONS,
  PDF_STAGE_ALLOCATIONS,
  createDefaultPlanExtras,
} from '../utils/studioPlan';

const SEED_TIMESTAMP = '2026-12-14T00:00:00.000Z';
const SEED_DATE = '2026-12-14';
const JOIN_DATE = '2026-12-01';

export const DEFAULT_CATEGORIES = [
  'Payroll',
  'PF',
  'TDS',
  'PT',
  'Rent & Facility',
  'Utilities',
  'Software & Licenses',
  'Hardware & Peripherals',
  'Legal & Compliance',
  'Repairs & Maintenance',
  'Housekeeping & Pantry',
  'Contingency',
  'Other',
];

export const DEFAULT_STUDIO_NAME = 'Black Tigers Wing';
export const STUDIO_TAMIL_NAME = 'கரும்புலிகள் பிரிவு';

export function createDefaultSettings(): StudioSettings {
  const vault = getUnlockedVault();
  const categoryBudgets: Record<string, number> = {};
  if (vault?.defaultCategoryBudgetsInr) {
    for (const [k, v] of Object.entries(vault.defaultCategoryBudgetsInr)) {
      categoryBudgets[k] = inrToPaise(v);
    }
  }
  const seatBudgetInr =
    vault?.planDefaults.hardwareSeatPlanBudgetInr ?? CATEGORY_LOCKED_TOTALS[0]?.incGst ?? 0;

  return {
    id: 'default',
    studioName: DEFAULT_STUDIO_NAME,
    payDay: 0, // 0 = last working day of month
    passcodeHash: null,
    lastBackupAt: null,
    rates: DEFAULT_TAX_RATES,
    rateHistory: [DEFAULT_TAX_RATES],
    categories: [...DEFAULT_CATEGORIES],
    categoryBudgets,
    hardwareSeatPlanBudget: inrToPaise(seatBudgetInr),
    hardwareSeatContingencyPercent: 0,
    sharedHardwareContingencyPercent: 0,
    lastEmployeeSequence: 0,
    employeeDirectory: createDefaultEmployeeDirectory(),
    planExtras: createDefaultPlanExtras(),
  };
}

interface TeamTemplate {
  id: string;
  code: string;
  name: string;
  role: string;
  department: string;
  grossInr: number;
  isDirector: boolean;
  pcTier: 'Standard' | '3D';
  hardwareTier: string;
  legacyRole?: string;
  primarySpecializations?: string[];
  supportSpecializations?: string[];
  specializationNotes?: string;
}

const ROLE_DEPT_MAP: Record<string, string> = {
  'Game Director': 'Direction',
  'Lead Gameplay Programmer': 'Programming',
  'Senior 3D Generalist': 'Art',
  '3D Generalist': 'Art',
  'Animator': 'Art',
  'Mid Gameplay Programmer': 'Programming',
  'Junior Gameplay Programmer': 'Programming',
  'Gameplay Programmer': 'Programming',
  'Game Designer': 'Design',
  'Level Designer': 'Design',
  'UI/UX Designer': 'Design',
  'Sound Designer': 'Audio',
};

const ROLE_CLEAN_NAME_MAP: Record<string, { role: string; name: string }> = {
  'Game Director': { role: 'Game Director', name: 'Game Director' },
  'Lead Gameplay Programmer': { role: 'Lead Gameplay Programmer', name: 'Lead Gameplay Programmer' },
  'Senior 3D Generalist': { role: 'Senior 3D Generalist', name: 'Senior 3D Generalist' },
  '3D Generalist': { role: '3D Generalist', name: '3D Generalist' },
  'Animator': { role: 'Animator', name: 'Animator' },
  'Mid Gameplay Programmer': { role: 'Gameplay Programmer', name: 'Mid Gameplay Programmer' },
  'Junior Gameplay Programmer': { role: 'Gameplay Programmer', name: 'Junior Gameplay Programmer' },
  'Gameplay Programmer': { role: 'Gameplay Programmer', name: 'Gameplay Programmer' },
  'Game Designer': { role: 'Game Designer', name: 'Game Designer' },
  'Level Designer': { role: 'Level Designer', name: 'Level Designer' },
  'UI/UX Designer': { role: 'UI/UX Designer', name: 'UI/UX Designer' },
  'Sound Designer': { role: 'Sound Designer', name: 'Sound Designer' },
};

function buildTeamTemplates(): TeamTemplate[] {
  const vault = getUnlockedVault();
  const displayNames = vault?.artDisplayNameByPersonId ?? {};
  return PAYROLL_ROLES_LOCKED.map((r, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const num3 = String(idx + 1).padStart(3, '0');
    const id = `per_${num}`;
    const artSeat = REBALANCED_ART_BY_PERSON_ID.get(id);
    const clean = ROLE_CLEAN_NAME_MAP[r.role] ?? { role: r.role, name: r.role };
    return {
      id,
      code: `DCS-${num3}`,
      name: displayNames[id] ?? clean.name,
      role: artSeat ? artSeat.unifiedRole : clean.role,
      department: artSeat ? 'Art' : (ROLE_DEPT_MAP[r.role] ?? 'Production'),
      grossInr: artSeat ? artSeat.monthlyGrossInr : r.monthlyGrossInr,
      isDirector: r.isDirector,
      pcTier: r.hardwareTier.startsWith('1') ? '3D' : 'Standard',
      hardwareTier: r.hardwareTier,
      legacyRole: artSeat?.legacyRole,
      primarySpecializations: artSeat ? [...artSeat.primarySpecializations] : undefined,
      supportSpecializations: artSeat ? [...artSeat.supportSpecializations] : undefined,
      specializationNotes: artSeat?.specializationNotes,
    };
  });
}

const EMPTY_TIER_SPEC: HardwareTierSpec = {
  model: 'Studio Workstation',
  towerPriceIncGstInr: 0,
  specs: {
    cpu: '',
    gpu: '',
    ram: '',
    storage: '',
    board: '',
    psu: '',
    case: '',
    cooler: '',
    screen: '',
  },
  screenDesc: 'Dual Monitor Setup',
  monitorPriceIncGstInr: 0,
};

function inferTierSpecs(hardwareTier: string): HardwareTierSpec {
  const tiers = getUnlockedVault()?.hardwareTierSpecs;
  if (!tiers) return EMPTY_TIER_SPEC;
  if (hardwareTier.startsWith('1')) return tiers.t1;
  if (hardwareTier.startsWith('2')) return tiers.t2;
  if (hardwareTier.startsWith('3A')) return tiers.t3a;
  return tiers.t3b;
}

function mapManifestCategoryToCart(lineNo: number, categoryNo: number): HardwareCartCategory {
  if (categoryNo === 1) {
    if (lineNo <= 3) return 'gpu';
    if (lineNo <= 6 || lineNo === 12) return 'cpu';
    if (lineNo <= 8) return 'ram';
    if (lineNo <= 10) return 'storage';
    return 'workstation';
  }
  if (categoryNo === 2) {
    if (lineNo === 16 || lineNo === 17) return 'monitor';
    if (lineNo === 20 || lineNo === 21) return 'ups';
    return 'peripheral';
  }
  if (categoryNo === 3 || categoryNo === 5 || categoryNo === 6) return 'peripheral';
  if (categoryNo === 4) {
    if (lineNo === 32 || lineNo === 33) return 'nas';
    if (lineNo >= 34 && lineNo <= 36) return 'storage';
    if (lineNo === 40) return 'ups';
    return 'network';
  }
  if (categoryNo === 8) return 'facility';
  return 'other';
}

export function createBaselineHardwareCartItems(): HardwareCartItem[] {
  return HARDWARE_MANIFEST_LOCKED.filter((line) => line.qty > 0).map((line) => {
    const sourced = SOURCED_HARDWARE_LINKS[line.lineNo];
    const baseNote = `[LOCKED Cat ${line.categoryNo}: ${line.categoryName}] Inc-GST ₹${line.incGstTotalLockedInr.toLocaleString('en-IN')}${line.issueFlag ? ` · ${line.issueFlag}` : ''}`;
    return {
      id: `cart_${String(line.lineNo).padStart(2, '0')}`,
      created: SEED_TIMESTAMP,
      updated: SEED_TIMESTAMP,
      notes: sourced?.linkNote ? `${baseNote} · ${sourced.linkNote}` : baseNote,
      attachments: [],
      componentName: line.item,
      category: mapManifestCategoryToCart(line.lineNo, line.categoryNo),
      vendorName: sourced?.vendorName ?? '',
      productLink: sourced?.productLink ?? '',
      unitPrice: inrToPaise(line.exGstUnitInr),
      gstPercent: line.defaultGstRatePct,
      quantity: line.qty,
      quoteValidUntil: '2027-01-15',
      status: 'draft',
      budgetYear: 1,
      linkedExpenseId: null,
    };
  });
}

export function createSeedData(): {
  settings: StudioSettings;
  people: Person[];
  assets: Asset[];
  priceQuotes: PriceQuote[];
  hardwareCartItems: HardwareCartItem[];
  runningCosts: RunningCost[];
  stages: Stage[];
  incentives: Incentive[];
} {
  const vault = getUnlockedVault();
  const settings = createDefaultSettings();
  const assets: Asset[] = [];
  const people: Person[] = [];
  const teamTemplates = buildTeamTemplates();
  const healthInsInr = vault?.planDefaults.healthInsuranceAnnualPerPersonInr ?? 0;

  let stdCounter = 0;
  let threeDCounter = 0;

  for (const t of teamTemplates) {
    const is3D = t.pcTier === '3D';
    const tierIndex = is3D ? ++threeDCounter : ++stdCounter;
    const tagPrefix = is3D ? 'PC-3D' : 'PC-STD';
    const numStr = String(tierIndex).padStart(2, '0');
    const pcAssetId = `ast_${tagPrefix.toLowerCase()}_${numStr}`;
    const tierInfo = inferTierSpecs(t.hardwareTier);

    people.push({
      id: t.id,
      created: SEED_TIMESTAMP,
      updated: SEED_TIMESTAMP,
      notes: `${t.hardwareTier} · Section 5 Locked Role${t.legacyRole ? ` · 3D Generalist Matrix (${t.legacyRole})` : ''}`,
      attachments: [],
      employeeCode: t.code,
      name: t.name,
      role: t.role,
      department: t.department,
      joinDate: JOIN_DATE,
      exitDate: null,
      status: 'active',
      monthlyGross: inrToPaise(t.grossInr),
      basicPercent: 50,
      tdsMonthly: 0,
      bankRefLast4: '',
      pcAsset: pcAssetId,
      retentionPercent: t.isDirector ? 0 : 5,
      healthInsuranceAnnual: inrToPaise(healthInsInr),
      ...(t.legacyRole ? { legacyRole: t.legacyRole } : {}),
      ...(t.primarySpecializations ? { primarySpecializations: t.primarySpecializations } : {}),
      ...(t.supportSpecializations ? { supportSpecializations: t.supportSpecializations } : {}),
      ...(t.specializationNotes ? { specializationNotes: t.specializationNotes } : {}),
    });

    assets.push({
      id: pcAssetId,
      created: SEED_TIMESTAMP,
      updated: SEED_TIMESTAMP,
      notes: `${tierInfo.model} (Inc-GST manifest quote)`,
      attachments: [],
      tag: `${tagPrefix}-${numStr}`,
      type: 'workstation',
      make: 'Custom Build',
      model: tierInfo.model,
      specs: { ...tierInfo.specs },
      quantity: 1,
      unitPrice: inrToPaise(tierInfo.towerPriceIncGstInr),
      serialNo: '',
      vendor: '',
      invoiceNo: '',
      buyDate: null,
      warrantyEnd: null,
      assignedTo: t.id,
      status: 'planned',
      seatTier: t.pcTier,
      priceEstimateStatus: 'verified',
    });

    assets.push({
      id: `ast_mon_${t.code.toLowerCase()}`,
      created: SEED_TIMESTAMP,
      updated: SEED_TIMESTAMP,
      notes: 'Section 4 Category 2 dual-monitor desk pair',
      attachments: [],
      tag: `MON-${t.code.slice(-3)}`,
      type: 'monitor',
      make: 'Studio Display',
      model: tierInfo.screenDesc,
      specs: { cpu: '', gpu: '', ram: '', storage: '', board: '', psu: '', case: '', cooler: '', screen: tierInfo.screenDesc },
      quantity: 1,
      unitPrice: inrToPaise(tierInfo.monitorPriceIncGstInr),
      serialNo: '',
      vendor: '',
      invoiceNo: '',
      buyDate: null,
      warrantyEnd: null,
      assignedTo: t.id,
      status: 'planned',
      seatTier: t.pcTier,
      priceEstimateStatus: 'verified',
    });

    assets.push({
      id: `ast_ups_${t.code.toLowerCase()}`,
      created: SEED_TIMESTAMP,
      updated: SEED_TIMESTAMP,
      notes: 'Dual-monitor VESA arm + Surge strip + 2x DP 1.4 cables',
      attachments: [],
      tag: `MNT-${t.code.slice(-3)}`,
      type: 'mount',
      make: 'Studio Desk Rig',
      model: 'Dual VESA Arm + Surge Strip + DP 1.4',
      specs: { cpu: '', gpu: '', ram: '', storage: '', board: '', psu: '1300 (6-Socket Surge)', case: '', cooler: '', screen: '' },
      quantity: 1,
      unitPrice: inrToPaise(5500),
      serialNo: '',
      vendor: '',
      invoiceNo: '',
      buyDate: null,
      warrantyEnd: null,
      assignedTo: t.id,
      status: 'planned',
      seatTier: t.pcTier,
      priceEstimateStatus: 'plan',
    });

    assets.push({
      id: `ast_per_${t.code.toLowerCase()}`,
      created: SEED_TIMESTAMP,
      updated: SEED_TIMESTAMP,
      notes: 'Seat peripheral bundle',
      attachments: [],
      tag: `PER-${t.code.slice(-3)}`,
      type: 'peripheral',
      make: 'Studio Peripherals',
      model: 'Mouse + Mechanical KB + USB Hub',
      specs: { cpu: '', gpu: '', ram: '', storage: '', board: '', psu: '', case: '', cooler: '', screen: '' },
      quantity: 1,
      unitPrice: inrToPaise(t.isDirector ? 7900 : 12400),
      serialNo: '',
      vendor: '',
      invoiceNo: '',
      buyDate: null,
      warrantyEnd: null,
      assignedTo: t.id,
      status: 'planned',
      seatTier: t.pcTier,
      priceEstimateStatus: 'plan',
    });
  }

  for (const s of vault?.sharedStudioAssets ?? []) {
    assets.push({
      id: s.id,
      created: SEED_TIMESTAMP,
      updated: SEED_TIMESTAMP,
      notes: 'Section 4 LOCKED Manifest Shared Asset (Inc-GST)',
      attachments: [],
      tag: s.tag,
      type: s.type,
      make: 'Manifest Locked',
      model: s.model,
      specs: { cpu: '', gpu: '', ram: '', storage: '', board: '', psu: '', case: '', cooler: '', screen: '' },
      quantity: s.qty,
      unitPrice: inrToPaise(Math.round(s.totalInr / s.qty)),
      serialNo: '',
      vendor: '',
      invoiceNo: '',
      buyDate: null,
      warrantyEnd: null,
      assignedTo: null,
      status: 'planned',
      seatTier: 'Shared',
      priceEstimateStatus: 'verified',
    });
  }

  const priceQuotes: PriceQuote[] = HARDWARE_MANIFEST_LOCKED.filter((l) => l.qty > 0)
    .slice(0, 15)
    .map((line) => {
    const sourced = SOURCED_HARDWARE_LINKS[line.lineNo];
    return {
      id: `q_${String(line.lineNo).padStart(2, '0')}`,
      created: SEED_TIMESTAMP,
      updated: SEED_TIMESTAMP,
      notes: `Manifest Line #${line.lineNo} · Ex-GST ₹${line.exGstUnitInr.toLocaleString('en-IN')}${line.issueFlag ? ` · ${line.issueFlag}` : ''}`,
      attachments: [],
      item: line.item,
      shop: sourced?.vendorName || 'Manifest Check',
      price: inrToPaise(Math.round(line.incGstTotalLockedInr / line.qty)),
      link: sourced?.productLink ?? '',
      dateChecked: SEED_DATE,
      inStock: true,
      validUntil: '2027-01-15',
    };
  });

  const budgetDefaults = createDefaultBudgetAssumptions();
  const catMap: Record<string, string> = {
    rc_rent: 'Rent & Facility',
    rc_power: 'Utilities',
    rc_diesel: 'Utilities',
    rc_isp: 'Utilities',
    rc_dcc: 'Software & Licenses',
    rc_collab: 'Software & Licenses',
    rc_ca: 'Legal & Compliance',
    rc_ins: 'Legal & Compliance',
    rc_ops: 'Housekeeping & Pantry',
    rc_qa_mkt: 'Other',
  };

  const runningCosts: RunningCost[] = budgetDefaults.runningCosts.map((rc) => {
    const monthlyAmt = rc.perArtSeat ? rc.amountMonthlyInr * budgetDefaults.artSeatCount : rc.amountMonthlyInr;
    return {
      id: rc.id,
      created: SEED_TIMESTAMP,
      updated: SEED_TIMESTAMP,
      notes: rc.note,
      attachments: [],
      name: rc.perArtSeat ? `${rc.label} (${budgetDefaults.artSeatCount} seats)` : rc.label,
      category: catMap[rc.id] ?? 'Other',
      amount: inrToPaise(monthlyAmt),
      frequency: 'monthly',
      dueDay: 5,
      startDate: JOIN_DATE,
      endDate: null,
      vendor: 'PLACEHOLDER',
      autoRenew: true,
      annualIncreasePercent: 0,
      priceHistory: [
        { date: JOIN_DATE, amount: inrToPaise(monthlyAmt), reason: 'Placeholder Baseline' },
      ],
    };
  });

  const contingencyAmt = Math.round(
    (runningCosts.reduce((s, r) => s + r.amount, 0) * budgetDefaults.contingencyPct) / 100,
  );
  runningCosts.push({
    id: 'rc_contingency',
    created: SEED_TIMESTAMP,
    updated: SEED_TIMESTAMP,
    notes: '10% contingency on top of monthly running costs',
    attachments: [],
    name: 'Contingency Reserve (10% of running costs)',
    category: 'Contingency',
    amount: contingencyAmt,
    frequency: 'monthly',
    dueDay: 5,
    startDate: JOIN_DATE,
    endDate: null,
    vendor: 'Reserve',
    autoRenew: true,
    annualIncreasePercent: 0,
    priceHistory: [
      { date: JOIN_DATE, amount: contingencyAmt, reason: '10% Contingency' },
    ],
  });

  const stages: Stage[] = PDF_STAGE_ALLOCATIONS.map((alloc) => ({
    id: alloc.id,
    created: SEED_TIMESTAMP,
    updated: SEED_TIMESTAMP,
    notes: `${alloc.window}. ${alloc.notes}`,
    attachments: [],
    name: alloc.name,
    amount: alloc.targetAmount,
    startDate: null,
    endDate: null,
    gate: alloc.gate,
    status: 'planned',
  }));

  const incentives: Incentive[] = [];
  const milestonePct = vault?.modelDefaults?.milestoneBonusPoolPctOfStaffGross;
  if (milestonePct !== 0) {
    for (const person of people) {
      const annualGross = person.monthlyGross * 12;
      MILESTONE_DEFINITIONS.forEach((m, idx) => {
        const targetAmount = Math.round((annualGross * m.defaultPercentAnnualGross) / 100);
        incentives.push({
          id: `inc_${person.id}_${idx + 1}`,
          created: SEED_TIMESTAMP,
          updated: SEED_TIMESTAMP,
          notes: `${m.defaultPercentAnnualGross}% of Year 1 annual gross target on gate sign-off`,
          attachments: [],
          person: person.id,
          milestoneKey: m.key,
          milestoneLabel: m.label,
          stageId: m.stageId,
          targetAmount,
          percentOfAnnualGross: m.defaultPercentAnnualGross,
          trigger: m.trigger,
          payMonth: m.defaultPayMonth,
          status: 'planned',
        });
      });
    }
  }

  return {
    settings,
    people,
    assets,
    priceQuotes,
    hardwareCartItems: createBaselineHardwareCartItems(),
    runningCosts,
    stages,
    incentives,
  };
}
