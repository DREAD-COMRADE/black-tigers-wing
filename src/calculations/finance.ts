import type {
  Advance,
  Bonus,
  Expense,
  HardwareCartItem,
  Income,
  Paise,
  PayrollRun,
  Payslip,
  Person,
  RunningCost,
  StudioSettings,
  TaxRateConfig,
} from '../types/models';
import { addMonths, daysBetweenIso } from '../utils/dates';
import {
  calculate5YearCompensationPlan,
  calculatePayslipEmployerCost,
  DEFAULT_TAX_RATES,
} from './payroll';

export function calculateCashInHand(params: {
  incomes: Income[];
  expenses: Expense[];
  payslips: Payslip[];
  advances?: Advance[];
}): Paise {
  const totalReceived = params.incomes
    .filter((i) => !i.archived)
    .reduce((sum, i) => sum + i.amount, 0);

  const paidExpenses = params.expenses
    .filter((e) => !e.archived && e.paidDate !== null)
    .reduce((sum, e) => sum + e.amount + e.GST, 0);

  const paidPayslips = params.payslips
    .filter((p) => !p.archived && p.paidDate !== null)
    .reduce((sum, p) => sum + p.net, 0);

  const paidAdvances = (params.advances ?? [])
    .filter((a) => !a.archived)
    .reduce((sum, a) => sum + a.amount, 0);

  return totalReceived - paidExpenses - paidPayslips - paidAdvances;
}

export function calculateMonthlyRunningCostTotal(runningCosts: RunningCost[]): Paise {
  return runningCosts
    .filter((rc) => !rc.archived)
    .reduce((sum, rc) => {
      if (rc.frequency === 'monthly') return sum + rc.amount;
      if (rc.frequency === 'quarterly') return sum + Math.round(rc.amount / 3);
      return sum + Math.round(rc.amount / 12);
    }, 0);
}

export function calculateCommittedIn30Days(params: {
  payslips: Payslip[];
  payrollRuns: PayrollRun[];
  expenses: Expense[];
  runningCosts: RunningCost[];
  asOfDate: string;
}): Paise {
  const lockedRunIds = new Set(
    params.payrollRuns
      .filter((r) => !r.archived && (r.status === 'approved' || r.status === 'paid'))
      .map((r) => r.id),
  );

  // Unpaid net pay on approved/paid runs (or due within 30 days)
  const unpaidNetPay = params.payslips
    .filter(
      (p) =>
        !p.archived &&
        p.paidDate === null &&
        (lockedRunIds.has(p.run) || daysBetweenIso(params.asOfDate, p.dueDate) <= 30),
    )
    .reduce((sum, p) => sum + p.net, 0);

  // Statutory PF, TDS, PT generated on approved/paid runs not yet remitted via paid Expenses
  const statutoryObligations = params.payslips
    .filter((p) => !p.archived && lockedRunIds.has(p.run))
    .reduce(
      (sum, p) => sum + p.employeePF + p.employerPF + p.TDS + p.professionalTax,
      0,
    );

  const statutoryRemitted = params.expenses
    .filter(
      (e) =>
        !e.archived &&
        e.paidDate !== null &&
        ['PF', 'TDS', 'PT', 'Statutory'].includes(e.category),
    )
    .reduce((sum, e) => sum + e.amount + e.GST, 0);

  const unremittedStatutory = Math.max(0, statutoryObligations - statutoryRemitted);

  const unpaidBillsDue = params.expenses
    .filter(
      (e) =>
        !e.archived &&
        e.paidDate === null &&
        daysBetweenIso(params.asOfDate, e.date) <= 30,
    )
    .reduce((sum, e) => sum + e.amount + e.GST, 0);

  return unpaidNetPay + unremittedStatutory + unpaidBillsDue;
}

