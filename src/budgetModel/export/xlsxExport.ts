import * as XLSX from 'xlsx';
import { KNOWN_SPEC_ISSUES, OPEN_QUESTIONS_FOR_HUMAN } from '../data/assumptions';
import { LOCKED_INCREMENT_POLICY_NOTES } from '../data/payroll';
import type { BudgetAssumptions } from '../data/types';
import type { BudgetModelResult } from '../engine/calculator';

export function buildBudgetWorkbook(
  assumptions: BudgetAssumptions,
  model: BudgetModelResult,
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();

  // 1. Assumptions
  const assumptionRows: Array<Record<string, unknown>> = [
    { Group: 'Funding & Cash', Parameter: 'Opening Cash (INR)', Value: assumptions.openingCashInr, Status: 'TBD', Note: 'Human to confirm opening bank balance' },
    { Group: 'Funding & Cash', Parameter: 'Minimum Cash Reserve (Months)', Value: assumptions.minimumCashReserveMonths, Status: 'RULE_OF_THUMB', Note: '3-6 months of monthly opex' },
    { Group: 'Funding & Cash', Parameter: 'Funding Tranches Count', Value: assumptions.fundingEvents.length, Status: 'TBD', Note: 'Add funding dates & amounts under Funding Events' },
    { Group: 'One-Time Outside Manifest', Parameter: 'Rent Deposit (Months)', Value: assumptions.rentDepositMonths, Status: 'PLACEHOLDER', Note: 'Recoverable security deposit' },
    { Group: 'One-Time Outside Manifest', Parameter: 'Legal (Founders, IP, Contracts)', Value: assumptions.legalFoundersIpContractsInr, Status: 'PLACEHOLDER', Note: 'One-time setup legal' },
    { Group: 'One-Time Outside Manifest', Parameter: 'Recruitment Y1 (% of Y1 Gross)', Value: assumptions.recruitmentPctY1, Status: 'RULE_OF_THUMB', Note: '10% Y1 / 3% Y2-Y5' },
    { Group: 'Scenarios', Parameter: 'Increment Scenario', Value: assumptions.incrementScenario, Status: 'LOCKED', Note: 'baseline_9_8_7_7 or flat_15' },
    { Group: 'Scenarios', Parameter: 'Hardware Scenario', Value: assumptions.hardwareScenario, Status: 'LOCKED', Note: 'manifest_baseline or prudent (4%/yr + Y4 UPS)' },
    { Group: 'Scenarios', Parameter: 'Director Step-Up Enabled', Value: assumptions.directorStepUpEnabled ? 'YES' : 'NO', Status: 'TBD', Note: `From M${assumptions.directorStepUpFromMonth} at INR ${assumptions.directorStepUpMonthlyGrossInr}` },
    { Group: 'Statutory & CA', Parameter: 'PF Wage Cap (INR)', Value: assumptions.pfWageCapInr, Status: 'LOCKED', Note: 'CA to confirm ₹25,000 vs ₹15,000 statutory cap' },
    { Group: 'Statutory & CA', Parameter: 'Statutory Bonus Basis', Value: assumptions.statutoryBonusBasis, Status: 'LOCKED', Note: 'actual_basic vs statutory_ceiling (₹7,000)' },
    { Group: 'Statutory & CA', Parameter: 'Standard GST Rate (%)', Value: assumptions.standardGstRatePct, Status: 'LOCKED', Note: 'Editable parameter for CA' },
    { Group: 'Statutory & CA', Parameter: 'Line 46 Incorporation GST (%)', Value: assumptions.line46GstRatePct, Status: 'LOCKED', Note: 'Source 0%; CA to confirm professional fee split' },
    { Group: 'Statutory & CA', Parameter: 'Eligible Manifest ITC Share (INR)', Value: assumptions.itcEligibleCapexShareInr, Status: 'PLACEHOLDER', Note: 'Source ~₹9.6L+; CA check works contract line 50' },
    { Group: 'Statutory & CA', Parameter: 'Corporate Tax Rate (%)', Value: assumptions.corporateTaxRatePct, Status: 'LOCKED', Note: '22% + surcharge + cess when profitable' },
    ...assumptions.runningCosts.map((rc) => ({
      Group: 'Monthly Running Costs',
      Parameter: rc.label,
      Value: rc.perArtSeat ? rc.amountMonthlyInr * assumptions.artSeatCount : rc.amountMonthlyInr,
      Status: rc.source,
      Note: rc.note,
    })),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(assumptionRows), 'Assumptions');

  // 2. Hardware (52 Lines + Issue Flags)
  const hwRows = model.manifestLines.map((l) => ({
    LineNo: l.lineNo,
    CategoryNo: l.categoryNo,
    Category: l.categoryName,
    Item: l.item,
    Qty: l.qty,
    ExGstUnit: l.exGstUnitInr,
    ExGstTotal: l.computedExGstTotal,
    GstAmount: l.computedGst,
    IncGstTotal: l.computedIncGstTotal,
    DepBlock: l.depreciationBlock,
    Source: l.source,
    IssueFlag: l.issueFlag ?? '',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(hwRows), 'Hardware');

  // 3. Payroll (13 Roles + Y1 Totals + Policy Notes)
  const payrollRows = model.y1Roles.map((r) => ({
    Role: r.role,
    IsDirector: r.isDirector ? 'YES' : 'NO',
    HardwareTier: r.hardwareTier,
    MonthlyGross: r.monthlyGross,
    Basic50Pct: r.basic,
    Hra40PctBasic: r.hra,
    SpecialAllowance: r.special,
    PfWageCapped: r.pfWage,
    EmployerOnCostMonthly: r.employerOnCostRounded,
    AnnualCTC: r.annualCtc,
    StatutoryBonusEligible: r.statutoryBonusEligible ? 'YES' : 'NO',
    AnnualStatutoryBonus: r.annualStatutoryBonus,
    Source: 'LOCKED',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(payrollRows), 'Payroll');

  // 4. Monthly (60 Columns matrix: metric rows x Month 1..Month 60 columns)
  const monthlyMetrics: Array<{ key: keyof (typeof model.months)[number]; label: string }> = [
    { key: 'openingCash', label: 'Opening Cash' },
    { key: 'fundingIn', label: 'Funding Inflow' },
    { key: 'revenueIn', label: 'Revenue Inflow' },
    { key: 'itcRefundIn', label: 'ITC LUT Refund Inflow' },
    { key: 'hardwareCapexOut', label: 'Hardware Capex Out (Inc-GST)' },
    { key: 'oneTimeOut', label: 'One-Time Setup / Recruit Out' },
    { key: 'payrollOut', label: 'Monthly Payroll + Employer On-Cost' },
    { key: 'bonusesOut', label: 'Annual / Retention / Milestone Bonuses' },
    { key: 'runningCostsOut', label: 'Monthly Running Costs (Inc-GST)' },
    { key: 'contingencyOut', label: 'Contingency Reserve' },
    { key: 'prudentHardwareOut', label: 'Prudent Hardware Reserve' },
    { key: 'corporateTaxOut', label: 'Corporate Tax Outflow' },
    { key: 'closingCash', label: 'Closing Cash' },
    { key: 'itcBalanceCarryForward', label: 'GST ITC Carry-Forward Balance' },
  ];
  const monthlyHeader = ['Line Item (INR)', ...model.months.map((m) => `M${m.month}`)];
  const monthlyAoa = [
    monthlyHeader,
    ...monthlyMetrics.map((metric) => [
      metric.label,
      ...model.months.map((m) => m[metric.key]),
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(monthlyAoa), 'Monthly');

  // 5. Annual (Year 1..5)
  const annualRows = model.annuals.map((a) => ({
    Year: `Year ${a.year}`,
    GrossPayroll: a.grossPayroll,
    EmployerOnCost: a.employerOnCost,
    RetentionBonus: a.retentionBonus,
    MilestoneBonus: a.milestoneBonus,
    StatutoryBonus: a.statutoryBonus,
    TotalPeopleCost: a.totalPeopleCost,
    RunningCostsAndContingency: a.runningCostsAndContingency,
    OneTimeAndDeposit: a.oneTimeNonCapexCosts,
    HardwareCapexAndReserve: a.hardwareCapexAndReserve,
    DepreciationWDV: a.totalDepreciation,
    FundingIn: a.fundingIn,
    RevenueIn: a.revenueIn,
    CorporateTax: a.corporateTax,
    AnnualBurn: a.annualBurn,
    AvgMonthlyBurn: a.averageMonthlyBurn,
    EndingCash: a.endingCash,
    Flat15ComparisonGross: a.comparisonFlat15Gross,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(annualRows), 'Annual');

  // 6. GST-ITC
  const gstRows = model.gstLedger.map((g) => ({
    Year: `Year ${g.year}`,
    GstPaidCapex: g.gstPaidCapex,
    GstPaidOpex: g.gstPaidOpex,
    ItcEligibleAdded: g.itcEligibleAdded,
    ItcUtilizedOrRefunded: g.itcUtilizedOrRefunded,
    ItcCarryForwardClosing: g.itcCarryForwardClosing,
    NetUnrecoveredGstCost: g.netUnrecoveredGstCost,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(gstRows), 'GST-ITC');

  // 7. Depreciation
  const depRows = model.depreciationSchedule.map((d) => ({
    Year: `Year ${d.year}`,
    Block: d.blockLabel,
    RatePct: d.ratePct,
    EffectiveRateY1Pct: d.effectiveRatePctY1,
    OpeningWDV: d.openingWdv,
    Additions: d.additions,
    Depreciation: d.depreciation,
    ClosingWDV: d.closingWdv,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(depRows), 'Depreciation');

  // 8. Checks (plus Known Issues & Policy Notes rows appended on Checks sheet or Issue sheet)
  const checkRows = model.checks.map((c) => ({
    CheckNo: c.id,
    Check: c.label,
    Expected: c.expected,
    Actual: c.actual,
    Status: c.passed ? 'PASS' : 'FAIL',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(checkRows), 'Checks');

  // Extra Reference Sheet: Known Spec Issues & Increment Policy Notes
  const notesRows = [
    ...KNOWN_SPEC_ISSUES.map((i) => ({
      Type: 'Known Data Issue (Sec 12)',
      Ref: i.lineRef,
      Description: i.issue,
      Handling: i.suggestedHandling,
    })),
    ...OPEN_QUESTIONS_FOR_HUMAN.map((q) => ({
      Type: 'Open Question (Sec 13)',
      Ref: q.topic,
      Description: q.question,
      Handling: 'Human input required in Assumptions',
    })),
    ...LOCKED_INCREMENT_POLICY_NOTES.map((n, idx) => ({
      Type: 'Increment Policy (Sec 6)',
      Ref: `Policy #${idx + 1}`,
      Description: n,
      Handling: 'LOCKED',
    })),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(notesRows), 'Issues & Policy');

  return wb;
}

export function downloadBudgetWorkbookXlsx(
  assumptions: BudgetAssumptions,
  model: BudgetModelResult,
  filename = 'chennai-studio-5yr-budget-model.xlsx',
): void {
  const wb = buildBudgetWorkbook(assumptions, model);
  XLSX.writeFile(wb, filename);
}
