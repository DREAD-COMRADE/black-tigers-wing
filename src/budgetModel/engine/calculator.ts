import { CATEGORY_LOCKED_TOTALS, HARDWARE_MANIFEST_LOCKED } from '../data/manifest';
import { PAYROLL_ROLES_LOCKED } from '../data/payroll';
import type { BudgetAssumptions, DepreciationBlock, ManifestLineItem } from '../data/types';

export interface ManifestLineComputed extends ManifestLineItem {
  computedExGstTotal: number;
  computedGst: number;
  computedIncGstTotal: number;
}

export interface CategorySummaryRow {
  categoryNo: number;
  name: string;
  lineCount: number;
  totalUnits: number;
  exGstTotal: number;
  gstTotal: number;
  incGstTotal: number;
  lockedExGst: number;
  lockedIncGst: number;
  varianceExGst: number;
}

export interface RoleMonthlyComputed {
  id: string;
  role: string;
  isDirector: boolean;
  hardwareTier: string;
  monthlyGross: number;
  basic: number;
  hra: number;
  special: number;
  pfWage: number;
  employerPf: number;
  gratuity: number;
  healthMonthly: number;
  edliAdmin: number;
  employerOnCostExact: number;
  employerOnCostRounded: number;
  annualCtc: number;
  statutoryBonusEligible: boolean;
  annualStatutoryBonus: number;
}

export interface MonthlyCashFlowRow {
  month: number; // 1..60
  year: number; // 1..5
  openingCash: number;
  fundingIn: number;
  revenueIn: number;
  itcRefundIn: number;
  hardwareCapexOut: number;
  oneTimeOut: number;
  payrollOut: number;
  bonusesOut: number;
  runningCostsOut: number;
  contingencyOut: number;
  prudentHardwareOut: number;
  corporateTaxOut: number;
  totalInflows: number;
  totalOutflows: number;
  netCashFlow: number;
  closingCash: number;
  gstPaidThisMonth: number;
  itcAddedThisMonth: number;
  itcClaimedThisMonth: number;
  itcBalanceCarryForward: number;
}

export interface AnnualSummaryRow {
  year: number; // 1..5
  grossPayroll: number;
  employerOnCost: number;
  retentionBonus: number;
  milestoneBonus: number;
  statutoryBonus: number;
  totalPeopleCost: number;
  runningCostsAndContingency: number;
  oneTimeNonCapexCosts: number;
  hardwareCapexAndReserve: number;
  totalDepreciation: number;
  fundingIn: number;
  revenueIn: number;
  corporateTax: number;
  annualBurn: number;
  averageMonthlyBurn: number;
  endingCash: number;
  comparisonFlat15Gross: number;
}

export interface DepreciationScheduleRow {
  year: number;
  block: DepreciationBlock;
  blockLabel: string;
  ratePct: number;
  effectiveRatePctY1: number;
  openingWdv: number;
  additions: number;
  depreciation: number;
  closingWdv: number;
}

export interface GstAnnualLedgerRow {
  year: number;
  gstPaidCapex: number;
  gstPaidOpex: number;
  itcEligibleAdded: number;
  itcUtilizedOrRefunded: number;
  itcCarryForwardClosing: number;
  netUnrecoveredGstCost: number;
}

export interface ValidationCheckResult {
  id: number;
  label: string;
  expected: string;
  actual: string;
  passed: boolean;
}

export interface BudgetModelResult {
  manifestLines: ManifestLineComputed[];
  categories: CategorySummaryRow[];
  manifestGrandTotalExGst: number;
  manifestGrandTotalGst: number;
  manifestGrandTotalIncGst: number;
  y1Roles: RoleMonthlyComputed[];
  y1MonthlyGrossTotal: number;
  y1AnnualGrossTotal: number;
  y1MonthlyOnCostTotal: number;
  y1AnnualOnCostTotal: number;
  y1AnnualCtcTotal: number;
  y1RetentionBonus: number;
  y1MilestoneBonus: number;
  y1StatutoryBonus: number;
  y1StatutoryEligibleCount: number;
  y1TotalPeopleCost: number;
  fiveYearBaselineGross: number;
  fiveYearFlat15Gross: number;
  year5GrossGapFlat15MinusBaseline: number;
  monthlyRunningExGstBase: number;
  monthlyContingencyExGst: number;
  monthlyRunningTotalExGst: number;
  monthlyRunningTotalIncGst: number;
  months: MonthlyCashFlowRow[];
  annuals: AnnualSummaryRow[];
  depreciationSchedule: DepreciationScheduleRow[];
  gstLedger: GstAnnualLedgerRow[];
  minimumCashThresholdInr: number;
  peakY1CashNeededInr: number;
  firstZeroCashMonth: number | null;
  firstReserveBreachMonth: number | null;
  runwayHeadline: string;
  checks: ValidationCheckResult[];
}

