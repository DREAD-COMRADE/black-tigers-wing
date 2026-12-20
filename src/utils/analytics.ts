import type {
  Advance,
  Asset,
  Expense,
  Income,
  Paise,
  Payslip,
  Person,
  RunningCost,
  Stage,
  StudioBackupPayload,
  TaxRateConfig,
} from '../types/models';
import { addMonths, getFinancialYear, getMonthNumber } from './dates';
import { calculateCashInHand, calculateMonthlyRunningCostTotal } from '../calculations/finance';
import {
  calculatePayslip,
  calculatePayslipEmployerCost,
  DEFAULT_TAX_RATES,
} from '../calculations/payroll';

export interface LedgerEntry {
  id: string;
  date: string;
  kind: 'income' | 'expense' | 'payroll' | 'advance';
  category: string;
  description: string;
  party: string;
  stage: string | null;
  inflow: Paise;
  outflow: Paise;
  paid: boolean;
  runningBalance: Paise;
  sourceId: string;
}

export function buildMoneyLedger(data: {
  incomes: Income[];
  expenses: Expense[];
  payslips: Payslip[];
  people: Person[];
}): LedgerEntry[] {
  const personNameById = new Map(data.people.map((p) => [p.id, p.name]));
  const raw: Omit<LedgerEntry, 'runningBalance'>[] = [];

  for (const inc of data.incomes) {
    if (inc.archived) continue;
    raw.push({
      id: `led_inc_${inc.id}`,
      date: inc.date,
      kind: 'income',
      category: inc.type,
      description: inc.source,
      party: inc.source,
      stage: inc.stage,
      inflow: inc.amount,
      outflow: 0,
      paid: true,
      sourceId: inc.id,
    });
  }

  for (const exp of data.expenses) {
    if (exp.archived) continue;
    const total = exp.amount + exp.GST;
    raw.push({
      id: `led_exp_${exp.id}`,
      date: exp.paidDate ?? exp.date,
      kind: 'expense',
      category: exp.category,
      description: exp.invoiceNo ? `${exp.vendor} (${exp.invoiceNo})` : exp.vendor,
      party: exp.vendor,
      stage: exp.stage ?? null,
      inflow: total < 0 ? Math.abs(total) : 0,
      outflow: total > 0 ? total : 0,
      paid: exp.paidDate !== null,
      sourceId: exp.id,
    });
  }

  for (const ps of data.payslips) {
    if (ps.archived) continue;
    const personName = personNameById.get(ps.person) ?? ps.person;
    raw.push({
      id: `led_ps_${ps.id}`,
      date: ps.paidDate ?? ps.dueDate,
      kind: 'payroll',
      category: ps.isAdjustment ? 'Payroll Adjustment' : 'Payroll Net',
      description: ps.adjustmentReason
        ? `${personName} — ${ps.adjustmentReason}`
        : `Salary: ${personName}`,
      party: personName,
      stage: null,
      inflow: ps.net < 0 ? Math.abs(ps.net) : 0,
      outflow: ps.net > 0 ? ps.net : 0,
      paid: ps.paidDate !== null,
      sourceId: ps.id,
    });
  }

  raw.sort((a, b) => a.date.localeCompare(b.date));

  let running = 0;
  return raw.map((entry) => {
    if (entry.paid) {
      running += entry.inflow - entry.outflow;
    }
    return { ...entry, runningBalance: running };
  });
}

export interface MonthlyCashFlowPoint {
  month: string;
  income: Paise;
  expense: Paise;
  payroll: Paise;
  totalOut: Paise;
  netCashFlow: Paise;
  endingCash: Paise;
}

