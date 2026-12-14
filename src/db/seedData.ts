import type {
  Asset,
  HardwareCartItem,
  Incentive,
  Person,
  PriceQuote,
  RunningCost,
  Stage,
  StudioSettings,
} from '../types/models';
import { DEFAULT_TAX_RATES } from '../calculations/payroll';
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

export function createDefaultSettings(): StudioSettings {
  return {
    id: 'default',
    studioName: 'Dread Comrade Studios',
    payDay: 0, // 0 = last working day of month
    passcodeHash: null, // Set by director on first launch or in Settings
    lastBackupAt: null,
    rates: DEFAULT_TAX_RATES,
    rateHistory: [DEFAULT_TAX_RATES],
    categories: [...DEFAULT_CATEGORIES],
    categoryBudgets: {
      'Rent & Facility': inrToPaise(102000),
      Utilities: inrToPaise(24000),
      'Software & Licenses': inrToPaise(80962),
      'Legal & Compliance': inrToPaise(12000),
      'Repairs & Maintenance': inrToPaise(5000),
      'Housekeeping & Pantry': inrToPaise(12000),
      Contingency: inrToPaise(11902),
    },
    hardwareSeatPlanBudget: inrToPaise(3837781),
    hardwareSeatContingencyPercent: 8,
    sharedHardwareContingencyPercent: 10,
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
  pcTier: 'Standard' | '3D';
}

const TEAM_TEMPLATES: TeamTemplate[] = [
  { id: 'per_01', code: 'DCS-001', name: 'Game Director', role: 'Game Director', department: 'Direction', grossInr: 80000, pcTier: 'Standard' },
  { id: 'per_02', code: 'DCS-002', name: 'Game Designer', role: 'Game Designer', department: 'Design', grossInr: 45000, pcTier: 'Standard' },
  { id: 'per_03', code: 'DCS-003', name: 'Level Designer', role: 'Level Designer', department: 'Design', grossInr: 40000, pcTier: 'Standard' },
  { id: 'per_04', code: 'DCS-004', name: 'Gameplay Programmer 1', role: 'Gameplay Programmer', department: 'Programming', grossInr: 50000, pcTier: 'Standard' },
  { id: 'per_05', code: 'DCS-005', name: 'Gameplay Programmer 2', role: 'Gameplay Programmer', department: 'Programming', grossInr: 50000, pcTier: 'Standard' },
  { id: 'per_06', code: 'DCS-006', name: 'Gameplay Programmer 3', role: 'Gameplay Programmer', department: 'Programming', grossInr: 50000, pcTier: 'Standard' },
  { id: 'per_07', code: 'DCS-007', name: 'Environment Artist', role: 'Environment Artist', department: 'Art', grossInr: 45000, pcTier: '3D' },
  { id: 'per_08', code: 'DCS-008', name: 'Character Artist', role: 'Character Artist', department: 'Art', grossInr: 45000, pcTier: '3D' },
  { id: 'per_09', code: 'DCS-009', name: 'Hard Surface Artist', role: 'Hard Surface Artist', department: 'Art', grossInr: 45000, pcTier: '3D' },
  { id: 'per_10', code: 'DCS-010', name: 'Rigging Artist', role: 'Rigging Artist', department: 'Art', grossInr: 45000, pcTier: '3D' },
  { id: 'per_11', code: 'DCS-011', name: 'Technical Artist', role: 'Technical Artist', department: 'Art', grossInr: 55000, pcTier: '3D' },
  { id: 'per_12', code: 'DCS-012', name: 'UI/UX Designer', role: 'UI/UX Designer', department: 'Design', grossInr: 35000, pcTier: 'Standard' },
  { id: 'per_13', code: 'DCS-013', name: 'Sound Designer', role: 'Sound Designer', department: 'Audio', grossInr: 35000, pcTier: 'Standard' },
];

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

    people.push({
      id: t.id,
      created: SEED_TIMESTAMP,
      updated: SEED_TIMESTAMP,
      notes: 'Baseline studio seat (editable)',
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
      retentionPercent: 5,
      healthInsuranceAnnual: inrToPaise(12000),
    });

    // Workstation tower cost (CPU + GPU + RAM + SSD + Board + PSU/Case/Cooler)
    const towerPriceInr = is3D
      ? 27200 + 102599 + 99999 + 43000 + 13000 + 17000
      : 19700 + 59375 + 50950 + 16040 + 10450 + 15000;

    assets.push({
      id: pcAssetId,
      created: SEED_TIMESTAMP,
      updated: SEED_TIMESTAMP,
      notes: is3D
        ? '3D workstation build (Board & PSU/case/cooler include est pricing)'
        : 'Standard workstation build (PSU/case/cooler est pricing)',
      attachments: [],
      tag: `${tagPrefix}-${numStr}`,
      type: 'workstation',
      make: 'Custom Build',
      model: is3D ? '3D Workstation' : 'Standard Workstation',
      specs: is3D
        ? {
            cpu: 'Ryzen 7 9700X',
            gpu: 'ASUS Dual RTX 5060 Ti 16GB OC',
            ram: '64GB DDR5-6000',
            storage: 'WD Black SN850X 2TB',
            board: 'MSI B650M Gaming Plus WiFi',
            psu: 'PN850M',
            case: 'Forge 120A',
            cooler: 'Freezer 36',
            screen: '27in 4K + 24in',
          }
        : {
            cpu: 'Ryzen 5 9600X',
            gpu: 'Gigabyte RTX 5060 Windforce OC 8GB',
            ram: '32GB DDR5-6000',
            storage: 'Kingston NV3 1TB',
            board: 'Gigabyte B650M Gaming WiFi',
            psu: 'A750GL',
            case: 'Forge 120A',
            cooler: 'Freezer 36',
            screen: '2 x 24in FHD',
          },
      quantity: 1,
      unitPrice: inrToPaise(towerPriceInr),
      serialNo: '',
      vendor: '',
      invoiceNo: '',
      buyDate: null,
      warrantyEnd: null,
      assignedTo: t.id,
      status: 'planned',
      seatTier: t.pcTier,
      priceEstimateStatus: 'est',
    });

    // Monitors
    assets.push({
      id: `ast_mon_${t.code.toLowerCase()}`,
      created: SEED_TIMESTAMP,
      updated: SEED_TIMESTAMP,
      notes: 'Planned display setup',
      attachments: [],
      tag: `MON-${t.code.slice(-3)}`,
      type: 'monitor',
      make: 'Planned',
      model: is3D ? '27in 4K + 24in' : '2 x 24in FHD',
      specs: { cpu: '', gpu: '', ram: '', storage: '', board: '', psu: '', case: '', cooler: '', screen: is3D ? '27in 4K + 24in' : '2 x 24in FHD' },
      quantity: 1,
      unitPrice: inrToPaise(is3D ? 32000 : 23000),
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

    // UPS
    assets.push({
      id: `ast_ups_${t.code.toLowerCase()}`,
      created: SEED_TIMESTAMP,
      updated: SEED_TIMESTAMP,
      notes: 'Planned desk UPS',
      attachments: [],
      tag: `UPS-${t.code.slice(-3)}`,
      type: 'ups',
      make: 'Planned',
      model: is3D ? '1.5 kVA UPS' : '1 kVA UPS',
      specs: { cpu: '', gpu: '', ram: '', storage: '', board: '', psu: is3D ? '1.5 kVA' : '1 kVA', case: '', cooler: '', screen: '' },
      quantity: 1,
      unitPrice: inrToPaise(is3D ? 14500 : 8000),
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

    // Keyboard & Mouse
    assets.push({
      id: `ast_per_${t.code.toLowerCase()}`,
      created: SEED_TIMESTAMP,
      updated: SEED_TIMESTAMP,
      notes: 'Planned input peripherals',
      attachments: [],
      tag: `PER-${t.code.slice(-3)}`,
      type: 'peripheral',
      make: 'Planned',
      model: 'Keyboard & Mouse Set',
      specs: { cpu: '', gpu: '', ram: '', storage: '', board: '', psu: '', case: '', cooler: '', screen: '' },
      quantity: 1,
      unitPrice: inrToPaise(2500),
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

  // Shared Studio Assets (Section 8)
  const sharedItems: Array<{
    id: string;
    tag: string;
    type: string;
    model: string;
    qty: number;
    totalInr: number;
  }> = [
    { id: 'ast_sh_01', tag: 'SHD-NAS-01', type: 'storage', model: 'Synology DS923+', qty: 1, totalInr: 71500 },
    { id: 'ast_sh_02', tag: 'SHD-HDD-01', type: 'storage', model: 'IronWolf 8TB', qty: 4, totalInr: 168000 },
    { id: 'ast_sh_03', tag: 'SHD-BKP-01', type: 'storage', model: 'Backup Drive', qty: 2, totalInr: 40000 },
    { id: 'ast_sh_04', tag: 'SHD-NET-01', type: 'network', model: 'Studio Network Gear', qty: 1, totalInr: 75000 },
    { id: 'ast_sh_05', tag: 'SHD-CBL-01', type: 'network', model: 'Structured Cabling', qty: 1, totalInr: 40000 },
    { id: 'ast_sh_06', tag: 'SHD-RCK-01', type: 'ups', model: 'Server Rack & UPS', qty: 1, totalInr: 42000 },
    { id: 'ast_sh_07', tag: 'SHD-OS-01', type: 'software', model: 'Windows 11 Pro License', qty: 13, totalInr: 214695 },
    { id: 'ast_sh_08', tag: 'SHD-AUD-01', type: 'audio', model: 'Sound Gear', qty: 1, totalInr: 75000 },
    { id: 'ast_sh_09', tag: 'SHD-FRN-01', type: 'furniture', model: 'Desk and Chair', qty: 13, totalInr: 325000 },
    { id: 'ast_sh_10', tag: 'SHD-FRN-02', type: 'furniture', model: 'Meeting and Pantry Fitout', qty: 1, totalInr: 60000 },
    { id: 'ast_sh_11', tag: 'SHD-FAC-01', type: 'facility', model: 'Air Conditioner', qty: 3, totalInr: 174000 },
    { id: 'ast_sh_12', tag: 'SHD-FAC-02', type: 'facility', model: 'Electrical and Partitions', qty: 1, totalInr: 400000 },
    { id: 'ast_sh_13', tag: 'SHD-FAC-03', type: 'facility', model: 'Generator', qty: 1, totalInr: 500000 },
    { id: 'ast_sh_14', tag: 'SHD-REG-01', type: 'compliance', model: 'Studio Registration', qty: 1, totalInr: 50000 },
  ];

  for (const s of sharedItems) {
    assets.push({
      id: s.id,
      created: SEED_TIMESTAMP,
      updated: SEED_TIMESTAMP,
      notes: 'Shared studio baseline item (+10% contingency on shared budget)',
      attachments: [],
      tag: s.tag,
      type: s.type,
      make: 'Planned',
      model: s.model,
      specs: { cpu: '', gpu: '', ram: '', storage: '', board: '', psu: '', case: '', cooler: '', screen: '' },
      quantity: s.qty,
      unitPrice: inrToPaise(s.totalInr / s.qty),
      serialNo: '',
      vendor: '',
      invoiceNo: '',
      buyDate: null,
      warrantyEnd: null,
      assignedTo: null,
      status: 'planned',
      seatTier: 'Shared',
      priceEstimateStatus: 'plan',
    });
  }

  // Price quotes checked 14 Dec 2026 (Section 8)
  const rawQuotes: Array<{ id: string; item: string; priceInr: number; note: string }> = [
    { id: 'q_01', item: 'Ryzen 5 9600X', priceInr: 19700, note: 'Checked 14 Dec 2026' },
    { id: 'q_02', item: 'Ryzen 7 9700X', priceInr: 27200, note: 'Checked 14 Dec 2026' },
    { id: 'q_03', item: 'Gigabyte RTX 5060 Windforce OC 8GB', priceInr: 59375, note: 'Checked 14 Dec 2026' },
    { id: 'q_04', item: 'ASUS Dual RTX 5060 Ti 16GB OC', priceInr: 102599, note: 'Checked 14 Dec 2026' },
    { id: 'q_05', item: '32GB DDR5-6000', priceInr: 50950, note: 'Checked 14 Dec 2026' },
    { id: 'q_06', item: '64GB DDR5-6000', priceInr: 99999, note: 'Checked 14 Dec 2026' },
    { id: 'q_07', item: 'Kingston NV3 1TB', priceInr: 16040, note: 'Checked 14 Dec 2026' },
    { id: 'q_08', item: 'WD Black SN850X 2TB', priceInr: 43000, note: 'Checked 14 Dec 2026' },
    { id: 'q_09', item: 'Gigabyte B650M Gaming WiFi', priceInr: 10450, note: 'Checked 14 Dec 2026' },
    { id: 'q_10', item: 'MSI B650M Gaming Plus WiFi', priceInr: 13000, note: 'Estimated (not verified)' },
    { id: 'q_11', item: 'A750GL, Forge 120A, Freezer 36', priceInr: 15000, note: 'Estimated (not verified)' },
    { id: 'q_12', item: 'PN850M, Forge 120A, Freezer 36', priceInr: 17000, note: 'Estimated (not verified)' },
  ];

  const priceQuotes: PriceQuote[] = rawQuotes.map((q) => ({
    id: q.id,
    created: SEED_TIMESTAMP,
    updated: SEED_TIMESTAMP,
    notes: q.note,
    attachments: [],
    item: q.item,
    shop: q.note.startsWith('Estimated') ? 'Estimate' : 'Online Check',
    price: inrToPaise(q.priceInr),
    link: '',
    dateChecked: SEED_DATE,
    inStock: true,
    validUntil: null,
  }));

  // Running costs (Section 9)
  const rawRunningCosts: Array<{
    id: string;
    name: string;
    category: string;
    amountInr: number;
    increasePct: number;
    vendor: string;
  }> = [
    { id: 'rc_01', name: 'Studio Rent', category: 'Rent & Facility', amountInr: 90000, increasePct: 5, vendor: 'Landlord' },
    { id: 'rc_02', name: 'Building Maintenance', category: 'Rent & Facility', amountInr: 12000, increasePct: 5, vendor: 'Facility' },
    { id: 'rc_03', name: 'Electricity', category: 'Utilities', amountInr: 18000, increasePct: 3, vendor: 'TNEB' },
    { id: 'rc_04', name: 'Internet', category: 'Utilities', amountInr: 6000, increasePct: 4, vendor: 'ISP' },
    { id: 'rc_05', name: 'Housekeeping and Pantry', category: 'Housekeeping & Pantry', amountInr: 12000, increasePct: 4, vendor: 'Local Vendor' },
    { id: 'rc_06', name: 'CA and Compliance', category: 'Legal & Compliance', amountInr: 12000, increasePct: 4, vendor: 'Chartered Accountant' },
    { id: 'rc_07', name: 'Substance 3D (5 seats)', category: 'Software & Licenses', amountInr: 55850, increasePct: 0, vendor: 'Adobe' },
    { id: 'rc_08', name: 'Photoshop (6 seats)', category: 'Software & Licenses', amountInr: 20112, increasePct: 0, vendor: 'Adobe' },
    { id: 'rc_09', name: 'Hosting and Backup', category: 'Software & Licenses', amountInr: 5000, increasePct: 4, vendor: 'Cloud Provider' },
    { id: 'rc_10', name: 'Repairs Reserve', category: 'Repairs & Maintenance', amountInr: 5000, increasePct: 4, vendor: 'Service Reserve' },
    { id: 'rc_11', name: 'Studio Insurance', category: 'Legal & Compliance', amountInr: 2083, increasePct: 4, vendor: 'Insurer' },
    { id: 'rc_12', name: 'Monthly Contingency', category: 'Contingency', amountInr: 11902, increasePct: 4, vendor: 'Reserve' },
  ];

  const runningCosts: RunningCost[] = rawRunningCosts.map((rc) => ({
    id: rc.id,
    created: SEED_TIMESTAMP,
    updated: SEED_TIMESTAMP,
    notes: `Year 1 monthly baseline; ${rc.increasePct}% yearly increase`,
    attachments: [],
    name: rc.name,
    category: rc.category,
    amount: inrToPaise(rc.amountInr),
    frequency: 'monthly',
    dueDay: 5,
    startDate: JOIN_DATE,
    endDate: null,
    vendor: rc.vendor,
    autoRenew: true,
    annualIncreasePercent: rc.increasePct,
    priceHistory: [
      {
        date: JOIN_DATE,
        amount: inrToPaise(rc.amountInr),
        reason: 'Year 1 baseline',
      },
    ],
  }));

  // Funding Stages (Investment Plan PDF — Stages 1–3)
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

  // Milestone Incentives (Stage 1 Vertical Slice, Stage 2 Alpha, Stage 3 Launch)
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

export function createBaselineHardwareCartItems(): HardwareCartItem[] {
  const specs: Array<{
    id: string;
    componentName: string;
    category: HardwareCartItem['category'];
    unitPriceInrExGst: number;
    gstPercent: number;
    quantity: number;
    notes: string;
  }> = [
    // --- Workstations: 8 Standard + 5 Upgraded 3D ---
    {
      id: 'cart_01',
      componentName: 'ASUS Dual GeForce RTX 5060 Ti 16GB GDDR7 OC',
      category: 'gpu',
      unitPriceInrExGst: 86948,
      gstPercent: 18,
      quantity: 5,
      notes: '3D Artist Seats (5x) · Sec 8 quote ₹1,02,599 incl. 18% GST',
    },
    {
      id: 'cart_02',
      componentName: 'Gigabyte GeForce RTX 5060 Windforce OC 8GB GDDR7',
      category: 'gpu',
      unitPriceInrExGst: 50318,
      gstPercent: 18,
      quantity: 8,
      notes: 'Standard Seats (8x) · Sec 8 quote ₹59,375 incl. 18% GST',
    },
    {
      id: 'cart_03',
      componentName: 'AMD Ryzen 7 9700X (8-Core/16-Thread AM5 Desktop Processor)',
      category: 'cpu',
      unitPriceInrExGst: 23051,
      gstPercent: 18,
      quantity: 5,
      notes: '3D Artist Seats (5x) · Sec 8 quote ₹27,200 incl. 18% GST',
    },
    {
      id: 'cart_04',
      componentName: 'AMD Ryzen 5 9600X (6-Core/12-Thread AM5 Desktop Processor)',
      category: 'cpu',
      unitPriceInrExGst: 16695,
      gstPercent: 18,
      quantity: 8,
      notes: 'Standard Seats (8x) · Sec 8 quote ₹19,700 incl. 18% GST',
    },
    {
      id: 'cart_05',
      componentName: 'G.Skill Flare X5 / Corsair Vengeance 64GB (2x32GB) DDR5-6000 CL30 EXPO',
      category: 'ram',
      unitPriceInrExGst: 84745,
      gstPercent: 18,
      quantity: 5,
      notes: '3D Artist Seats (5x) · Sec 8 quote ₹99,999 incl. 18% GST',
    },
    {
      id: 'cart_06',
      componentName: 'G.Skill Flare X5 / Corsair Vengeance 32GB (2x16GB) DDR5-6000 CL30 EXPO',
      category: 'ram',
      unitPriceInrExGst: 43178,
      gstPercent: 18,
      quantity: 8,
      notes: 'Standard Seats (8x) · Sec 8 quote ₹50,950 incl. 18% GST',
    },
    {
      id: 'cart_07',
      componentName: 'Western Digital WD_BLACK SN850X 2TB PCIe 4.0 NVMe M.2 2280 SSD',
      category: 'storage',
      unitPriceInrExGst: 36441,
      gstPercent: 18,
      quantity: 5,
      notes: '3D Artist Seats (5x) · Sec 8 quote ₹43,000 incl. 18% GST',
    },
    {
      id: 'cart_08',
      componentName: 'Kingston NV3 1TB PCIe 4.0 NVMe M.2 2280 Internal SSD',
      category: 'storage',
      unitPriceInrExGst: 13593,
      gstPercent: 18,
      quantity: 8,
      notes: 'Standard Seats (8x) · Sec 8 quote ₹16,040 incl. 18% GST',
    },
    {
      id: 'cart_09',
      componentName: 'MSI B650M Gaming Plus WiFi Micro-ATX AM5 Motherboard',
      category: 'workstation',
      unitPriceInrExGst: 11017,
      gstPercent: 18,
      quantity: 5,
      notes: '3D Artist Seats (5x) · Sec 8 est. ₹13,000 incl. GST',
    },
    {
      id: 'cart_10',
      componentName: 'Gigabyte B650M Gaming WiFi Micro-ATX AM5 Motherboard',
      category: 'workstation',
      unitPriceInrExGst: 8856,
      gstPercent: 18,
      quantity: 8,
      notes: 'Standard Seats (8x) · Sec 8 quote ₹10,450 incl. 18% GST',
    },
    {
      id: 'cart_11',
      componentName: 'DeepCool PN850M 850W 80+ Gold ATX 3.1 Fully Modular PSU',
      category: 'workstation',
      unitPriceInrExGst: 8051,
      gstPercent: 18,
      quantity: 5,
      notes: '3D Artist Seats (5x) · Sec 8 PSU est. (~₹9,500 incl. GST)',
    },
    {
      id: 'cart_12',
      componentName: 'MSI MAG A750GL PCIE5 750W 80+ Gold Fully Modular PSU',
      category: 'workstation',
      unitPriceInrExGst: 6780,
      gstPercent: 18,
      quantity: 8,
      notes: 'Standard Seats (8x) · Sec 8 PSU est. (~₹8,000 incl. GST)',
    },
    {
      id: 'cart_13',
      componentName: 'MSI MAG Forge 120A Airflow Mid-Tower ATX Gaming Case',
      category: 'workstation',
      unitPriceInrExGst: 3390,
      gstPercent: 18,
      quantity: 13,
      notes: 'All 13 Seats · Sec 8 chassis est. (~₹4,000 incl. GST)',
    },
    {
      id: 'cart_14',
      componentName: 'ARCTIC Freezer 36 Black Dual-Fan Tower CPU Cooler',
      category: 'cpu',
      unitPriceInrExGst: 2542,
      gstPercent: 18,
      quantity: 13,
      notes: 'All 13 Seats · Sec 8 cooler est. (~₹3,000 incl. GST)',
    },

    // --- Displays, Desk UPS & Peripherals ---
    {
      id: 'cart_15',
      componentName: 'LG 27UP650-W / Dell S2725QS 27-inch 4K UHD IPS Monitor',
      category: 'monitor',
      unitPriceInrExGst: 18644,
      gstPercent: 18,
      quantity: 5,
      notes: '3D Artist Primary 4K Display (5x) · ~₹22,000 incl. GST',
    },
    {
      id: 'cart_16',
      componentName: 'LG 24MR400-B / Dell S2425H 24-inch Full HD 100Hz IPS Monitor',
      category: 'monitor',
      unitPriceInrExGst: 9322,
      gstPercent: 18,
      quantity: 21,
      notes: '16 Standard Dual Monitors (8x2) + 5 3D Secondary Displays · ~₹11,000 incl. GST',
    },
    {
      id: 'cart_17',
      componentName: 'APC Back-UPS BR1500G-IN / CyberPower UT1500E 1500VA (1.5 kVA)',
      category: 'ups',
      unitPriceInrExGst: 12288,
      gstPercent: 18,
      quantity: 5,
      notes: '3D Artist Desk UPS (5x) · Sec 8 plan ₹14,500 incl. GST',
    },
    {
      id: 'cart_18',
      componentName: 'APC Back-UPS BX1100C-IN 1100VA / 660W (1 kVA)',
      category: 'ups',
      unitPriceInrExGst: 6780,
      gstPercent: 18,
      quantity: 8,
      notes: 'Standard Seat Desk UPS (8x) · Sec 8 plan ₹8,000 incl. GST',
    },
    {
      id: 'cart_19',
      componentName: 'Logitech MK270r / MK345 Wireless Keyboard & Mouse Combo',
      category: 'peripheral',
      unitPriceInrExGst: 2119,
      gstPercent: 18,
      quantity: 13,
      notes: 'All 13 Seats · Sec 8 plan ₹2,500 incl. GST',
    },

    // --- Shared Studio IT, Storage, Network, Audio & Office Assets (ast_sh_01..ast_sh_14) ---
    {
      id: 'cart_20',
      componentName: 'Synology DiskStation DS923+ 4-Bay NAS Enclosure (Ryzen R1600)',
      category: 'nas',
      unitPriceInrExGst: 60593,
      gstPercent: 18,
      quantity: 1,
      notes: 'SHD-NAS-01 · Central studio NAS server (Sec 8 ₹71,500 incl. GST)',
    },
    {
      id: 'cart_21',
      componentName: 'Seagate IronWolf 8TB NAS 3.5" SATA Internal HDD (ST8000VN004)',
      category: 'storage',
      unitPriceInrExGst: 35593,
      gstPercent: 18,
      quantity: 4,
      notes: 'SHD-HDD-01 · 4x 8TB drives for Synology DS923+ (Sec 8 ₹42,000/ea)',
    },
    {
      id: 'cart_22',
      componentName: 'Seagate Expansion / WD Elements 8TB USB 3.0 External Backup HDD',
      category: 'storage',
      unitPriceInrExGst: 16949,
      gstPercent: 18,
      quantity: 2,
      notes: 'SHD-BKP-01 · 2x cold/offsite backup drives (Sec 8 ₹20,000/ea)',
    },
    {
      id: 'cart_23',
      componentName: 'TP-Link Omada ER605 Router + TL-SG1024DE 24-Port Switch + EAP650 AP',
      category: 'network',
      unitPriceInrExGst: 63559,
      gstPercent: 18,
      quantity: 1,
      notes: 'SHD-NET-01 · Core studio router, 24-port gigabit switch & Wi-Fi 6 AP',
    },
    {
      id: 'cart_24',
      componentName: 'D-Link Cat6 UTP 305m Cable Box + 24-Port Patch Panel & RJ45 Drops',
      category: 'network',
      unitPriceInrExGst: 33898,
      gstPercent: 18,
      quantity: 1,
      notes: 'SHD-CBL-01 · Structured LAN cabling & wall drops for 13 desks + NAS',
    },
    {
      id: 'cart_25',
      componentName: 'Valrack 9U Wall-Mount Server Rack + APC Smart-UPS 2kVA Online',
      category: 'ups',
      unitPriceInrExGst: 35593,
      gstPercent: 18,
      quantity: 1,
      notes: 'SHD-RCK-01 · Rack enclosure + dedicated NAS/network UPS',
    },
    {
      id: 'cart_26',
      componentName: 'Microsoft Windows 11 Pro 64-Bit OEM / FPP Retail License Key',
      category: 'other',
      unitPriceInrExGst: 13994,
      gstPercent: 18,
      quantity: 13,
      notes: 'SHD-OS-01 · 13 commercial OS licenses (Sec 8 ₹2,14,695 total)',
    },
    {
      id: 'cart_27',
      componentName: 'Focusrite Scarlett 2i2 4th Gen + Kali LP-6 V2 + Beyerdynamic DT 770 Pro + Rode NT1 5th Gen',
      category: 'peripheral',
      unitPriceInrExGst: 63559,
      gstPercent: 18,
      quantity: 1,
      notes: 'SHD-AUD-01 · Sound Designer studio audio interface, monitors, mic & cans',
    },
    {
      id: 'cart_28',
      componentName: 'Green Soul Zodiac Pro Ergonomic Chair + 150x75cm Studio Desk',
      category: 'facility',
      unitPriceInrExGst: 21186,
      gstPercent: 18,
      quantity: 13,
      notes: 'SHD-FRN-01 · 13 ergonomic workstations & steel-frame studio desks',
    },
    {
      id: 'cart_29',
      componentName: 'Featherlite 6-Seater Conference Table + Samsung Fridge & IFB Microwave Fitout',
      category: 'facility',
      unitPriceInrExGst: 50847,
      gstPercent: 18,
      quantity: 1,
      notes: 'SHD-FRN-02 · Meeting table, whiteboard & pantry appliances',
    },
    {
      id: 'cart_30',
      componentName: 'Daikin / LG 1.5 Ton 5-Star Inverter Split AC (MTKM50U)',
      category: 'facility',
      unitPriceInrExGst: 49153,
      gstPercent: 18,
      quantity: 3,
      notes: 'SHD-FAC-01 · 3 split AC units for main dev floor & sound booth',
    },
    {
      id: 'cart_31',
      componentName: 'Havells 3-Phase DB Panel + Dedicated Earthing + Drywall Partitions & LED Lighting',
      category: 'facility',
      unitPriceInrExGst: 338983,
      gstPercent: 18,
      quantity: 1,
      notes: 'SHD-FAC-02 · Electrical fit-out, workstation cabling & room partitions',
    },
    {
      id: 'cart_32',
      componentName: 'Kirloskar / Mahindra Powerol 15 kVA Silent Diesel Generator w/ AMF Panel',
      category: 'facility',
      unitPriceInrExGst: 423729,
      gstPercent: 18,
      quantity: 1,
      notes: 'SHD-FAC-03 · Optional 15 kVA backup generator (₹5.00L incl. GST)',
    },
    {
      id: 'cart_33',
      componentName: 'Private Limited Incorporation + GST + MSME + Chennai Trade Registration Bundle',
      category: 'other',
      unitPriceInrExGst: 50000,
      gstPercent: 0,
      quantity: 1,
      notes: 'SHD-REG-01 · Statutory studio entity setup & compliance fees',
    },
  ];

  return specs.map((s) => ({
    id: s.id,
    created: SEED_TIMESTAMP,
    updated: SEED_TIMESTAMP,
    notes: s.notes,
    attachments: [],
    componentName: s.componentName,
    category: s.category,
    vendorName: '',
    productLink: '',
    unitPrice: inrToPaise(s.unitPriceInrExGst),
    gstPercent: s.gstPercent,
    quantity: s.quantity,
    quoteValidUntil: '2027-01-15',
    status: 'draft',
    budgetYear: 1,
    linkedExpenseId: null,
  }));
}