export function calculateAverageMonthlySpend(params: {
  expenses: Expense[];
  payslips: Payslip[];
  runningCosts: RunningCost[];
  people: Person[];
  asOfDate: string;
  rates?: TaxRateConfig;
}): { monthlySpend: Paise; basis: 'actual_3m' | 'planned' } {
  const rates = params.rates ?? DEFAULT_TAX_RATES;
  const currentMonth = params.asOfDate.slice(0, 7);
  const threeMonthsAgo = addMonths(currentMonth, -3);
  const activeMonths = new Set<string>();

  const paidWindowExpenses = params.expenses.filter(
    (e) =>
      !e.archived &&
      e.paidDate !== null &&
      e.paidDate.slice(0, 7) >= threeMonthsAgo &&
      e.paidDate.slice(0, 7) < currentMonth,
  );
  for (const e of paidWindowExpenses) {
    if (e.paidDate) activeMonths.add(e.paidDate.slice(0, 7));
  }
  const actualExpenses = paidWindowExpenses.reduce((sum, e) => sum + e.amount + e.GST, 0);

  const paidWindowPayslips = params.payslips.filter(
    (p) =>
      !p.archived &&
      p.paidDate !== null &&
      p.paidDate.slice(0, 7) >= threeMonthsAgo &&
      p.paidDate.slice(0, 7) < currentMonth,
  );
  for (const p of paidWindowPayslips) {
    if (p.paidDate) activeMonths.add(p.paidDate.slice(0, 7));
  }
  const actualPayroll = paidWindowPayslips.reduce(
    (sum, p) => sum + calculatePayslipEmployerCost(p),
    0,
  );

  const actualTotal = actualExpenses + actualPayroll;
  if (actualTotal > 0) {
    const divisor = Math.max(1, Math.min(3, activeMonths.size));
    return { monthlySpend: Math.round(actualTotal / divisor), basis: 'actual_3m' };
  }

  // Fallback to planned monthly spend (team monthly gross + employer PF estimate + monthly running costs)
  const plannedPayroll = params.people
    .filter((p) => !p.archived && p.status !== 'exited')
    .reduce((sum, p) => {
      const basic = Math.round((p.monthlyGross * p.basicPercent) / 100);
      const employerPf = Math.round(Math.min(basic, rates.pfWageCap) * rates.employerPfRate);
      return sum + p.monthlyGross + employerPf;
    }, 0);

  const plannedRunning = calculateMonthlyRunningCostTotal(params.runningCosts);

  return {
    monthlySpend: plannedPayroll + plannedRunning,
    basis: 'planned',
  };
}

export function calculateRunwayMonths(params: {
  cashInHand: Paise;
  expenses: Expense[];
  payslips: Payslip[];
  runningCosts: RunningCost[];
  people: Person[];
  asOfDate: string;
  rates?: TaxRateConfig;
}): { months: number; monthlyBurn: Paise; basis: 'actual_3m' | 'planned' } {
  const { monthlySpend, basis } = calculateAverageMonthlySpend(params);
  if (params.cashInHand <= 0 || monthlySpend <= 0) {
    return { months: 0, monthlyBurn: monthlySpend, basis };
  }
  const months = Number((params.cashInHand / monthlySpend).toFixed(1));
  return { months, monthlyBurn: monthlySpend, basis };
}

export interface TaxSplitResult {
  exGst: Paise;
  gst: Paise;
  incGst: Paise;
}

/** Splits an all-taxes-inclusive amount into Ex-GST and GST components without rounding drift. */
export function splitInclusiveTaxAmount(inclusiveTotal: Paise, gstPercent: number): TaxSplitResult {
  if (inclusiveTotal <= 0) {
    return { exGst: 0, gst: 0, incGst: 0 };
  }
  const safeRate = Math.max(0, gstPercent);
  if (safeRate === 0) {
    return { exGst: inclusiveTotal, gst: 0, incGst: inclusiveTotal };
  }
  const exGst = Math.round(inclusiveTotal / (1 + safeRate / 100));
  const gst = inclusiveTotal - exGst;
  return { exGst, gst, incGst: inclusiveTotal };
}