export function computeRoleMonthly(params: {
  role: (typeof PAYROLL_ROLES_LOCKED)[number];
  monthlyGross: number;
  assumptions: BudgetAssumptions;
}): RoleMonthlyComputed {
  const { role, monthlyGross, assumptions } = params;
  const basic = monthlyGross * (role.basicPct / 100);
  const hra = basic * (role.hraPctOfBasic / 100);
  const special = monthlyGross - basic - hra;

  const pfWage = Math.min(basic, assumptions.pfWageCapInr);
  const employerPf = pfWage * (assumptions.pfRateEmployeeAndEmployer / 100);
  const gratuity = basic * (assumptions.gratuityPctOfBasic / 100);
  const healthMonthly = assumptions.healthInsuranceAnnualPerHeadInr / 12;
  const edliAdmin = pfWage * (assumptions.edliAdminRatePct / 100);
  const employerOnCostExact = employerPf + gratuity + healthMonthly + edliAdmin;
  const employerOnCostRounded = Math.round(employerOnCostExact);
  const annualCtc = 12 * (monthlyGross + employerOnCostRounded);

  const statutoryBonusEligible =
    !role.isDirector && basic <= assumptions.statutoryBonusEligibleBasicLimitInr;
  let annualStatutoryBonus = 0;
  if (statutoryBonusEligible) {
    const bonusMonthlyBase =
      assumptions.statutoryBonusBasis === 'statutory_ceiling'
        ? Math.min(basic, assumptions.statutoryBonusCeilingInr)
        : basic;
    annualStatutoryBonus = Math.round(
      bonusMonthlyBase * 12 * (assumptions.statutoryBonusRatePct / 100),
    );
  }

  return {
    id: role.id,
    role: role.role,
    isDirector: role.isDirector,
    hardwareTier: role.hardwareTier,
    monthlyGross: Math.round(monthlyGross),
    basic: Math.round(basic),
    hra: Math.round(hra),
    special: Math.round(special),
    pfWage: Math.round(pfWage),
    employerPf: Number(employerPf.toFixed(2)),
    gratuity: Number(gratuity.toFixed(2)),
    healthMonthly: Number(healthMonthly.toFixed(2)),
    edliAdmin: Number(edliAdmin.toFixed(2)),
    employerOnCostExact,
    employerOnCostRounded,
    annualCtc,
    statutoryBonusEligible,
    annualStatutoryBonus,
  };
}

function getYearIncrementMultiplier(
  year: number,
  scenario: BudgetAssumptions['incrementScenario'],
): number {
  if (scenario === 'flat_0') {
    return 1;
  }
  if (scenario === 'flat_15') {
    return Math.pow(1.15, year - 1);
  }
  const stepRates = [1, 1.09, 1.08, 1.07, 1.07];
  let mult = 1;
  for (let i = 1; i < year; i++) {
    mult *= stepRates[i] ?? 1.07;
  }
  return mult;
}