export function build12MonthForecast(params: {
  startMonth: string;
  incomes: Income[];
  expenses: Expense[];
  payslips: Payslip[];
  people: Person[];
  runningCosts: RunningCost[];
  stages: Stage[];
  advances?: Advance[];
  rates?: TaxRateConfig;
  monthsCount?: number;
}): {
  points: MonthlyCashFlowPoint[];
  cashRunsOutMonth: string | null;
} {
  const count = params.monthsCount ?? 12;
  const rates = params.rates ?? DEFAULT_TAX_RATES;
  let cash = calculateCashInHand({
    incomes: params.incomes,
    expenses: params.expenses,
    payslips: params.payslips,
    advances: params.advances,
  });

  const points: MonthlyCashFlowPoint[] = [];
  let cashRunsOutMonth: string | null = null;

  const activePeople = params.people.filter((p) => !p.archived && p.status !== 'exited');
  const activeRunningCosts = params.runningCosts.filter((r) => !r.archived);

  for (let idx = 0; idx < count; idx += 1) {
    const month = addMonths(params.startMonth, idx);
    const monthNum = getMonthNumber(month);

    // Starting cash already includes all recorded incomes; project future planned stages only
    const plannedStageIncome = params.stages
      .filter(
        (st) =>
          !st.archived &&
          st.status === 'planned' &&
          st.startDate &&
          st.startDate.slice(0, 7) === month,
      )
      .reduce((s, st) => s + st.amount, 0);

    const income = plannedStageIncome;

    // Payroll estimate for month, deducting any net pay already settled in cash-in-hand
    let payroll = 0;
    for (const p of activePeople) {
      const calc = calculatePayslip({ person: p, month, rates });
      payroll += calc.earnedGross + calc.employerPF;
    }
    const paidNetForMonth = params.payslips
      .filter((ps) => !ps.archived && ps.paidDate !== null && ps.paidDate.slice(0, 7) === month)
      .reduce((s, ps) => s + ps.net, 0);
    if (paidNetForMonth > 0) {
      payroll = Math.max(0, payroll - paidNetForMonth);
    }

    // Running costs for month (considering frequency + yearly escalation from startDate)
    let runningOut = 0;
    for (const rc of activeRunningCosts) {
      if (rc.startDate.slice(0, 7) > month) continue;
      if (rc.endDate && rc.endDate.slice(0, 7) < month) continue;

      const startYear = Number(rc.startDate.slice(0, 4));
      const currYear = Number(month.slice(0, 4));
      const yearsElapsed = Math.max(0, currYear - startYear);
      const escalated = Math.round(
        rc.amount * Math.pow(1 + rc.annualIncreasePercent / 100, yearsElapsed),
      );

      if (rc.frequency === 'monthly') {
        runningOut += escalated;
      } else if (rc.frequency === 'quarterly' && monthNum % 3 === 1) {
        runningOut += escalated;
      } else if (rc.frequency === 'yearly' && Number(rc.startDate.slice(5, 7)) === monthNum) {
        runningOut += escalated;
      }
    }

    // Unpaid one-off expenses due this month (already-paid expenses are reflected in cash-in-hand)
    const oneOffExpenses = params.expenses
      .filter(
        (e) =>
          !e.archived &&
          e.paidDate === null &&
          !e.runningCostId &&
          e.date.slice(0, 7) === month,
      )
      .reduce((s, e) => s + e.amount + e.GST, 0);

    const expense = runningOut + oneOffExpenses;
    const totalOut = payroll + expense;
    const netCashFlow = income - totalOut;
    cash += netCashFlow;

    if (cash <= 0 && cashRunsOutMonth === null) {
      cashRunsOutMonth = month;
    }

    points.push({
      month,
      income,
      expense,
      payroll,
      totalOut,
      netCashFlow,
      endingCash: cash,
    });
  }

  return { points, cashRunsOutMonth };
}

export interface SimulatorControls {
  name: string;
  extraStandardHires: number;
  extra3dHires: number;
  salaryPercentDelta: number; // e.g. -10 to +30
  hardwarePercentDelta: number; // e.g. -20 to +40
  rentPercentDelta: number; // e.g. -30 to +50
  stageDelayMonths: number; // 0 to 12
  fundingCutPercent: number; // 0 to 50
}

export interface SimulationResult {
  controls: SimulatorControls;
  monthlyPayroll: Paise;
  monthlyRunningCosts: Paise;
  plannedHardwareTotal: Paise;
  totalFundingPlanned: Paise;
  startingCash: Paise;
  monthlyBurn: Paise;
  runwayMonths: number;
  cashRunsOutMonth: string | null;
  forecast: MonthlyCashFlowPoint[];
}