/** Computes GST and total inclusive amount from an Ex-GST base amount. */
export function addExclusiveTaxAmount(exGstTotal: Paise, gstPercent: number): TaxSplitResult {
  if (exGstTotal <= 0) {
    return { exGst: 0, gst: 0, incGst: 0 };
  }
  const safeRate = Math.max(0, gstPercent);
  const gst = Math.round((exGstTotal * safeRate) / 100);
  return { exGst: exGstTotal, gst, incGst: exGstTotal + gst };
}

export interface HardwareCartLineAmounts {
  unitExGst: Paise;
  unitGst: Paise;
  unitIncGst: Paise;
  lineSubtotalExGst: Paise;
  lineGst: Paise;
  lineTotalCashOut: Paise;
}

/** Resolves unit and line-level Ex-GST, GST, and Inc-GST amounts for either price entry mode. */
export function computeHardwareCartLineAmounts(
  item: Pick<
    HardwareCartItem,
    'unitPrice' | 'unitPriceIncGst' | 'priceInputMode' | 'gstPercent' | 'quantity'
  >,
): HardwareCartLineAmounts {
  const qty = Math.max(1, item.quantity);
  if (item.priceInputMode === 'inc_gst' && item.unitPriceIncGst !== undefined) {
    const unitSplit = splitInclusiveTaxAmount(item.unitPriceIncGst, item.gstPercent);
    const lineSplit = splitInclusiveTaxAmount(item.unitPriceIncGst * qty, item.gstPercent);
    return {
      unitExGst: unitSplit.exGst,
      unitGst: unitSplit.gst,
      unitIncGst: unitSplit.incGst,
      lineSubtotalExGst: lineSplit.exGst,
      lineGst: lineSplit.gst,
      lineTotalCashOut: lineSplit.incGst,
    };
  }
  const unitAdded = addExclusiveTaxAmount(item.unitPrice, item.gstPercent);
  const lineAdded = addExclusiveTaxAmount(item.unitPrice * qty, item.gstPercent);
  return {
    unitExGst: unitAdded.exGst,
    unitGst: unitAdded.gst,
    unitIncGst: unitAdded.incGst,
    lineSubtotalExGst: lineAdded.exGst,
    lineGst: lineAdded.gst,
    lineTotalCashOut: lineAdded.incGst,
  };
}

export interface HardwareCartLineMath {
  item: HardwareCartItem;
  unitExGst: Paise;
  unitGst: Paise;
  unitIncGst: Paise;
  lineSubtotalExGst: Paise;
  lineGst: Paise;
  lineTotalCashOut: Paise;
  isExpired: boolean;
}

export interface HardwareCartSummary {
  lines: HardwareCartLineMath[];
  allocatedBudget: Paise;
  draftSubtotalExGst: Paise;
  committedExGst: Paise;
  committedGst: Paise;
  receivedExGst: Paise;
  receivedGst: Paise;
  actualHardwareExGst: Paise;
  totalGstRecoverable: Paise;
  remainingHardwareBudget: Paise;
  isOverBudget: boolean;
  expiredCount: number;
}