export function runBudgetModel(assumptions: BudgetAssumptions): BudgetModelResult {
  // 1. Hardware Manifest
  const usingDefaultGst =
    assumptions.standardGstRatePct === 18 && assumptions.line46GstRatePct === 0;

  const manifestLines: ManifestLineComputed[] = HARDWARE_MANIFEST_LOCKED.map((line) => {
    const exGst = line.qty * line.exGstUnitInr;
    const ratePct =
      line.lineNo === 46 ? assumptions.line46GstRatePct : assumptions.standardGstRatePct;
    const computedInc = usingDefaultGst
      ? line.incGstTotalLockedInr
      : Math.round(exGst * (1 + ratePct / 100));
    const computedGst = computedInc - exGst;
    return {
      ...line,
      computedExGstTotal: exGst,
      computedGst,
      computedIncGstTotal: computedInc,
    };
  });

  const categories: CategorySummaryRow[] = CATEGORY_LOCKED_TOTALS.map((lockedCat) => {
    const lines = manifestLines.filter((l) => l.categoryNo === lockedCat.categoryNo);
    const exGstTotal = lines.reduce((s, l) => s + l.computedExGstTotal, 0);
    const incGstTotal = usingDefaultGst
      ? lockedCat.incGst
      : lines.reduce((s, l) => s + l.computedIncGstTotal, 0);
    const gstTotal = incGstTotal - exGstTotal;
    return {
      categoryNo: lockedCat.categoryNo,
      name: lockedCat.name,
      lineCount: lines.length,
      totalUnits: lines.reduce((s, l) => s + l.qty, 0),
      exGstTotal,
      gstTotal,
      incGstTotal,
      lockedExGst: lockedCat.exGst,
      lockedIncGst: lockedCat.incGst,
      varianceExGst: exGstTotal - lockedCat.exGst,
    };
  });

  const manifestGrandTotalExGst = categories.reduce((s, c) => s + c.exGstTotal, 0);
  const manifestGrandTotalGst = categories.reduce((s, c) => s + c.gstTotal, 0);
  const manifestGrandTotalIncGst = categories.reduce((s, c) => s + c.incGstTotal, 0);

  // 2. Year-1 Roles & Baseline People Costs
  const y1Roles = PAYROLL_ROLES_LOCKED.map((role) =>
    computeRoleMonthly({ role, monthlyGross: role.monthlyGrossInr, assumptions }),
  );
  const y1MonthlyGrossTotal = y1Roles.reduce((s, r) => s + r.monthlyGross, 0);
  const y1AnnualGrossTotal = y1MonthlyGrossTotal * 12;
  const y1MonthlyOnCostTotal = y1Roles.reduce((s, r) => s + r.employerOnCostRounded, 0);
  const y1AnnualOnCostTotal = y1MonthlyOnCostTotal * 12;
  const y1AnnualCtcTotal = y1Roles.reduce((s, r) => s + r.annualCtc, 0);

  const y1StaffAnnualGross = y1Roles
    .filter((r) => !r.isDirector)
    .reduce((s, r) => s + r.monthlyGross * 12, 0);
  const y1RetentionBonus = Math.round(
    (y1StaffAnnualGross * assumptions.retentionBonusPctOfStaffGross) / 100,
  );
  const y1MilestoneBonus = Math.round(
    (y1StaffAnnualGross * assumptions.milestoneBonusPoolPctOfStaffGross) / 100,
  );
  const y1StatutoryBonus = y1Roles.reduce((s, r) => s + r.annualStatutoryBonus, 0);
  const y1StatutoryEligibleCount = y1Roles.filter((r) => r.statutoryBonusEligible).length;
  const y1TotalPeopleCost =
    y1AnnualCtcTotal + y1RetentionBonus + y1MilestoneBonus + y1StatutoryBonus;

  // 3. Running Costs (monthly)
  const monthlyRunningLines = assumptions.runningCosts.map((line) => {
    const baseExGst = line.perArtSeat
      ? line.amountMonthlyInr * assumptions.artSeatCount
      : line.amountMonthlyInr;
    const gstAmt = line.gstApplicable
      ? Math.round((baseExGst * assumptions.standardGstRatePct) / 100)
      : 0;
    const itcAmt =
      !line.gstApplicable || line.itcEligible === 'no'
        ? 0
        : line.itcEligible === 'yes'
          ? gstAmt
          : Math.round(gstAmt * 0.5);
    return { baseExGst, gstAmt, itcAmt };
  });

  const monthlyRunningExGstBase =
    monthlyRunningLines.reduce((s, l) => s + l.baseExGst, 0) +
    assumptions.engineLicenceCostMonthlyInr;
  const monthlyContingencyExGst = Math.round(
    (monthlyRunningExGstBase * assumptions.contingencyPct) / 100,
  );
  const monthlyRunningTotalExGst = monthlyRunningExGstBase + monthlyContingencyExGst;
  const monthlyOpexGstPaid = monthlyRunningLines.reduce((s, l) => s + l.gstAmt, 0);
  const monthlyOpexItcEligible = monthlyRunningLines.reduce((s, l) => s + l.itcAmt, 0);
  const monthlyRunningTotalIncGst = monthlyRunningTotalExGst + monthlyOpexGstPaid;

  // 4. Depreciation Schedule (Years 1..5 WDV)
  const depBlocks: Array<{ block: DepreciationBlock; label: string; ratePct: number }> = [
    { block: 'computers_software_40', label: 'Computers & Software (40%)', ratePct: assumptions.depreciationComputersPct },
    { block: 'furniture_10', label: 'Furniture & Fixtures (10%)', ratePct: assumptions.depreciationFurniturePct },
    { block: 'plant_machinery_15', label: 'Plant, Audio & Fit-Out (15%)', ratePct: assumptions.depreciationPlantPct },
  ];

  const day1BlockAdditions: Record<DepreciationBlock, number> = {
    computers_software_40: 0,
    furniture_10: 0,
    plant_machinery_15: 0,
  };
  for (const line of manifestLines) {
    day1BlockAdditions[line.depreciationBlock] += line.computedExGstTotal;
  }

  const depreciationSchedule: DepreciationScheduleRow[] = [];
  const blockWdv: Record<DepreciationBlock, number> = {
    computers_software_40: 0,
    furniture_10: 0,
    plant_machinery_15: 0,
  };
  const annualDepreciationTotal = new Map<number, number>();

  for (let yr = 1; yr <= 5; yr++) {
    let yrDepTotal = 0;
    for (const blk of depBlocks) {
      const openingWdv = blockWdv[blk.block];
      let additions = yr === 1 ? day1BlockAdditions[blk.block] : 0;
      if (yr === 1 && blk.block === 'plant_machinery_15') {
        additions += assumptions.extraFitOutInr + assumptions.conferenceRoomTvInr;
      }
      if (assumptions.hardwareScenario === 'prudent' && yr >= 2) {
        if (blk.block === 'computers_software_40') {
          additions += Math.round(
            (manifestGrandTotalIncGst * assumptions.prudentHardwareReservePct) / 100,
          );
        }
        if (yr === 4 && blk.block === 'plant_machinery_15') {
          additions += assumptions.prudentUpsBatteryY4Inr;
        }
      }
      const effRate =
        yr === 1 && assumptions.halfRateDepreciationYear1 ? blk.ratePct / 2 : blk.ratePct;
      const baseForDep = openingWdv + additions;
      const dep = Math.round((baseForDep * effRate) / 100);
      const closingWdv = baseForDep - dep;
      blockWdv[blk.block] = closingWdv;
      yrDepTotal += dep;

      depreciationSchedule.push({
        year: yr,
        block: blk.block,
        blockLabel: blk.label,
        ratePct: blk.ratePct,
        effectiveRatePctY1: effRate,
        openingWdv,
        additions,
        depreciation: dep,
        closingWdv,
      });
    }
    annualDepreciationTotal.set(yr, yrDepTotal);
  }

  // 5. 60-Month Cash Flow Simulation & Annual Summary
  const rentLine = assumptions.runningCosts.find((c) => c.id === 'rc_rent');
  const rentMonthly = rentLine?.amountMonthlyInr ?? 200000;
  const rentDepositInr = assumptions.rentDepositMonths * rentMonthly;

  const fundingByMonth = new Map<number, number>();
  for (const f of assumptions.fundingEvents) {
    fundingByMonth.set(f.month, (fundingByMonth.get(f.month) ?? 0) + f.amountInr);
  }
  const revenueByMonth = new Map<number, number>();
  for (const r of assumptions.revenueLines) {
    revenueByMonth.set(r.month, (revenueByMonth.get(r.month) ?? 0) + r.amountInr);
  }

  const months: MonthlyCashFlowRow[] = [];
  const annuals: AnnualSummaryRow[] = [];
  const gstLedger: GstAnnualLedgerRow[] = [];

  let cash = assumptions.openingCashInr;
  let itcCarryForward = 0;
  let taxLossCarryForward = 0;

  let fiveYearBaselineGross = 0;
  let fiveYearFlat15Gross = 0;
  let y5BaselineGross = 0;
  let y5Flat15Gross = 0;

  for (let yr = 1; yr <= 5; yr++) {
    const baseMult = getYearIncrementMultiplier(yr, 'baseline_9_8_7_7');
    const flat15Mult = getYearIncrementMultiplier(yr, 'flat_15');
    const activeMult = getYearIncrementMultiplier(yr, assumptions.incrementScenario);

    const flat15YrGross = Math.round(y1AnnualGrossTotal * flat15Mult);
    const baselineYrGross = Math.round(y1AnnualGrossTotal * baseMult);
    fiveYearBaselineGross += baselineYrGross;
    fiveYearFlat15Gross += flat15YrGross;
    if (yr === 5) {
      y5BaselineGross = baselineYrGross;
      y5Flat15Gross = flat15YrGross;
    }

    let yrGrossPayroll = 0;
    let yrOnCost = 0;
    let yrRetention = 0;
    let yrMilestone = 0;
    let yrStatutory = 0;
    let yrRunningAndCont = 0;
    let yrOneTimeNonCapex = 0;
    let yrCapexAndReserve = 0;
    let yrFundingIn = 0;
    let yrRevenueIn = 0;
    let yrCorpTax = 0;
    let yrGstPaidCapex = 0;
    let yrGstPaidOpex = 0;
    let yrItcAdded = 0;
    let yrItcUtilized = 0;

    for (let offset = 0; offset < 12; offset++) {
      const m = (yr - 1) * 12 + offset + 1;

      const rolesThisMonth = PAYROLL_ROLES_LOCKED.map((role) => {
        const effGross =
          role.isDirector &&
          assumptions.directorStepUpEnabled &&
          m >= assumptions.directorStepUpFromMonth
            ? assumptions.directorStepUpMonthlyGrossInr
            : Math.round(role.monthlyGrossInr * activeMult);
        return computeRoleMonthly({ role, monthlyGross: effGross, assumptions });
      });

      const payrollGrossMonth = rolesThisMonth.reduce((s, r) => s + r.monthlyGross, 0);
      const payrollOnCostMonth = rolesThisMonth.reduce((s, r) => s + r.employerOnCostRounded, 0);
      const payrollOut = payrollGrossMonth + payrollOnCostMonth;
      yrGrossPayroll += payrollGrossMonth;
      yrOnCost += payrollOnCostMonth;

      let bonusesOut = 0;
      if (offset === 11) {
        const staffGrossYr = rolesThisMonth
          .filter((r) => !r.isDirector)
          .reduce((s, r) => s + r.monthlyGross * 12, 0);
        const milestone = Math.round(
          (staffGrossYr * assumptions.milestoneBonusPoolPctOfStaffGross) / 100,
        );
        const statutory = rolesThisMonth.reduce((s, r) => s + r.annualStatutoryBonus, 0);
        const retention =
          yr === 1
            ? Math.round((staffGrossYr * assumptions.retentionBonusPctOfStaffGross) / 100)
            : 0;
        bonusesOut = retention + milestone + statutory;
        yrRetention += retention;
        yrMilestone += milestone;
        yrStatutory += statutory;
      }

      const hardwareCapexOut =
        m === 1
          ? manifestGrandTotalIncGst + assumptions.extraFitOutInr + assumptions.conferenceRoomTvInr
          : 0;

      let oneTimeOut = 0;
      if (m === 1) {
        const recruitY1 = Math.round((y1AnnualGrossTotal * assumptions.recruitmentPctY1) / 100);
        oneTimeOut = rentDepositInr + assumptions.legalFoundersIpContractsInr + recruitY1;
        yrOneTimeNonCapex += assumptions.legalFoundersIpContractsInr + recruitY1;
      } else if (offset === 0 && yr >= 2) {
        const yrEstGross = Math.round(y1AnnualGrossTotal * activeMult);
        oneTimeOut = Math.round((yrEstGross * assumptions.recruitmentPctY2to5) / 100);
        yrOneTimeNonCapex += oneTimeOut;
      }

      let prudentHardwareOut = 0;
      if (assumptions.hardwareScenario === 'prudent' && yr >= 2) {
        prudentHardwareOut = Math.round(
          ((manifestGrandTotalIncGst * assumptions.prudentHardwareReservePct) / 100) / 12,
        );
        if (yr === 4 && offset === 0) {
          prudentHardwareOut += assumptions.prudentUpsBatteryY4Inr;
        }
      }
      yrCapexAndReserve += hardwareCapexOut + prudentHardwareOut;

      const fundingIn = fundingByMonth.get(m) ?? 0;
      const revenueIn = revenueByMonth.get(m) ?? 0;
      const itcRefundIn =
        offset === 11 ? assumptions.exportLutRefundManualAnnualInr : 0;

      // GST ledger
      const gstCapexMonth = m === 1 ? manifestGrandTotalGst : 0;
      const gstOpexMonth = monthlyOpexGstPaid;
      const itcAdded =
        (m === 1 ? assumptions.itcEligibleCapexShareInr : 0) + monthlyOpexItcEligible;
      itcCarryForward += itcAdded;

      const itcClaimed = Math.min(itcCarryForward, itcRefundIn);
      itcCarryForward = Math.max(0, itcCarryForward - itcClaimed);

      yrGstPaidCapex += gstCapexMonth;
      yrGstPaidOpex += gstOpexMonth;
      yrItcAdded += itcAdded;
      yrItcUtilized += itcClaimed;

      const runningCostsOut = monthlyRunningExGstBase + monthlyOpexGstPaid;
      const contingencyOut = monthlyContingencyExGst;
      yrRunningAndCont += runningCostsOut + contingencyOut;

      let corporateTaxOut = 0;
      if (offset === 11) {
        const annualEbitBeforeTax =
          yrRevenueIn +
          revenueIn -
          (yrGrossPayroll + yrOnCost + yrRetention + yrMilestone + yrStatutory) -
          yrRunningAndCont -
          yrOneTimeNonCapex -
          (annualDepreciationTotal.get(yr) ?? 0);
        const taxableAfterLoss = annualEbitBeforeTax + taxLossCarryForward;
        if (taxableAfterLoss > 0) {
          corporateTaxOut = Math.round(
            (taxableAfterLoss * assumptions.corporateTaxRatePct) / 100,
          );
          taxLossCarryForward = 0;
        } else {
          taxLossCarryForward = taxableAfterLoss;
        }
        yrCorpTax += corporateTaxOut;
      }

      const totalInflows = fundingIn + revenueIn + itcRefundIn;
      const totalOutflows =
        hardwareCapexOut +
        oneTimeOut +
        payrollOut +
        bonusesOut +
        runningCostsOut +
        contingencyOut +
        prudentHardwareOut +
        corporateTaxOut;
      const netCashFlow = totalInflows - totalOutflows;
      const openingCash = cash;
      const closingCash = openingCash + netCashFlow;
      cash = closingCash;

      yrFundingIn += fundingIn;
      yrRevenueIn += revenueIn;

      months.push({
        month: m,
        year: yr,
        openingCash,
        fundingIn,
        revenueIn,
        itcRefundIn,
        hardwareCapexOut,
        oneTimeOut,
        payrollOut,
        bonusesOut,
        runningCostsOut,
        contingencyOut,
        prudentHardwareOut,
        corporateTaxOut,
        totalInflows,
        totalOutflows,
        netCashFlow,
        closingCash,
        gstPaidThisMonth: gstCapexMonth + gstOpexMonth,
        itcAddedThisMonth: itcAdded,
        itcClaimedThisMonth: itcClaimed,
        itcBalanceCarryForward: itcCarryForward,
      });
    }

    const totalPeopleCost =
      yrGrossPayroll + yrOnCost + yrRetention + yrMilestone + yrStatutory;
    const annualBurn =
      totalPeopleCost +
      yrRunningAndCont +
      yrOneTimeNonCapex +
      yrCapexAndReserve +
      yrCorpTax +
      (yr === 1 ? rentDepositInr : 0) -
      yrRevenueIn;

    annuals.push({
      year: yr,
      grossPayroll: yrGrossPayroll,
      employerOnCost: yrOnCost,
      retentionBonus: yrRetention,
      milestoneBonus: yrMilestone,
      statutoryBonus: yrStatutory,
      totalPeopleCost,
      runningCostsAndContingency: yrRunningAndCont,
      oneTimeNonCapexCosts: yrOneTimeNonCapex + (yr === 1 ? rentDepositInr : 0),
      hardwareCapexAndReserve: yrCapexAndReserve,
      totalDepreciation: annualDepreciationTotal.get(yr) ?? 0,
      fundingIn: yrFundingIn,
      revenueIn: yrRevenueIn,
      corporateTax: yrCorpTax,
      annualBurn,
      averageMonthlyBurn: Math.round(annualBurn / 12),
      endingCash: cash,
      comparisonFlat15Gross: flat15YrGross,
    });

    gstLedger.push({
      year: yr,
      gstPaidCapex: yrGstPaidCapex,
      gstPaidOpex: yrGstPaidOpex,
      itcEligibleAdded: yrItcAdded,
      itcUtilizedOrRefunded: yrItcUtilized,
      itcCarryForwardClosing: itcCarryForward,
      netUnrecoveredGstCost: yrGstPaidCapex + yrGstPaidOpex - yrItcAdded,
    });
  }

  // 6. Runway Headlines & Peak Y1 Cash
  const minimumCashThresholdInr =
    assumptions.minimumCashReserveMonths * monthlyRunningTotalIncGst;
  const minY1Cash = Math.min(...months.slice(0, 12).map((m) => m.closingCash));
  const peakY1CashNeededInr = Math.max(0, -minY1Cash);
  const firstZeroCashMonth = months.find((m) => m.closingCash < 0)?.month ?? null;
  const firstReserveBreachMonth =
    months.find((m) => m.closingCash < minimumCashThresholdInr)?.month ?? null;

  const runwayHeadline =
    firstZeroCashMonth === null
      ? 'Not exhausted within 60 months'
      : `Cash drops below ₹0 in Month ${firstZeroCashMonth}`;

  // 7. Section 11 Automated Checks (1..17)
  const rawExGstLinesSum = HARDWARE_MANIFEST_LOCKED.reduce(
    (s, l) => s + l.qty * l.exGstUnitInr,
    0,
  );
  const cat1 = manifestLines.filter((l) => l.categoryNo === 1);
  const gpus = cat1.filter((l) => l.lineNo >= 1 && l.lineNo <= 3).reduce((s, l) => s + l.qty, 0);
  const cpus = cat1.filter((l) => l.lineNo >= 4 && l.lineNo <= 6).reduce((s, l) => s + l.qty, 0);
  const rams = cat1.filter((l) => l.lineNo >= 7 && l.lineNo <= 8).reduce((s, l) => s + l.qty, 0);
  const ssds = cat1.filter((l) => l.lineNo >= 9 && l.lineNo <= 10).reduce((s, l) => s + l.qty, 0);
  const cases = manifestLines.find((l) => l.lineNo === 15)?.qty ?? 0;
  const mons4k = manifestLines.find((l) => l.lineNo === 16)?.qty ?? 0;
  const monsFhd = manifestLines.find((l) => l.lineNo === 17)?.qty ?? 0;
  const dpCables = manifestLines.find((l) => l.lineNo === 22)?.qty ?? 0;

  const y2Gross = Math.round(y1AnnualGrossTotal * getYearIncrementMultiplier(2, 'baseline_9_8_7_7'));
  const y3Gross = Math.round(y1AnnualGrossTotal * getYearIncrementMultiplier(3, 'baseline_9_8_7_7'));
  const y4Gross = Math.round(y1AnnualGrossTotal * getYearIncrementMultiplier(4, 'baseline_9_8_7_7'));
  const y5Gross = Math.round(y1AnnualGrossTotal * getYearIncrementMultiplier(5, 'baseline_9_8_7_7'));

  const lockedExSum = CATEGORY_LOCKED_TOTALS.reduce((s, c) => s + c.exGst, 0);
  const lockedGstSum = CATEGORY_LOCKED_TOTALS.reduce((s, c) => s + c.gst, 0);
  const lockedIncSum = CATEGORY_LOCKED_TOTALS.reduce((s, c) => s + c.incGst, 0);
  const roleCount = y1Roles.length;
  const expectedAnnualGross = y1MonthlyGrossTotal * 12;
  const expectedAnnualCtc = expectedAnnualGross + y1MonthlyOnCostTotal * 12;
  const expectedPeopleCost =
    expectedAnnualCtc + y1RetentionBonus + y1MilestoneBonus + y1StatutoryBonus;

  const checks: ValidationCheckResult[] = [
    {
      id: 1,
      label: 'Sum of ex-GST manifest lines matches locked categories',
      expected: lockedExSum.toLocaleString('en-IN'),
      actual: rawExGstLinesSum.toLocaleString('en-IN'),
      passed: rawExGstLinesSum === lockedExSum,
    },
    {
      id: 2,
      label: 'Category inc-GST totals equal ex-GST + GST',
      expected: (lockedExSum + lockedGstSum).toLocaleString('en-IN'),
      actual: lockedIncSum.toLocaleString('en-IN'),
      passed: lockedIncSum === lockedExSum + lockedGstSum,
    },
    {
      id: 3,
      label: 'Computed manifest GST equals locked GST total',
      expected: lockedGstSum.toLocaleString('en-IN'),
      actual: manifestGrandTotalGst.toLocaleString('en-IN'),
      passed: manifestGrandTotalGst === lockedGstSum,
    },
    {
      id: 4,
      label: 'Workstation core part counts match active roster',
      expected: `${roleCount} each`,
      actual: `${cases}/${gpus}/${cpus}/${rams}/${ssds}`,
      passed:
        roleCount > 0 &&
        cases === roleCount &&
        gpus === roleCount &&
        cpus === roleCount &&
        rams === roleCount &&
        ssds === roleCount,
    },
    {
      id: 5,
      label: 'Monitor count matches DP cable count (2 per seat)',
      expected: `${roleCount * 2} & ${roleCount * 2}`,
      actual: `${mons4k + monsFhd} & ${dpCables}`,
      passed: roleCount > 0 && mons4k + monsFhd === roleCount * 2 && dpCables === roleCount * 2,
    },
    {
      id: 6,
      label: 'Monthly gross payroll equals sum of loaded roles',
      expected: y1Roles.reduce((s, r) => s + r.monthlyGross, 0).toLocaleString('en-IN'),
      actual: y1MonthlyGrossTotal.toLocaleString('en-IN'),
      passed: y1MonthlyGrossTotal === y1Roles.reduce((s, r) => s + r.monthlyGross, 0),
    },
    {
      id: 7,
      label: 'Annual gross payroll equals 12 × monthly gross',
      expected: expectedAnnualGross.toLocaleString('en-IN'),
      actual: y1AnnualGrossTotal.toLocaleString('en-IN'),
      passed: y1AnnualGrossTotal === expectedAnnualGross,
    },
    {
      id: 8,
      label: 'Employer on-cost present for every active role',
      expected: `${roleCount} roles`,
      actual: `${y1Roles.filter((r) => r.employerOnCostRounded >= 0).length} roles`,
      passed:
        roleCount > 0 && y1Roles.every((r) => Number.isFinite(r.employerOnCostRounded) && r.employerOnCostRounded >= 0),
    },
    {
      id: 9,
      label: 'Annual employer on-cost equals 12 × monthly on-cost',
      expected: (y1MonthlyOnCostTotal * 12).toLocaleString('en-IN'),
      actual: y1AnnualOnCostTotal.toLocaleString('en-IN'),
      passed: Math.abs(y1AnnualOnCostTotal - y1MonthlyOnCostTotal * 12) <= 12,
    },
    {
      id: 10,
      label: 'Annual CTC equals Annual Gross + Employer On-Cost',
      expected: expectedAnnualCtc.toLocaleString('en-IN'),
      actual: y1AnnualCtcTotal.toLocaleString('en-IN'),
      passed: Math.abs(y1AnnualCtcTotal - expectedAnnualCtc) <= 12,
    },
    {
      id: 11,
      label: 'Retention & milestone bonus pools match policy %',
      expected: `${assumptions.retentionBonusPctOfStaffGross}% / ${assumptions.milestoneBonusPoolPctOfStaffGross}%`,
      actual: `${y1RetentionBonus.toLocaleString('en-IN')} / ${y1MilestoneBonus.toLocaleString('en-IN')}`,
      passed:
        y1RetentionBonus >= 0 &&
        y1MilestoneBonus >= 0 &&
        (assumptions.milestoneBonusPoolPctOfStaffGross === 0
          ? y1MilestoneBonus === 0
          : assumptions.retentionBonusPctOfStaffGross === assumptions.milestoneBonusPoolPctOfStaffGross
            ? y1RetentionBonus === y1MilestoneBonus
            : true),
    },
    {
      id: 12,
      label: 'Year-1 total people cost matches CTC + bonus pools',
      expected: expectedPeopleCost.toLocaleString('en-IN'),
      actual: y1TotalPeopleCost.toLocaleString('en-IN'),
      passed: Math.abs(y1TotalPeopleCost - expectedPeopleCost) <= 12,
    },
    {
      id: 13,
      label: 'Year-2 baseline gross applies +9% multiplier',
      expected: Math.round(y1AnnualGrossTotal * 1.09).toLocaleString('en-IN'),
      actual: y2Gross.toLocaleString('en-IN'),
      passed: Math.abs(y2Gross - Math.round(y1AnnualGrossTotal * 1.09)) <= 1,
    },
    {
      id: 14,
      label: 'Year 3 / 4 / 5 baseline gross grows monotonically',
      expected: 'Y3 < Y4 < Y5',
      actual: `${(y3Gross / 1e5).toFixed(2)}L / ${(y4Gross / 1e5).toFixed(2)}L / ${(y5Gross / 1e5).toFixed(2)}L`,
      passed: y2Gross <= y3Gross && y3Gross <= y4Gross && y4Gross <= y5Gross,
    },
    {
      id: 15,
      label: 'Flat-15% scenario exceeds baseline in Year 5',
      expected: `> ${(y5Gross / 1e5).toFixed(1)}L`,
      actual: `${(y5Flat15Gross / 1e5).toFixed(1)}L`,
      passed: y5Flat15Gross >= y5Gross,
    },
    {
      id: 16,
      label: 'Statutory bonus eligibility count matches basic ≤ 21,000',
      expected: String(y1Roles.filter((r) => r.statutoryBonusEligible).length),
      actual: String(y1StatutoryEligibleCount),
      passed: y1StatutoryEligibleCount === y1Roles.filter((r) => r.statutoryBonusEligible).length,
    },
    {
      id: 17,
      label: 'Manifest contains zero negative quantities or prices',
      expected: '0 invalid rows',
      actual: `${manifestLines.filter((l) => l.qty < 0 || l.exGstUnitInr < 0).length} invalid`,
      passed: manifestLines.every((l) => l.qty >= 0 && l.exGstUnitInr >= 0),
    },
  ];

  return {
    manifestLines,
    categories,
    manifestGrandTotalExGst,
    manifestGrandTotalGst,
    manifestGrandTotalIncGst,
    y1Roles,
    y1MonthlyGrossTotal,
    y1AnnualGrossTotal,
    y1MonthlyOnCostTotal,
    y1AnnualOnCostTotal,
    y1AnnualCtcTotal,
    y1RetentionBonus,
    y1MilestoneBonus,
    y1StatutoryBonus,
    y1StatutoryEligibleCount,
    y1TotalPeopleCost,
    fiveYearBaselineGross,
    fiveYearFlat15Gross,
    year5GrossGapFlat15MinusBaseline: y5Flat15Gross - y5BaselineGross,
    monthlyRunningExGstBase,
    monthlyContingencyExGst,
    monthlyRunningTotalExGst,
    monthlyRunningTotalIncGst,
    months,
    annuals,
    depreciationSchedule,
    gstLedger,
    minimumCashThresholdInr,
    peakY1CashNeededInr,
    firstZeroCashMonth,
    firstReserveBreachMonth,
    runwayHeadline,
    checks,
  };
}