export function runSimulation(
  snapshot: StudioBackupPayload,
  controls: SimulatorControls,
  startMonth: string,
): SimulationResult {
  // Deep clone in-memory so nothing can touch caller or DB
  const sim = structuredClone(snapshot);

  const salaryFactor = 1 + controls.salaryPercentDelta / 100;
  const hwFactor = 1 + controls.hardwarePercentDelta / 100;
  const rentFactor = 1 + controls.rentPercentDelta / 100;
  const fundingFactor = Math.max(0, 1 - controls.fundingCutPercent / 100);

  // Adjust existing salaries
  for (const p of sim.people) {
    p.monthlyGross = Math.round(p.monthlyGross * salaryFactor);
  }

  // Add extra simulated hires (standard ₹50,000, 3D ₹45,000)
  for (let i = 0; i < controls.extraStandardHires; i += 1) {
    sim.people.push({
      id: `sim_std_${i}`,
      created: startMonth,
      updated: startMonth,
      notes: 'Simulated hire',
      attachments: [],
      employeeCode: `SIM-S${i + 1}`,
      name: `Simulated Standard Hire ${i + 1}`,
      role: 'Programmer / Designer',
      department: 'Programming',
      joinDate: `${startMonth}-01`,
      exitDate: null,
      status: 'active',
      monthlyGross: Math.round(5000000 * salaryFactor),
      basicPercent: 50,
      tdsMonthly: 0,
      bankRefLast4: '',
      pcAsset: null,
    });
  }
  for (let i = 0; i < controls.extra3dHires; i += 1) {
    sim.people.push({
      id: `sim_3d_${i}`,
      created: startMonth,
      updated: startMonth,
      notes: 'Simulated hire',
      attachments: [],
      employeeCode: `SIM-3D${i + 1}`,
      name: `Simulated 3D Hire ${i + 1}`,
      role: '3D Artist',
      department: 'Art',
      joinDate: `${startMonth}-01`,
      exitDate: null,
      status: 'active',
      monthlyGross: Math.round(4500000 * salaryFactor),
      basicPercent: 50,
      tdsMonthly: 0,
      bankRefLast4: '',
      pcAsset: null,
    });
  }

  // Adjust rent running costs
  for (const rc of sim.runningCosts) {
    if (rc.name.toLowerCase().includes('rent')) {
      rc.amount = Math.round(rc.amount * rentFactor);
    }
  }

  // Adjust planned hardware
  for (const a of sim.assets) {
    a.unitPrice = Math.round(a.unitPrice * hwFactor);
  }
  const extraHwCost = Math.round(
    (controls.extraStandardHires * 27500000 + controls.extra3dHires * 38819900) * hwFactor,
  );
  const plannedHardwareTotal =
    sim.assets
      .filter((a: Asset) => !a.archived)
      .reduce((s: number, a: Asset) => s + a.unitPrice * a.quantity, 0) + extraHwCost;

  // Adjust stages (funding cut & delay)
  for (const st of sim.stages) {
    st.amount = Math.round(st.amount * fundingFactor);
    if (st.startDate && controls.stageDelayMonths > 0) {
      const shifted = addMonths(st.startDate.slice(0, 7), controls.stageDelayMonths);
      st.startDate = `${shifted}-${st.startDate.slice(8, 10)}`;
    }
  }

  const totalFundingPlanned = sim.stages
    .filter((s) => !s.archived)
    .reduce((sum, s) => sum + s.amount, 0);

  const startingCash = calculateCashInHand({
    incomes: sim.incomes,
    expenses: sim.expenses,
    payslips: sim.payslips,
    advances: sim.advances,
  });

  const { points, cashRunsOutMonth } = build12MonthForecast({
    startMonth,
    incomes: sim.incomes,
    expenses: sim.expenses,
    payslips: sim.payslips,
    people: sim.people,
    runningCosts: sim.runningCosts,
    stages: sim.stages,
    advances: sim.advances,
    rates: sim.settings.rates,
  });

  const firstMonth = points[0];
  const monthlyPayroll = firstMonth?.payroll ?? 0;
  const monthlyRunningCosts = calculateMonthlyRunningCostTotal(sim.runningCosts);
  const monthlyBurn = monthlyPayroll + monthlyRunningCosts;
  const runwayMonths =
    startingCash > 0 && monthlyBurn > 0
      ? Number((startingCash / monthlyBurn).toFixed(1))
      : 0;

  return {
    controls,
    monthlyPayroll,
    monthlyRunningCosts,
    plannedHardwareTotal,
    totalFundingPlanned,
    startingCash,
    monthlyBurn,
    runwayMonths,
    cashRunsOutMonth,
    forecast: points,
  };
}

export function buildYearOnYearSummary(params: {
  incomes: Income[];
  expenses: Expense[];
  payslips: Payslip[];
}): Array<{ fy: string; income: Paise; expenses: Paise; payroll: Paise; net: Paise }> {
  const map = new Map<string, { income: Paise; expenses: Paise; payroll: Paise }>();

  const ensure = (fy: string) => {
    const existing = map.get(fy);
    if (existing) return existing;
    const created = { income: 0, expenses: 0, payroll: 0 };
    map.set(fy, created);
    return created;
  };

  for (const inc of params.incomes) {
    if (inc.archived) continue;
    ensure(getFinancialYear(inc.date)).income += inc.amount;
  }
  for (const exp of params.expenses) {
    if (exp.archived) continue;
    ensure(getFinancialYear(exp.paidDate ?? exp.date)).expenses += exp.amount + exp.GST;
  }
  for (const ps of params.payslips) {
    if (ps.archived) continue;
    ensure(getFinancialYear(ps.paidDate ?? ps.dueDate)).payroll +=
      calculatePayslipEmployerCost(ps);
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([fy, v]) => ({
      fy,
      income: v.income,
      expenses: v.expenses,
      payroll: v.payroll,
      net: v.income - v.expenses - v.payroll,
    }));
}