export function calculateHardwareCartSummary(params: {
  items: HardwareCartItem[];
  allocatedBudget: Paise;
  expenses: Expense[];
  todayIso: string;
}): HardwareCartSummary {
  const lines: HardwareCartLineMath[] = params.items
    .filter((i) => !i.archived)
    .map((item) => {
      const amounts = computeHardwareCartLineAmounts(item);
      const isExpired = Boolean(
        item.quoteValidUntil &&
          item.quoteValidUntil < params.todayIso &&
          (item.status === 'draft' || item.status === 'quote_locked'),
      );
      return {
        item,
        ...amounts,
        isExpired,
      };
    });

  const draftSubtotalExGst = lines
    .filter((l) => l.item.status === 'draft')
    .reduce((s, l) => s + l.lineSubtotalExGst, 0);

  const committedExGst = lines
    .filter((l) => l.item.status === 'quote_locked' || l.item.status === 'ordered')
    .reduce((s, l) => s + l.lineSubtotalExGst, 0);

  const committedGst = lines
    .filter((l) => l.item.status === 'quote_locked' || l.item.status === 'ordered')
    .reduce((s, l) => s + l.lineGst, 0);

  const receivedExGst = lines
    .filter((l) => l.item.status === 'received')
    .reduce((s, l) => s + l.lineSubtotalExGst, 0);

  const receivedGst = lines
    .filter((l) => l.item.status === 'received')
    .reduce((s, l) => s + l.lineGst, 0);

  const paidHardwareExpensesExGst = params.expenses
    .filter(
      (e) =>
        !e.archived &&
        e.paidDate !== null &&
        e.category === 'Hardware & Peripherals',
    )
    .reduce((s, e) => s + e.amount, 0);

  const actualHardwareExGst = Math.max(receivedExGst, paidHardwareExpensesExGst);
  const totalGstRecoverable = committedGst + receivedGst;
  const remainingHardwareBudget =
    params.allocatedBudget - committedExGst - actualHardwareExGst;

  return {
    lines,
    allocatedBudget: params.allocatedBudget,
    draftSubtotalExGst,
    committedExGst,
    committedGst,
    receivedExGst,
    receivedGst,
    actualHardwareExGst,
    totalGstRecoverable,
    remainingHardwareBudget,
    isOverBudget: remainingHardwareBudget < 0,
    expiredCount: lines.filter((l) => l.isExpired).length,
  };
}

export type BucketKind = 'opex' | 'capex' | 'recoverable_cash';

export interface BudgetBucketRow {
  id: string;
  name: string;
  kind: BucketKind;
  allocated: Paise;
  committed: Paise;
  actual: Paise;
  remaining: Paise;
  note: string;
}

