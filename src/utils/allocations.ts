import { createDefaultBudgetAssumptions } from '../budgetModel/data/assumptions';
import { CATEGORY_LOCKED_TOTALS } from '../budgetModel/data/manifest';
import { runBudgetModel } from '../budgetModel/engine/calculator';
import {
  calculateBudgetBucketsSummary,
  calculateMonthlyRunningCostTotal,
} from '../calculations/finance';
import { calculate5YearCompensationPlan } from '../calculations/payroll';
import type {
  Bonus,
  Expense,
  HardwareCartItem,
  Income,
  Paise,
  PayrollRun,
  Payslip,
  Person,
  RunningCost,
  Stage,
  StudioSettings,
} from '../types/models';
import { inrToPaise } from './format';
import { PDF_STAGE_ALLOCATIONS } from './studioPlan';

export function pct(part: number, total: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.round((part / total) * 10000) / 100;
}

export interface AllocationSlice {
  id: string;
  label: string;
  sublabel?: string;
  amount: Paise;
  pctOfGroup: number;
  pctOfTotalFunding: number;
}

export interface StageAllocationSlice {
  id: string;
  name: string;
  window: string;
  amount: Paise;
  pctOfTotalFunding: number;
  received: Paise;
  receivedPct: number;
  basePlanCost: Paise;
  basePlanPctOfStage: number;
  allowances: Paise;
  allowancesPctOfStage: number;
  recoverableExtras: Paise;
  recoverablePctOfStage: number;
}

export interface DepartmentAllocationSlice extends AllocationSlice {
  headcount: number;
  pctOfMonthlyBurn: number;
}

export interface RunningCostAllocationSlice extends AllocationSlice {
  category: string;
  pctOfMonthlyBurn: number;
}

export interface HardwareCategoryAllocationSlice extends AllocationSlice {
  exGst: Paise;
  incGst: Paise;
}

export interface Y1BucketAllocationSlice {
  id: string;
  name: string;
  kind: 'opex' | 'capex' | 'recoverable_cash';
  allocated: Paise;
  pctOfY1Budget: number;
  committed: Paise;
  actual: Paise;
  remaining: Paise;
  utilizedPct: number;
}

export interface StudioAllocationsSummary {
  totalPlannedFunding: Paise;
  fiveYearModelTotal: Paise;
  day1HardwareIncGst: Paise;
  year4HardwareRefresh: Paise;
  section5Total: Paise;
  recoverableTotal: Paise;
  masterSplit: AllocationSlice[];
  stageSplit: StageAllocationSlice[];
  y1MonthlyBurnTotal: Paise;
  y1PayrollMonthlyTotal: Paise;
  y1RunningMonthlyTotal: Paise;
  y1PayrollPct: number;
  y1RunningPct: number;
  departmentPayrollTotal: Paise;
  departmentPayrollSplit: DepartmentAllocationSlice[];
  runningCostSplit: RunningCostAllocationSlice[];
  hardwareCategorySplit: HardwareCategoryAllocationSlice[];
  allowanceSplit: AllocationSlice[];
  y1BucketsTotalAllocated: Paise;
  y1BucketSplit: Y1BucketAllocationSlice[];
}

