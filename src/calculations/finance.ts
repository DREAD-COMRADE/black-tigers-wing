import type {
  Advance,
  Expense,
  Income,
  Paise,
  PayrollRun,
  Payslip,
  Person,
  RunningCost,
} from '../types/models';
import { addMonths, daysBetweenIso } from '../utils/dates';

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
}): { monthlySpend: Paise; basis: 'actual_3m' | 'planned' } {
  const currentMonth = params.asOfDate.slice(0, 7);
  const threeMonthsAgo = addMonths(currentMonth, -3);

  const actualExpenses = params.expenses
    .filter(
      (e) =>
        !e.archived &&
        e.paidDate !== null &&
        e.paidDate.slice(0, 7) >= threeMonthsAgo &&
        e.paidDate.slice(0, 7) < currentMonth,
    )
    .reduce((sum, e) => sum + e.amount + e.GST, 0);

  const actualPayroll = params.payslips
    .filter(
      (p) =>
        !p.archived &&
        p.paidDate !== null &&
        p.paidDate.slice(0, 7) >= threeMonthsAgo &&
        p.paidDate.slice(0, 7) < currentMonth,
    )
    .reduce((sum, p) => sum + p.net + p.employeePF + p.employerPF + p.TDS + p.professionalTax, 0);

  const actualTotal = actualExpenses + actualPayroll;
  if (actualTotal > 0) {
    return { monthlySpend: Math.round(actualTotal / 3), basis: 'actual_3m' };
  }

  // Fallback to planned monthly spend (team monthly gross + employer PF estimate + monthly running costs)
  const plannedPayroll = params.people
    .filter((p) => !p.archived && p.status !== 'exited')
    .reduce((sum, p) => {
      const basic = Math.round((p.monthlyGross * p.basicPercent) / 100);
      const employerPf = Math.round(Math.min(basic, 2500000) * 0.13);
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
}): { months: number; monthlyBurn: Paise; basis: 'actual_3m' | 'planned' } {
  const { monthlySpend, basis } = calculateAverageMonthlySpend(params);
  if (params.cashInHand <= 0 || monthlySpend <= 0) {
    return { months: 0, monthlyBurn: monthlySpend, basis };
  }
  const months = Number((params.cashInHand / monthlySpend).toFixed(1));
  return { months, monthlyBurn: monthlySpend, basis };
}
