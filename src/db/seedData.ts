import { CATEGORY_LOCKED_TOTALS, HARDWARE_MANIFEST_LOCKED } from '../budgetModel/data/manifest';
import { PAYROLL_ROLES_LOCKED } from '../budgetModel/data/payroll';
import { createDefaultBudgetAssumptions } from '../budgetModel/data/assumptions';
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
// SHA-256 of "dcs-lock:karum puli wing@1" matching hashPasscode()
export const DEFAULT_STUDIO_PASSCODE_HASH =
  '7e3561d4f77bf452a5d599aa7fe4db0f874f0968ef72a5d27e543fca09c09142';

export function createDefaultSettings(): StudioSettings {
  return {
    id: 'default',
    studioName: DEFAULT_STUDIO_NAME,
    payDay: 0, // 0 = last working day of month
    passcodeHash: DEFAULT_STUDIO_PASSCODE_HASH,
    lastBackupAt: null,
    rates: DEFAULT_TAX_RATES,
    rateHistory: [DEFAULT_TAX_RATES],
    categories: [...DEFAULT_CATEGORIES],
    categoryBudgets: {
      'Rent & Facility': inrToPaise(200000),
      Utilities: inrToPaise(52000), // Grid ₹30k + Diesel ₹10k + Dual ISP ₹12k
      'Software & Licenses': inrToPaise(46000), // DCC 6 seats ₹36k + Collab/Git ₹10k
      'Legal & Compliance': inrToPaise(28000), // CA/Legal ₹20k + Insurance ₹8k
      'Housekeeping & Pantry': inrToPaise(15000),
      Other: inrToPaise(25000), // QA, store fees, playtests, marketing
      Contingency: inrToPaise(36600), // 10% contingency
    },
    hardwareSeatPlanBudget: inrToPaise(CATEGORY_LOCKED_TOTALS[0]!.incGst), // ₹36,34,975 Workstation PCs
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
  'Mid Gameplay Programmer': 'Programming',
  'Junior Gameplay Programmer': 'Programming',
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
  'Mid Gameplay Programmer': { role: 'Gameplay Programmer', name: 'Mid Gameplay Programmer' },
  'Junior Gameplay Programmer': { role: 'Gameplay Programmer', name: 'Junior Gameplay Programmer' },
  'Game Designer': { role: 'Game Designer', name: 'Game Designer' },
  'Level Designer': { role: 'Level Designer', name: 'Level Designer' },
  'UI/UX Designer': { role: 'UI/UX Designer', name: 'UI/UX Designer' },
  'Sound Designer': { role: 'Sound Designer', name: 'Sound Designer' },
};

const ART_DISPLAY_NAME_BY_PERSON_ID: Record<string, string> = {
  per_03: 'Senior 3D Generalist (Shaders & VFX)',
  per_04: '3D Generalist (Characters & Organic)',
  per_08: '3D Generalist (Environment & Lighting)',
  per_09: '3D Generalist (Weapons & Hard Surface)',
  per_10: '3D Generalist (Rigging & Animation)',
};

const TEAM_TEMPLATES: TeamTemplate[] = PAYROLL_ROLES_LOCKED.map((r, idx) => {
  const num = String(idx + 1).padStart(2, '0');
  const num3 = String(idx + 1).padStart(3, '0');
  const id = `per_${num}`;
  const artSeat = REBALANCED_ART_BY_PERSON_ID.get(id);
  const clean = ROLE_CLEAN_NAME_MAP[r.role] ?? { role: r.role, name: r.role };
  return {
    id,
    code: `DCS-${num3}`,
    name: ART_DISPLAY_NAME_BY_PERSON_ID[id] ?? clean.name,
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

function inferTierSpecs(hardwareTier: string): {
  model: string;
  towerPriceIncGstInr: number;
  specs: Asset['specs'];
  screenDesc: string;
  monitorPriceIncGstInr: number;
} {
  if (hardwareTier.startsWith('1')) {
    return {
      model: 'Tier 1 Heavy 3D & Level Workstation',
      towerPriceIncGstInr: 102599 + 27200 + 133000 + 43000 + 15000 + 3000 + 9500 + 4000,
      specs: {
        cpu: 'AMD Ryzen 7 9700X',
        gpu: 'ASUS Dual RTX 5060 Ti 16GB OC',
        ram: '64GB (2x32GB) DDR5-6000 EXPO',
        storage: 'WD_BLACK SN850X 2TB NVMe',
        board: 'MSI B650M Gaming Plus WiFi',
        psu: 'DeepCool PN850M 850W Gold',
        case: 'MSI MAG Forge 120A',
        cooler: 'ARCTIC Freezer 36 Black',
        screen: 'LG 27" 4K + 24" FHD 100Hz',
      },
      screenDesc: '27" 4K IPS + 24" FHD 100Hz',
      monitorPriceIncGstInr: 22000 + 11000,
    };
  }
  if (hardwareTier.startsWith('2')) {
    return {
      model: 'Tier 2 Gameplay Programming Workstation',
      towerPriceIncGstInr: 59375 + 38000 + 133000 + 43000 + 15000 + 3000 + 9500 + 4000,
      specs: {
        cpu: 'AMD Ryzen 9 9900X',
        gpu: 'Gigabyte RTX 5060 Windforce OC 8GB',
        ram: '64GB (2x32GB) DDR5-6000 EXPO',
        storage: 'WD_BLACK SN850X 2TB NVMe',
        board: 'MSI B650M Gaming Plus WiFi',
        psu: 'DeepCool PN850M 850W Gold',
        case: 'MSI MAG Forge 120A',
        cooler: 'ARCTIC Freezer 36 Black',
        screen: '2x 24" FHD 100Hz IPS',
      },
      screenDesc: '2x LG/Dell 24" FHD 100Hz IPS',
      monitorPriceIncGstInr: 22000,
    };
  }
  if (hardwareTier.startsWith('3A')) {
    return {
      model: 'Tier 3A Direction & Design Workstation',
      towerPriceIncGstInr: 59375 + 19700 + 62000 + 19000 + 15000 + 3000 + 8000 + 4000,
      specs: {
        cpu: 'AMD Ryzen 5 9600X',
        gpu: 'Gigabyte RTX 5060 Windforce OC 8GB',
        ram: '32GB (2x16GB) DDR5-6000 CL30',
        storage: 'WD Blue SN580 2TB NVMe',
        board: 'MSI B650M Gaming Plus WiFi',
        psu: 'MSI MAG A750GL 750W Gold',
        case: 'MSI MAG Forge 120A',
        cooler: 'ARCTIC Freezer 36 Black',
        screen: '2x 24" FHD 100Hz IPS',
      },
      screenDesc: '2x LG/Dell 24" FHD 100Hz IPS',
      monitorPriceIncGstInr: 22000,
    };
  }
  return {
    model: 'Tier 3B UI/UX & Audio Workstation',
    towerPriceIncGstInr: 27500 + 19700 + 62000 + 19000 + 15000 + 3000 + 8000 + 4000,
    specs: {
      cpu: 'AMD Ryzen 5 9600X',
      gpu: 'Zotac / ASUS Dual RTX 3050 6GB',
      ram: '32GB (2x16GB) DDR5-6000 CL30',
      storage: 'WD Blue SN580 2TB NVMe',
      board: 'MSI B650M Gaming Plus WiFi',
      psu: 'MSI MAG A750GL 750W Gold',
      case: 'MSI MAG Forge 120A',
      cooler: 'ARCTIC Freezer 36 Black',
      screen: '2x 24" FHD 100Hz IPS',
    },
    screenDesc: '2x LG/Dell 24" FHD 100Hz IPS',
    monitorPriceIncGstInr: 22000,
  };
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
  return HARDWARE_MANIFEST_LOCKED.map((line) => {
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
  const settings = createDefaultSettings();
  const assets: Asset[] = [];
  const people: Person[] = [];

  let stdCounter = 0;
  let threeDCounter = 0;

  for (const t of TEAM_TEMPLATES) {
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
      retentionPercent: t.isDirector ? 0 : 5, // Director excluded per Section 5
      healthInsuranceAnnual: inrToPaise(15000), // ₹15,000/head/yr per Section 5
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
      specs: tierInfo.specs,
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
      make: 'LG / Dell',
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
      unitPrice: inrToPaise(3000 + 1300 + 1200),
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
      notes: 'Logitech G402 + Mech KB + Desk Mat + USB 3.0 Hub + Headset',
      attachments: [],
      tag: `PER-${t.code.slice(-3)}`,
      type: 'peripheral',
      make: 'Logitech / Redragon / TP-Link',
      model: 'G402 + Mechanical KB + UH720 Hub',
      specs: { cpu: '', gpu: '', ram: '', storage: '', board: '', psu: '', case: '', cooler: '', screen: '' },
      quantity: 1,
      unitPrice: inrToPaise(2200 + 2500 + 700 + 2500 + (t.isDirector ? 0 : 4500)),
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

  // Shared Studio Assets mapped to Categories 2–8 (Section 4 Manifest)
  const sharedItems: Array<{ id: string; tag: string; type: string; model: string; qty: number; totalInr: number }> = [
    { id: 'ast_sh_01', tag: 'SHD-NAS-01', type: 'storage', model: 'Synology DS923+ 4-Bay NAS + 10GbE + 2x1TB Cache', qty: 1, totalInr: 71500 + 18330 + 26000 },
    { id: 'ast_sh_02', tag: 'SHD-HDD-01', type: 'storage', model: 'Seagate IronWolf 8TB (ST8000VN004, RAID 5 24TB)', qty: 4, totalInr: 167999 },
    { id: 'ast_sh_03', tag: 'SHD-BKP-01', type: 'storage', model: '8TB USB Offline Backup HDD + Spares & iFixit Kit', qty: 1, totalInr: 40000 + 20000 },
    { id: 'ast_sh_04', tag: 'SHD-NET-01', type: 'network', model: 'TRENDnet 16p 2.5GbE Switch + Omada ER605/EAP650 + Dual ISP Setup', qty: 1, totalInr: 49505 + 24999 + 15000 },
    { id: 'ast_sh_05', tag: 'SHD-CBL-01', type: 'network', model: 'Cat6 305m Box, 24-Port Patch Panel, Cords & Trays', qty: 1, totalInr: 50000 },
    { id: 'ast_sh_06', tag: 'SHD-RCK-01', type: 'ups', model: 'APC Easy UPS SRV 6kVA + Valrack 9U + Smart-UPS 2kVA', qty: 1, totalInr: 100000 + 42000 },
    { id: 'ast_sh_07', tag: 'SHD-OS-01', type: 'software', model: 'Windows 11 Pro Retail/CSP License (13x)', qty: 13, totalInr: 172897 },
    { id: 'ast_sh_08', tag: 'SHD-AUD-01', type: 'audio', model: 'Scarlett 2i2 4th Gen + Kali LP-6 + DT 770 Pro + NT1 + Acoustics', qty: 1, totalInr: 75000 + 49000 },
    { id: 'ast_sh_09', tag: 'SHD-FRN-01', type: 'furniture', model: 'Green Soul Zodiac Pro Chair + 150x75cm Desk (13x)', qty: 13, totalInr: 324993 },
    { id: 'ast_sh_10', tag: 'SHD-FRN-02', type: 'furniture', model: '6-Seat Conf Table + Pantry Fridge/Microwave + QA/Tablets/Colorimeter', qty: 1, totalInr: 65000 + 22000 + 97997 + 3502 + 12999 + 18000 },
    { id: 'ast_sh_11', tag: 'SHD-FAC-01', type: 'facility', model: 'Daikin / LG 1.5 Ton 5-Star Inverter Split AC (3x)', qty: 3, totalInr: 174002 },
    { id: 'ast_sh_12', tag: 'SHD-FAC-02', type: 'facility', model: 'Havells 3-Phase DB, Copper Earthing, Partitions, LED & CCTV/RO/Lock', qty: 1, totalInr: 400000 + 55000 },
    { id: 'ast_sh_13', tag: 'SHD-FAC-03', type: 'facility', model: 'Kirloskar / Mahindra Powerol 15 kVA Silent Genset + AMF', qty: 1, totalInr: 500000 },
    { id: 'ast_sh_14', tag: 'SHD-REG-01', type: 'compliance', model: 'Pvt Ltd Incorporation + GST + LUT + Udyam + Trade Licence', qty: 1, totalInr: 50000 },
  ];

  for (const s of sharedItems) {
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

  // Verified Manifest Price Quotes (from Section 4 Dec 2026 Indian B2B/retail)
  const priceQuotes: PriceQuote[] = HARDWARE_MANIFEST_LOCKED.slice(0, 15).map((line) => {
    const sourced = SOURCED_HARDWARE_LINKS[line.lineNo];
    return {
      id: `q_${String(line.lineNo).padStart(2, '0')}`,
      created: SEED_TIMESTAMP,
      updated: SEED_TIMESTAMP,
      notes: `Manifest Line #${line.lineNo} · Ex-GST ₹${line.exGstUnitInr.toLocaleString('en-IN')}${line.issueFlag ? ` · ${line.issueFlag}` : ''}`,
      attachments: [],
      item: line.item,
      shop: sourced?.vendorName || 'Dec 2026 Manifest Check',
      price: inrToPaise(Math.round(line.incGstTotalLockedInr / line.qty)),
      link: sourced?.productLink ?? '',
      dateChecked: SEED_DATE,
      inStock: true,
      validUntil: '2027-01-15',
    };
  });

  // Running costs (Section 7.2 PLACEHOLDERS -> ₹3,66,000 base + ₹36,600 contingency = ₹4,02,600/mo)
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
        { date: JOIN_DATE, amount: inrToPaise(monthlyAmt), reason: 'Section 7.2 Placeholder Baseline' },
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
    notes: 'RULE OF THUMB: 10% contingency on top of all Section 7.2 monthly running costs',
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
      { date: JOIN_DATE, amount: contingencyAmt, reason: 'Section 7.2 10% Contingency' },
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