export function calculateBudgetBucketsSummary(params: {
  settings: StudioSettings;
  people: Person[];
  bonuses: Bonus[];
  payslips: Payslip[];
  payrollRuns: PayrollRun[];
  expenses: Expense[];
  runningCosts: RunningCost[];
  hardwareCartItems: HardwareCartItem[];
  todayIso: string;
}): {
  buckets: BudgetBucketRow[];
  totalAllocatedExRecoverable: Paise;
  totalCommittedExRecoverable: Paise;
  totalActualExRecoverable: Paise;
  totalRemainingExRecoverable: Paise;
  gstInputCreditRecorded: Paise;
} {
  const plan = params.settings.planExtras;
  const compPlan = calculate5YearCompensationPlan({
    people: params.people,
    annualIncrementPercent: plan.annualIncrementPercent,
    rates: params.settings.rates,
    healthInsuranceAnnualPerPerson: plan.healthInsuranceAnnualPerPerson,
    defaultRetentionPercent: plan.defaultRetentionPercent,
  });

  const y1PayrollAllocated = compPlan.years[0]?.totalCtcAnnual ?? 0;
  const lockedRunIds = new Set(
    params.payrollRuns
      .filter((r) => !r.archived && (r.status === 'approved' || r.status === 'paid'))
      .map((r) => r.id),
  );

  const payrollCommitted =
    params.payslips
      .filter((p) => !p.archived && p.paidDate === null && lockedRunIds.has(p.run))
      .reduce((s, p) => s + calculatePayslipEmployerCost(p), 0) +
    params.bonuses
      .filter((b) => !b.archived && b.status === 'approved')
      .reduce((s, b) => s + b.amount, 0);

  const payrollActual = params.payslips
    .filter((p) => !p.archived && p.paidDate !== null)
    .reduce((s, p) => s + calculatePayslipEmployerCost(p), 0);

  const sumRcYear = (cats: string[]) =>
    calculateMonthlyRunningCostTotal(
      params.runningCosts.filter((rc) => cats.includes(rc.category)),
    ) * 12;

  const officeCats = [
    'Rent & Facility',
    'Utilities',
    'Legal & Compliance',
    'Repairs & Maintenance',
    'Housekeeping & Pantry',
  ];
  const swCats = ['Software & Licenses'];
  const contCats = ['Contingency', 'Other'];

  const sumExp = (cats: string[], paid: boolean) =>
    params.expenses
      .filter(
        (e) =>
          !e.archived &&
          cats.includes(e.category) &&
          (paid ? e.paidDate !== null : e.paidDate === null),
      )
      .reduce((s, e) => s + e.amount, 0);

  const hwCart = calculateHardwareCartSummary({
    items: params.hardwareCartItems,
    allocatedBudget: plan.hardwareCartAllocatedBudget ?? 582193800,
    expenses: params.expenses,
    todayIso: params.todayIso,
  });

  const officeAllocated = sumRcYear(officeCats);
  const officeCommitted = sumExp(officeCats, false);
  const officeActual = sumExp(officeCats, true);

  const swAllocated = sumRcYear(swCats);
  const swCommitted = sumExp(swCats, false);
  const swActual = sumExp(swCats, true);

  const contAllocated = sumRcYear(contCats);
  const contCommitted = sumExp(contCats, false);
  const contActual = sumExp(contCats, true);

  const gstFromExpenses = params.expenses
    .filter((e) => !e.archived && e.paidDate !== null)
    .reduce((s, e) => s + e.GST, 0);

  const recAllocated = plan.officeRentDeposit + plan.recoverableGstCredit;
  const recCommitted = hwCart.committedGst;
  const recActual = gstFromExpenses;

  const buckets: BudgetBucketRow[] = [
    {
      id: 'bkt_payroll',
      name: 'Payroll & Statutory (Year 1 CTC)',
      kind: 'opex',
      allocated: y1PayrollAllocated,
      committed: payrollCommitted,
      actual: payrollActual,
      remaining: y1PayrollAllocated - payrollCommitted - payrollActual,
      note: 'Includes Gross, Employer PF (13%), Gratuity & Health Insurance',
    },
    {
      id: 'bkt_hardware',
      name: 'Hardware & Setup (Ex-GST)',
      kind: 'capex',
      allocated: hwCart.allocatedBudget,
      committed: hwCart.committedExGst,
      actual: hwCart.actualHardwareExGst,
      remaining: hwCart.remainingHardwareBudget,
      note: 'Workstations, NAS, Network, Fit-Out (locked/ordered quotes + received)',
    },
    {
      id: 'bkt_office',
      name: 'Office, Utilities & Compliance (Y1)',
      kind: 'opex',
      allocated: officeAllocated,
      committed: officeCommitted,
      actual: officeActual,
      remaining: officeAllocated - officeCommitted - officeActual,
      note: 'Rent, power, internet, housekeeping, CA & insurance',
    },
    {
      id: 'bkt_software',
      name: 'Software & Hosting (Y1)',
      kind: 'opex',
      allocated: swAllocated,
      committed: swCommitted,
      actual: swActual,
      remaining: swAllocated - swCommitted - swActual,
      note: 'Substance 3D, Photoshop, cloud hosting & backups',
    },
    {
      id: 'bkt_contingency',
      name: 'Monthly Contingency Reserve (Y1)',
      kind: 'opex',
      allocated: contAllocated,
      committed: contCommitted,
      actual: contActual,
      remaining: contAllocated - contCommitted - contActual,
      note: 'Unplanned studio operating buffer',
    },
    {
      id: 'bkt_recoverable',
      name: 'Recoverable Cash (Deposit & GST Credit)',
      kind: 'recoverable_cash',
      allocated: recAllocated,
      committed: recCommitted,
      actual: recActual,
      remaining: recAllocated - recCommitted - recActual,
      note: 'Excluded from expense burn; refundable deposit & ITC claimable',
    },
  ];

  const nonRec = buckets.filter((b) => b.kind !== 'recoverable_cash');

  return {
    buckets,
    totalAllocatedExRecoverable: nonRec.reduce((s, b) => s + b.allocated, 0),
    totalCommittedExRecoverable: nonRec.reduce((s, b) => s + b.committed, 0),
    totalActualExRecoverable: nonRec.reduce((s, b) => s + b.actual, 0),
    totalRemainingExRecoverable: nonRec.reduce((s, b) => s + b.remaining, 0),
    gstInputCreditRecorded: gstFromExpenses + hwCart.committedGst,
  };
}
