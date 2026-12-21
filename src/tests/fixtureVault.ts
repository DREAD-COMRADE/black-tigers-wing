import type { CategoryLockedTotal, ManifestLineItem, PayrollRoleLocked } from '../budgetModel/data/types';
import type { SourcedHardwareLink } from '../db/sourcedHardwareLinks';
import { inrToPaise } from '../utils/format';
import type { StudioVaultData } from '../vault/runtimeVault';

function makeLine(
  lineNo: number,
  categoryNo: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8,
  categoryName: string,
  item: string,
  qty: number,
  exGstUnitInr: number,
  defaultGstRatePct: number,
  depreciationBlock: ManifestLineItem['depreciationBlock'],
): ManifestLineItem {
  const exGstTotalLockedInr = qty * exGstUnitInr;
  const gst = Math.round((exGstTotalLockedInr * defaultGstRatePct) / 100);
  return {
    lineNo,
    categoryNo,
    categoryName,
    item,
    qty,
    exGstUnitInr,
    exGstTotalLockedInr,
    incGstTotalLockedInr: exGstTotalLockedInr + gst,
    defaultGstRatePct,
    depreciationBlock,
    source: 'LOCKED',
  };
}

export function createSyntheticFixtureVault(): StudioVaultData {
  // 10 completely fictional roles covering PF cap, PT, statutory bonus eligibility, 5 Art roles & 9 tags
  const payrollRoles: PayrollRoleLocked[] = [
    { id: 'r1', role: 'Game Director', isDirector: true, hardwareTier: '1-Heavy', monthlyGrossInr: 80000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
    { id: 'r2', role: 'Lead Gameplay Programmer', isDirector: false, hardwareTier: '2-Standard', monthlyGrossInr: 60000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
    { id: 'r3', role: 'Senior 3D Generalist', isDirector: false, hardwareTier: '1-Heavy', monthlyGrossInr: 55000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
    { id: 'r4', role: '3D Generalist', isDirector: false, hardwareTier: '1-Heavy', monthlyGrossInr: 40000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
    { id: 'r5', role: 'Mid Gameplay Programmer', isDirector: false, hardwareTier: '2-Standard', monthlyGrossInr: 45000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
    { id: 'r6', role: 'Junior Gameplay Programmer', isDirector: false, hardwareTier: '2-Standard', monthlyGrossInr: 36000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
    { id: 'r7', role: 'Game Designer', isDirector: false, hardwareTier: '2-Standard', monthlyGrossInr: 35000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
    { id: 'r8', role: '3D Generalist', isDirector: false, hardwareTier: '1-Heavy', monthlyGrossInr: 40000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
    { id: 'r9', role: '3D Generalist', isDirector: false, hardwareTier: '1-Heavy', monthlyGrossInr: 40000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
    { id: 'r10', role: '3D Generalist', isDirector: false, hardwareTier: '1-Heavy', monthlyGrossInr: 40000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
  ];

  const roleCount = payrollRoles.length; // 10

  // Synthetic manifest covering all 8 categories and matching calculator check IDs
  const manifestLines: ManifestLineItem[] = [
    makeLine(1, 1, 'Workstation PCs', 'Synthetic GPU Tier A', 5, 40000, 18, 'computers_software_40'),
    makeLine(2, 1, 'Workstation PCs', 'Synthetic GPU Tier B', 5, 25000, 18, 'computers_software_40'),
    makeLine(4, 1, 'Workstation PCs', 'Synthetic CPU Tier A', 5, 22000, 18, 'computers_software_40'),
    makeLine(5, 1, 'Workstation PCs', 'Synthetic CPU Tier B', 5, 15000, 18, 'computers_software_40'),
    makeLine(7, 1, 'Workstation PCs', 'Synthetic RAM Kit', roleCount, 8000, 18, 'computers_software_40'),
    makeLine(9, 1, 'Workstation PCs', 'Synthetic NVMe SSD', roleCount, 6000, 18, 'computers_software_40'),
    makeLine(15, 1, 'Workstation PCs', 'Synthetic Tower Case', roleCount, 5000, 18, 'computers_software_40'),
    makeLine(16, 2, 'Monitors & Mounts', 'Synthetic 4K Display', 4, 24000, 18, 'computers_software_40'),
    makeLine(17, 2, 'Monitors & Mounts', 'Synthetic FHD Display', roleCount * 2 - 4, 10000, 18, 'computers_software_40'),
    makeLine(22, 2, 'Monitors & Mounts', 'Synthetic DP Cable', roleCount * 2, 500, 18, 'computers_software_40'),
    makeLine(26, 3, 'Peripherals', 'Synthetic KB+Mouse Combo', roleCount, 3000, 18, 'computers_software_40'),
    makeLine(35, 4, 'NAS & Storage', 'Synthetic NAS Drive 4TB', 4, 9000, 18, 'computers_software_40'),
    makeLine(38, 5, 'Networking', 'Synthetic Switch 16-Port', 1, 18000, 18, 'computers_software_40'),
    makeLine(42, 6, 'Power & UPS', 'Synthetic Online UPS', 2, 30000, 18, 'plant_machinery_15'),
    makeLine(46, 7, 'Office Furniture', 'Synthetic Desk Set (Exempt Test)', 10, 8000, 0, 'furniture_10'),
    makeLine(50, 8, 'Fit-out & Misc', 'Synthetic Acoustic Panels', 1, 25000, 18, 'plant_machinery_15'),
  ];

  const categoryMap = new Map<number, CategoryLockedTotal>();
  for (const line of manifestLines) {
    const existing = categoryMap.get(line.categoryNo) ?? {
      categoryNo: line.categoryNo,
      name: line.categoryName,
      exGst: 0,
      gst: 0,
      incGst: 0,
    };
    const gst = line.incGstTotalLockedInr - line.exGstTotalLockedInr;
    existing.exGst += line.exGstTotalLockedInr;
    existing.gst += gst;
    existing.incGst += line.incGstTotalLockedInr;
    categoryMap.set(line.categoryNo, existing);
  }
  const categoryLockedTotals = [...categoryMap.values()].sort((a, b) => a.categoryNo - b.categoryNo);

  const sourcedHardwareLinks: Record<number, SourcedHardwareLink> = {};
  for (const line of manifestLines) {
    sourcedHardwareLinks[line.lineNo] = {
      vendorName: 'vendor.example',
      productLink: `https://vendor.example/item-${line.lineNo}`,
      linkNote: 'Synthetic fixture link',
    };
  }

  const hwExTotal = categoryLockedTotals.reduce((s, c) => s + c.exGst, 0);
  const hwIncTotal = categoryLockedTotals.reduce((s, c) => s + c.incGst, 0);

  return {
    version: 1,
    specVersion: '2026-12-19-funding-890cr',
    categoryLockedTotals,
    manifestLines,
    payrollRoles,
    incrementPolicyNotes: ['Synthetic test increment note'],
    roleToHardwareTiers: [
      {
        tier: '1-Heavy',
        seats: 6,
        roles: 'Director, Art Seats',
        gpu: 'Synthetic GPU Tier A',
        cpuRam: 'Synthetic CPU / RAM',
        storage: 'Synthetic NVMe',
      },
      {
        tier: '2-Standard',
        seats: 4,
        roles: 'Programming, Design',
        gpu: 'Synthetic GPU Tier B',
        cpuRam: 'Synthetic CPU / RAM',
        storage: 'Synthetic NVMe',
      },
    ],
    sourcedHardwareLinks,
    pdfStageAllocations: [
      {
        id: 'stg_01',
        name: 'Stage 1 — Prototype',
        window: 'Months 1–12',
        targetAmount: inrToPaise(10000000),
        basePlanCost: inrToPaise(8500000),
        allowances: inrToPaise(1000000),
        recoverableExtras: inrToPaise(500000),
        gate: 'Playable vertical slice complete',
        notes: 'Synthetic Stage 1',
      },
      {
        id: 'stg_02',
        name: 'Stage 2 — Production',
        window: 'Months 13–30',
        targetAmount: inrToPaise(5000000),
        basePlanCost: inrToPaise(4500000),
        allowances: inrToPaise(500000),
        recoverableExtras: 0,
        gate: 'Alpha milestone reached',
        notes: 'Synthetic Stage 2',
      },
      {
        id: 'stg_03',
        name: 'Stage 3 — Launch',
        window: 'Months 31–60',
        targetAmount: inrToPaise(15000000),
        basePlanCost: inrToPaise(14000000),
        allowances: inrToPaise(1000000),
        recoverableExtras: 0,
        gate: 'Release candidate signed off',
        notes: 'Synthetic Stage 3',
      },
    ],
    pdfSetupSummary: {
      standardSeatsTotal: inrToPaise(400000),
      upgraded3DSeatsTotal: inrToPaise(600000),
      seatContingency8Pct: inrToPaise(80000),
      totalSeatsWithContingency: inrToPaise(1080000),
      blockAItInfra: inrToPaise(200000),
      blockBFitoutWithGenerator: inrToPaise(300000),
      blockBFitoutWithoutGenerator: inrToPaise(180000),
      sharedContingency10PctWithGen: inrToPaise(50000),
      sharedContingency10PctWithoutGen: inrToPaise(38000),
      totalSetupWithGenerator: inrToPaise(1630000),
      totalSetupWithoutGenerator: inrToPaise(1498000),
      y1RunningMonthlyTotal: inrToPaise(250000),
      y1RunningAnnualTotal: inrToPaise(3000000),
      suggested6MonthReserve: inrToPaise(1500000),
    },
    section5Allowances: [
      {
        id: 'alw_1',
        label: 'Synthetic Contingency Buffer',
        amount: inrToPaise(1500000),
        stageWindow: 'Year 1–2',
        notes: 'Synthetic allowance',
      },
      {
        id: 'alw_2',
        label: 'Synthetic QA Allowance',
        amount: inrToPaise(1000000),
        stageWindow: 'Year 3',
        notes: 'Synthetic QA',
      },
    ],
    rebalancedArtSeats: [
      {
        personId: 'per_03',
        seatCode: 'DCS-003',
        unifiedRole: 'Senior 3D Generalist',
        legacyRole: 'Technical Artist',
        monthlyGrossInr: 55000,
        primarySpecializations: ['Lighting', 'VFX', 'Material Creation'],
        supportSpecializations: ['UV Mapping', 'Texturing'],
        specializationNotes: 'Synthetic senior art seat',
      },
      {
        personId: 'per_04',
        seatCode: 'DCS-004',
        unifiedRole: '3D Generalist',
        legacyRole: 'Character Artist',
        monthlyGrossInr: 40000,
        primarySpecializations: ['Organic Modeling', 'Texturing'],
        supportSpecializations: ['UV Mapping', 'HSM'],
        specializationNotes: 'Synthetic character seat',
      },
      {
        personId: 'per_08',
        seatCode: 'DCS-008',
        unifiedRole: '3D Generalist',
        legacyRole: 'Environment Artist',
        monthlyGrossInr: 40000,
        primarySpecializations: ['HSM', 'UV Mapping'],
        supportSpecializations: ['Texturing', 'Lighting'],
        specializationNotes: 'Synthetic environment seat',
      },
      {
        personId: 'per_09',
        seatCode: 'DCS-009',
        unifiedRole: '3D Generalist',
        legacyRole: 'Hard Surface Artist',
        monthlyGrossInr: 40000,
        primarySpecializations: ['HSM', 'Animation'],
        supportSpecializations: ['UV Mapping', 'Material Creation'],
        specializationNotes: 'Synthetic hard surface seat',
      },
      {
        personId: 'per_10',
        seatCode: 'DCS-010',
        unifiedRole: '3D Generalist',
        legacyRole: 'Rigging Artist',
        monthlyGrossInr: 40000,
        primarySpecializations: ['Rigging', 'Animation'],
        supportSpecializations: ['UV Mapping', 'Organic Modeling'],
        specializationNotes: 'Synthetic rigging seat',
      },
    ],
    artDisplayNameByPersonId: {
      per_03: 'Senior 3D Generalist',
      per_04: '3D Generalist (Character)',
      per_08: '3D Generalist (Environment)',
      per_09: '3D Generalist (Hard Surface)',
      per_10: '3D Generalist (Rigging)',
    },
    artMonthlyPoolInr: 215000,
    defaultCategoryBudgetsInr: {
      Payroll: 500000,
      'Rent & Facility': 120000,
      Utilities: 20000,
      'Software & Licenses': 25000,
      'Hardware & Peripherals': hwIncTotal,
    },
    defaultRunningCosts: [
      {
        id: 'rc_rent',
        label: 'Office Rent',
        amountMonthlyInr: 120000,
        gstApplicable: true,
        itcEligible: 'yes',
        source: 'PLACEHOLDER',
        note: 'Synthetic office rent',
      },
      {
        id: 'rc_power',
        label: 'Electricity & Internet',
        amountMonthlyInr: 20000,
        gstApplicable: true,
        itcEligible: 'yes',
        source: 'PLACEHOLDER',
        note: 'Synthetic utilities',
      },
      {
        id: 'rc_sw',
        label: 'Per-Seat Art Software',
        amountMonthlyInr: 4000,
        perArtSeat: true,
        gstApplicable: true,
        itcEligible: 'yes',
        source: 'PLACEHOLDER',
        note: 'Synthetic software',
      },
      {
        id: 'rc_ops',
        label: 'Housekeeping & Pantry',
        amountMonthlyInr: 15000,
        gstApplicable: false,
        itcEligible: 'no',
        source: 'PLACEHOLDER',
        note: 'Synthetic ops',
      },
    ],
    knownSpecIssues: [
      {
        id: 1,
        lineRef: 'Line 46',
        issue: 'GST treatment placeholder',
        suggestedHandling: 'Verify with CA',
      },
    ],
    openQuestions: [
      {
        id: 1,
        topic: 'Facility',
        question: 'Confirm office carpet area in Chennai',
      },
    ],
    hardwareTierSpecs: {
      t1: {
        model: 'Synthetic Heavy Rig',
        towerPriceIncGstInr: 120000,
        specs: { cpu: 'CPU-A', gpu: 'GPU-A', ram: '32GB', storage: '1TB', board: 'MB-A', psu: '750W', case: 'ATX', cooler: 'Air', screen: '4K Monitor' },
        screenDesc: '4K Monitor',
        monitorPriceIncGstInr: 28000,
      },
      t2: {
        model: 'Synthetic Standard Rig',
        towerPriceIncGstInr: 90000,
        specs: { cpu: 'CPU-B', gpu: 'GPU-B', ram: '32GB', storage: '1TB', board: 'MB-B', psu: '650W', case: 'ATX', cooler: 'Air', screen: 'FHD Monitor' },
        screenDesc: 'FHD Monitor',
        monitorPriceIncGstInr: 12000,
      },
      t3a: {
        model: 'Synthetic Heavy Rig B',
        towerPriceIncGstInr: 110000,
        specs: { cpu: 'CPU-A', gpu: 'GPU-A', ram: '32GB', storage: '1TB', board: 'MB-A', psu: '750W', case: 'ATX', cooler: 'Air', screen: '4K Monitor' },
        screenDesc: '4K Monitor',
        monitorPriceIncGstInr: 28000,
      },
      t3b: {
        model: 'Synthetic Standard Rig B',
        towerPriceIncGstInr: 85000,
        specs: { cpu: 'CPU-B', gpu: 'GPU-B', ram: '32GB', storage: '1TB', board: 'MB-B', psu: '650W', case: 'ATX', cooler: 'Air', screen: 'FHD Monitor' },
        screenDesc: 'FHD Monitor',
        monitorPriceIncGstInr: 12000,
      },
    },
    sharedStudioAssets: [
      { id: 'sh_1', tag: 'NAS-01', type: 'NAS', model: 'Synthetic NAS Box', qty: 1, totalInr: 45000 },
      { id: 'sh_2', tag: 'UPS-01', type: 'UPS', model: 'Synthetic Online UPS', qty: 2, totalInr: 60000 },
    ],
    salaryUpgradesInr: {
      per_01: { prevAmountsInr: [100000], nextAmountInr: 80000 },
      per_03: { prevAmountsInr: [65000], nextAmountInr: 55000 },
    },
    prevStageAmountsInr: {
      stg_01: 9000000,
      stg_02: 4500000,
      stg_03: 13500000,
    },
    planDefaults: {
      annualIncrementPercent: 9,
      defaultRetentionPercent: 5,
      retentionLockMonths: 12,
      healthInsuranceAnnualPerPersonInr: 15000,
      officeRentDepositInr: 720000,
      recoverableGstCreditInr: 300000,
      generatorCapexInr: 120000,
      year4HardwareRefreshInr: 500000,
      meritPoolPercent: 9,
      hardwareCartAllocatedBudgetInr: hwExTotal,
      hardwareSeatPlanBudgetInr: categoryLockedTotals[0]?.incGst ?? 0,
    },
    modelDefaults: {
      artSeatCount: 5,
      milestoneBonusPoolPctOfStaffGross: 5,
      recruitmentPctY1: 10,
      retentionBonusPctOfStaffGross: 5,
    },
    leanPlan: {
      specVersion: '2026-12-21-synthetic-lean',
      categoryLockedTotals,
      manifestLines: manifestLines.map((l) =>
        l.lineNo === 50 ? { ...l, qty: 0, exGstTotalLockedInr: 0, incGstTotalLockedInr: 0 } : l,
      ),
      payrollRoles: [
        ...payrollRoles,
        { id: 'r11', role: 'Animator', isDirector: false, hardwareTier: '1-Heavy', monthlyGrossInr: 32000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
        { id: 'r12', role: 'Gameplay Programmer', isDirector: false, hardwareTier: '2-Standard', monthlyGrossInr: 30000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
      ],
      incrementPolicyNotes: ['Synthetic lean increment note'],
      roleToHardwareTiers: [
        {
          tier: '1-Heavy',
          seats: 7,
          roles: 'Director, Art Seats, Animator',
          gpu: 'Synthetic GPU Tier A',
          cpuRam: 'Synthetic CPU / RAM',
          storage: 'Synthetic NVMe',
        },
        {
          tier: '2-Standard',
          seats: 5,
          roles: 'Programming, Design',
          gpu: 'Synthetic GPU Tier B',
          cpuRam: 'Synthetic CPU / RAM',
          storage: 'Synthetic NVMe',
        },
      ],
      sourcedHardwareLinks,
      pdfStageAllocations: [
        {
          id: 'stg_01',
          name: 'Stage 1 — Prototype',
          window: 'Months 1–12',
          targetAmount: inrToPaise(10000000),
          basePlanCost: inrToPaise(8500000),
          allowances: 0,
          recoverableExtras: inrToPaise(500000),
          gate: 'Playable vertical slice complete',
          notes: 'Synthetic Lean Stage 1',
        },
        {
          id: 'stg_02',
          name: 'Stage 2 — Production',
          window: 'Months 13–30',
          targetAmount: inrToPaise(5000000),
          basePlanCost: inrToPaise(4500000),
          allowances: inrToPaise(500000),
          recoverableExtras: 0,
          gate: 'Alpha milestone reached',
          notes: 'Synthetic Lean Stage 2',
        },
        {
          id: 'stg_03',
          name: 'Stage 3 — Launch',
          window: 'Months 31–60',
          targetAmount: inrToPaise(15000000),
          basePlanCost: inrToPaise(14000000),
          allowances: inrToPaise(1000000),
          recoverableExtras: 0,
          gate: 'Release candidate signed off',
          notes: 'Synthetic Lean Stage 3',
        },
      ],
      pdfSetupSummary: {
        standardSeatsTotal: inrToPaise(400000),
        upgraded3DSeatsTotal: inrToPaise(600000),
        seatContingency8Pct: inrToPaise(80000),
        totalSeatsWithContingency: inrToPaise(1080000),
        blockAItInfra: inrToPaise(200000),
        blockBFitoutWithGenerator: inrToPaise(300000),
        blockBFitoutWithoutGenerator: inrToPaise(180000),
        sharedContingency10PctWithGen: inrToPaise(50000),
        sharedContingency10PctWithoutGen: inrToPaise(38000),
        totalSetupWithGenerator: inrToPaise(1630000),
        totalSetupWithoutGenerator: inrToPaise(1498000),
        y1RunningMonthlyTotal: inrToPaise(250000),
        y1RunningAnnualTotal: inrToPaise(3000000),
        suggested6MonthReserve: inrToPaise(1500000),
      },
      section5Allowances: [
        {
          id: 'alw_1',
          label: 'Synthetic Marketing',
          amount: inrToPaise(1000000),
          stageWindow: 'Stage 3 (Years 4–5)',
          notes: 'Synthetic marketing',
        },
        {
          id: 'alw_2',
          label: 'Synthetic Legal',
          amount: inrToPaise(500000),
          stageWindow: 'Stage 2 (Year 3)',
          notes: 'Synthetic legal',
        },
      ],
      rebalancedArtSeats: [],
      artDisplayNameByPersonId: {
        per_11: 'Animator (New)',
        per_12: 'Gameplay Programmer (New)',
      },
      artMonthlyPoolInr: 247000,
      defaultCategoryBudgetsInr: {
        Payroll: 550000,
        'Rent & Facility': 120000,
        Utilities: 20000,
        'Software & Licenses': 25000,
      },
      defaultRunningCosts: [
        {
          id: 'rc_rent',
          label: 'Office Rent',
          amountMonthlyInr: 120000,
          gstApplicable: true,
          itcEligible: 'yes',
          source: 'PLACEHOLDER',
          note: 'Synthetic lean rent',
        },
      ],
      knownSpecIssues: [],
      openQuestions: [],
      hardwareTierSpecs: {
        t1: {
          model: 'Synthetic Heavy Rig',
          towerPriceIncGstInr: 120000,
          specs: { cpu: 'CPU-A', gpu: 'GPU-A', ram: '32GB', storage: '1TB', board: 'MB-A', psu: '750W', case: 'ATX', cooler: 'Air', screen: '4K Monitor' },
          screenDesc: '4K Monitor',
          monitorPriceIncGstInr: 28000,
        },
        t2: {
          model: 'Synthetic Standard Rig',
          towerPriceIncGstInr: 90000,
          specs: { cpu: 'CPU-B', gpu: 'GPU-B', ram: '32GB', storage: '1TB', board: 'MB-B', psu: '650W', case: 'ATX', cooler: 'Air', screen: 'FHD Monitor' },
          screenDesc: 'FHD Monitor',
          monitorPriceIncGstInr: 12000,
        },
        t3a: {
          model: 'Synthetic Heavy Rig B',
          towerPriceIncGstInr: 110000,
          specs: { cpu: 'CPU-A', gpu: 'GPU-A', ram: '32GB', storage: '1TB', board: 'MB-A', psu: '750W', case: 'ATX', cooler: 'Air', screen: '4K Monitor' },
          screenDesc: '4K Monitor',
          monitorPriceIncGstInr: 28000,
        },
        t3b: {
          model: 'Synthetic Standard Rig B',
          towerPriceIncGstInr: 85000,
          specs: { cpu: 'CPU-B', gpu: 'GPU-B', ram: '32GB', storage: '1TB', board: 'MB-B', psu: '650W', case: 'ATX', cooler: 'Air', screen: 'FHD Monitor' },
          screenDesc: 'FHD Monitor',
          monitorPriceIncGstInr: 12000,
        },
      },
      sharedStudioAssets: [
        { id: 'sh_1', tag: 'NAS-01', type: 'NAS', model: 'Synthetic NAS Box', qty: 1, totalInr: 45000 },
      ],
      salaryUpgradesInr: {},
      prevStageAmountsInr: {},
      planDefaults: {
        annualIncrementPercent: 9,
        defaultRetentionPercent: 5,
        retentionLockMonths: 12,
        healthInsuranceAnnualPerPersonInr: 15000,
        officeRentDepositInr: 720000,
        recoverableGstCreditInr: 300000,
        generatorCapexInr: 0,
        year4HardwareRefreshInr: 500000,
        meritPoolPercent: 9,
        hardwareCartAllocatedBudgetInr: hwExTotal,
        hardwareSeatPlanBudgetInr: categoryLockedTotals[0]?.incGst ?? 0,
      },
      modelDefaults: {
        artSeatCount: 6,
        milestoneBonusPoolPctOfStaffGross: 0,
        recruitmentPctY1: 5,
        retentionBonusPctOfStaffGross: 5,
      },
    },
  };
}