export function buildStudioAllocationsSummary(params: {
  stages: Stage[];
  people: Person[];
  runningCosts: RunningCost[];
  bonuses: Bonus[];
  payslips: Payslip[];
  payrollRuns: PayrollRun[];
  expenses: Expense[];
  hardwareCartItems: HardwareCartItem[];
  settings: StudioSettings;
  todayIso: string;
  incomes?: Income[];
}): StudioAllocationsSummary {
  const activeStages = params.stages.filter((s) => !s.archived);
  const totalPlannedFunding = activeStages.reduce((s, st) => s + st.amount, 0);

  const compPlan = calculate5YearCompensationPlan({
    people: params.people,
    annualIncrementPercent: params.settings.planExtras.annualIncrementPercent,
    rates: params.settings.rates,
    healthInsuranceAnnualPerPerson: params.settings.planExtras.healthInsuranceAnnualPerPerson,
    defaultRetentionPercent: params.settings.planExtras.defaultRetentionPercent,
  });

  const y1RunningMonthlyTotal = calculateMonthlyRunningCostTotal(params.runningCosts);
  const y1PayrollMonthlyTotal = compPlan.years[0]?.totalCtcMonthlyAvg ?? 0;
  const y1MonthlyBurnTotal = y1PayrollMonthlyTotal + y1RunningMonthlyTotal;

  const modelAssumptions = createDefaultBudgetAssumptions();
  const fiveYearModel = runBudgetModel(modelAssumptions);

  const fiveYearPeopleCtc = inrToPaise(
    fiveYearModel.annuals.reduce((s, a) => s + a.totalPeopleCost, 0),
  );
  const fiveYearRunningCosts = inrToPaise(
    fiveYearModel.annuals.reduce((s, a) => s + a.runningCostsAndContingency, 0),
  );
  const day1HardwareIncGst = inrToPaise(
    CATEGORY_LOCKED_TOTALS.reduce((s, c) => s + c.incGst, 0),
  );
  const year4HardwareRefresh = params.settings.planExtras.year4HardwareRefresh;
  const hardwareTotal = inrToPaise(
    fiveYearModel.annuals.reduce((s, a) => s + a.hardwareCapexAndReserve, 0),
  );
  const oneTimeAndDeposit = inrToPaise(
    fiveYearModel.annuals.reduce((s, a) => s + a.oneTimeNonCapexCosts, 0),
  );
  const section5Total = params.settings.planExtras.section5Allowances.reduce(
    (s, a) => s + a.amount,
    0,
  );
  const recoverableTotal =
    params.settings.planExtras.officeRentDeposit +
    params.settings.planExtras.recoverableGstCredit;

  const fiveYearModelTotal =
    fiveYearPeopleCtc +
    fiveYearRunningCosts +
    hardwareTotal +
    oneTimeAndDeposit +
    section5Total;

  const masterRaw = [
    {
      id: 'people_5y',
      label: 'People & Payroll (5 Years)',
      sublabel: 'Gross + PF + gratuity + insurance + retention/milestone/statutory bonuses',
      amount: fiveYearPeopleCtc,
    },
    {
      id: 'running_5y',
      label: 'Studio Running Overhead (5 Years)',
      sublabel: 'Rent, utilities, software, ops, GST & 10% contingency (60 mo)',
      amount: fiveYearRunningCosts,
    },
    {
      id: 'hardware_capex',
      label: 'Hardware & Setup Capex',
      sublabel: 'Day-1 manifest (inc-GST) + Y2–Y5 reserve if enabled',
      amount: hardwareTotal,
    },
    {
      id: 'allowances_s5',
      label: 'Section 5 Production & Launch Allowances',
      sublabel: 'Marketing, producer, legal IP, QA & licensing',
      amount: section5Total,
    },
    {
      id: 'onetime_deposit',
      label: 'One-Time Setup, Recruitment & Deposit',
      sublabel: 'Rent deposit, legal setup & Y1–Y5 recruitment',
      amount: oneTimeAndDeposit,
    },
  ];

  const masterSplit: AllocationSlice[] = masterRaw
    .map((item) => ({
      ...item,
      pctOfGroup: pct(item.amount, fiveYearModelTotal),
      pctOfTotalFunding: pct(item.amount, totalPlannedFunding),
    }))
    .sort((a, b) => b.amount - a.amount);

  const incomes = params.incomes ?? [];
  const stageSplit: StageAllocationSlice[] = activeStages.map((stage) => {
    const alloc = PDF_STAGE_ALLOCATIONS.find((p) => p.id === stage.id);
    const received = incomes
      .filter((i) => !i.archived && i.stage === stage.id)
      .reduce((s, i) => s + i.amount, 0);
    const basePlanCost = alloc?.basePlanCost ?? stage.amount;
    const allowances = alloc?.allowances ?? 0;
    const recoverableExtras = alloc?.recoverableExtras ?? 0;
    const internalTotal = basePlanCost + allowances + recoverableExtras || stage.amount;

    return {
      id: stage.id,
      name: stage.name,
      window: alloc?.window ?? 'Milestone stage',
      amount: stage.amount,
      pctOfTotalFunding: pct(stage.amount, totalPlannedFunding),
      received,
      receivedPct: pct(received, stage.amount),
      basePlanCost,
      basePlanPctOfStage: pct(basePlanCost, internalTotal),
      allowances,
      allowancesPctOfStage: pct(allowances, internalTotal),
      recoverableExtras,
      recoverablePctOfStage: pct(recoverableExtras, internalTotal),
    };
  });

  // Department monthly payroll mix (gross + employer PF)
  const deptMap = new Map<string, { headcount: number; amount: Paise }>();
  for (const p of params.people) {
    if (p.archived || p.status === 'exited') continue;
    const basic = Math.round((p.monthlyGross * p.basicPercent) / 100);
    const erPf = Math.round(
      Math.min(basic, params.settings.rates.pfWageCap) * params.settings.rates.employerPfRate,
    );
    const current = deptMap.get(p.department) ?? { headcount: 0, amount: 0 };
    current.headcount += 1;
    current.amount += p.monthlyGross + erPf;
    deptMap.set(p.department, current);
  }
  const departmentPayrollTotal = Array.from(deptMap.values()).reduce(
    (s, v) => s + v.amount,
    0,
  );
  const deptBurnDenom = departmentPayrollTotal + y1RunningMonthlyTotal;
  const departmentPayrollSplit: DepartmentAllocationSlice[] = Array.from(deptMap.entries())
    .map(([department, v]) => ({
      id: `dept_${department.toLowerCase().replace(/\s+/g, '_')}`,
      label: department,
      sublabel: `${v.headcount} ${v.headcount === 1 ? 'role' : 'roles'}`,
      headcount: v.headcount,
      amount: v.amount,
      pctOfGroup: pct(v.amount, departmentPayrollTotal),
      pctOfMonthlyBurn: pct(v.amount, deptBurnDenom),
      pctOfTotalFunding: pct(v.amount * 60, totalPlannedFunding),
    }))
    .sort((a, b) => b.amount - a.amount);

  // Running overhead grouped by category (monthly equivalent)
  const rcMap = new Map<string, Paise>();
  for (const rc of params.runningCosts) {
    if (rc.archived) continue;
    const monthly =
      rc.frequency === 'monthly'
        ? rc.amount
        : rc.frequency === 'quarterly'
          ? Math.round(rc.amount / 3)
          : Math.round(rc.amount / 12);
    rcMap.set(rc.category, (rcMap.get(rc.category) ?? 0) + monthly);
  }
  const runningCostSplit: RunningCostAllocationSlice[] = Array.from(rcMap.entries())
    .map(([category, amount]) => ({
      id: `rc_${category.toLowerCase().replace(/\s+/g, '_')}`,
      category,
      label: category,
      amount,
      pctOfGroup: pct(amount, y1RunningMonthlyTotal),
      pctOfMonthlyBurn: pct(amount, y1MonthlyBurnTotal),
      pctOfTotalFunding: pct(amount * 60, totalPlannedFunding),
    }))
    .sort((a, b) => b.amount - a.amount);

  // Day-1 hardware manifest categories
  const hardwareCategorySplit: HardwareCategoryAllocationSlice[] = CATEGORY_LOCKED_TOTALS.map(
    (cat) => {
      const exGst = inrToPaise(cat.exGst);
      const incGst = inrToPaise(cat.incGst);
      return {
        id: `hw_cat_${cat.categoryNo}`,
        label: `${cat.categoryNo}. ${cat.name}`,
        exGst,
        incGst,
        amount: incGst,
        pctOfGroup: pct(incGst, day1HardwareIncGst),
        pctOfTotalFunding: pct(incGst, totalPlannedFunding),
      };
    },
  ).sort((a, b) => b.incGst - a.incGst);

  // Section 5 allowances
  const allowanceSplit: AllocationSlice[] = params.settings.planExtras.section5Allowances
    .map((a) => ({
      id: a.id,
      label: a.label,
      sublabel: a.stageWindow,
      amount: a.amount,
      pctOfGroup: pct(a.amount, section5Total),
      pctOfTotalFunding: pct(a.amount, totalPlannedFunding),
    }))
    .sort((a, b) => b.amount - a.amount);

  // Year-1 budget buckets
  const bucketSummary = calculateBudgetBucketsSummary({
    settings: params.settings,
    people: params.people,
    bonuses: params.bonuses,
    payslips: params.payslips,
    payrollRuns: params.payrollRuns,
    expenses: params.expenses,
    runningCosts: params.runningCosts,
    hardwareCartItems: params.hardwareCartItems,
    todayIso: params.todayIso,
  });

  const y1BucketsTotalAllocated = bucketSummary.buckets.reduce(
    (s, b) => s + b.allocated,
    0,
  );
  const y1BucketSplit: Y1BucketAllocationSlice[] = bucketSummary.buckets.map((b) => ({
    id: b.id,
    name: b.name,
    kind: b.kind,
    allocated: b.allocated,
    pctOfY1Budget: pct(b.allocated, y1BucketsTotalAllocated),
    committed: b.committed,
    actual: b.actual,
    remaining: b.remaining,
    utilizedPct: pct(b.committed + b.actual, b.allocated),
  }));

  return {
    totalPlannedFunding,
    fiveYearModelTotal,
    day1HardwareIncGst,
    year4HardwareRefresh,
    section5Total,
    recoverableTotal,
    masterSplit,
    stageSplit,
    y1MonthlyBurnTotal,
    y1PayrollMonthlyTotal,
    y1RunningMonthlyTotal,
    y1PayrollPct: pct(y1PayrollMonthlyTotal, y1MonthlyBurnTotal),
    y1RunningPct: pct(y1RunningMonthlyTotal, y1MonthlyBurnTotal),
    departmentPayrollTotal,
    departmentPayrollSplit,
    runningCostSplit,
    hardwareCategorySplit,
    allowanceSplit,
    y1BucketsTotalAllocated,
    y1BucketSplit,
  };
}
