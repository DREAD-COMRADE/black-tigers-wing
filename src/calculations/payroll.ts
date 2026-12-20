import type {
  Advance,
  Bonus,
  DeductionItem,
  Paise,
  PayrollRun,
  Payslip,
  Person,
  SalaryChange,
  TaxRateConfig,
} from '../types/models';
import {
  addMonths,
  getDaysInMonth,
  getLastWorkingDayOfMonth,
  getMonthNumber,
  toIsoDate,
} from '../utils/dates';
import { inrToPaise } from '../utils/format';

export const DEFAULT_TAX_RATES: TaxRateConfig = {
  effectiveFrom: '2026-04-01',
  defaultBasicPercent: 50,
  pfWageCap: inrToPaise(25000),
  employeePfRate: 0.12,
  employerPfRate: 0.13,
  ptMonths: [1, 8],
  ptSlabs: [
    { upToHalfYearGross: inrToPaise(21000), tax: 0 },
    { upToHalfYearGross: inrToPaise(30000), tax: inrToPaise(180) },
    { upToHalfYearGross: inrToPaise(45000), tax: inrToPaise(425) },
    { upToHalfYearGross: inrToPaise(60000), tax: inrToPaise(930) },
    { upToHalfYearGross: inrToPaise(75000), tax: inrToPaise(1025) },
    { upToHalfYearGross: null, tax: inrToPaise(1250) },
  ],
  tdsExemptAnnualLimit: inrToPaise(1275000),
  tdsDueDayNextMonth: 7,
  pfDueDayNextMonth: 15,
  ptDueDates: ['09-30', '03-31'],
};

export interface PayslipCalculationInput {
  person: Pick<
    Person,
    | 'id'
    | 'monthlyGross'
    | 'basicPercent'
    | 'tdsMonthly'
    | 'joinDate'
    | 'exitDate'
    | 'status'
    | 'retentionPercent'
  >;
  month: string; // YYYY-MM
  rates?: TaxRateConfig;
  unpaidDays?: number;
  bonus?: Paise;
  advanceRecovery?: Paise;
  tdsOverride?: Paise;
  otherDeduction?: DeductionItem | null;
  halfYearGrossOverride?: Paise;
  effectiveMonthlyGross?: Paise;
  applyRetention?: boolean;
  retentionPercentOverride?: number;
}

export interface PayslipCalculationResult {
  monthlyGross: Paise;
  basicPercent: number;
  daysInMonth: number;
  activeDays: number;
  paidDays: number;
  unpaidDays: number;
  earnedGross: Paise;
  earnedBasic: Paise;
  unpaidAmount: Paise;
  bonus: Paise;
  employeePF: Paise;
  employerPF: Paise;
  professionalTax: Paise;
  TDS: Paise;
  advanceRecovery: Paise;
  otherDeduction: DeductionItem | null;
  retentionPercent: number;
  retentionHoldback: Paise;
  totalDeductions: Paise;
  net: Paise;
  warnings: string[];
}

export function calculateMonthlyRetentionHoldback(
  earnedGross: Paise,
  retentionPercent = 5,
): Paise {
  if (earnedGross <= 0 || retentionPercent <= 0) return 0;
  return Math.round((earnedGross * retentionPercent) / 100);
}

/**
 * Total employer cost represented by a payslip row.
 * Includes withheld retention holdback & advance recovery in normal slips (since Earned Gross
 * already accrued to the company obligation even when cash disbursement is deferred or recovered).
 */
export function calculatePayslipEmployerCost(
  p: Pick<
    Payslip,
    | 'earnedGross'
    | 'bonus'
    | 'employerPF'
    | 'employeePF'
    | 'TDS'
    | 'professionalTax'
    | 'net'
    | 'isAdjustment'
  >,
): Paise {
  if (p.isAdjustment) {
    return p.net + p.employeePF + p.employerPF + p.TDS + p.professionalTax;
  }
  return p.earnedGross + p.bonus + p.employerPF;
}

export function calculateActiveDaysInMonth(
  joinDate: string,
  exitDate: string | null,
  yearMonth: string,
): number {
  const daysInMonth = getDaysInMonth(yearMonth);
  const monthStart = `${yearMonth}-01`;
  const monthEnd = `${yearMonth}-${String(daysInMonth).padStart(2, '0')}`;

  if (joinDate > monthEnd) return 0;
  if (exitDate && exitDate < monthStart) return 0;

  const startDay = joinDate > monthStart ? Number(joinDate.slice(8, 10)) : 1;
  const endDay = exitDate && exitDate < monthEnd ? Number(exitDate.slice(8, 10)) : daysInMonth;

  return Math.max(0, endDay - startDay + 1);
}

export function calculateProfessionalTax(
  halfYearGross: Paise,
  month: string,
  rates: TaxRateConfig = DEFAULT_TAX_RATES,
): Paise {
  const monthNum = getMonthNumber(month);
  if (!rates.ptMonths.includes(monthNum)) {
    return 0;
  }
  if (halfYearGross <= 0) {
    return 0;
  }

  for (const slab of rates.ptSlabs) {
    if (slab.upToHalfYearGross === null || halfYearGross <= slab.upToHalfYearGross) {
      return slab.tax;
    }
  }
  return 0;
}

export function calculateAnnualGratuityProvision(
  monthlyGross: Paise,
  basicPercent: number = DEFAULT_TAX_RATES.defaultBasicPercent,
): Paise {
  const monthlyBasic = Math.round((monthlyGross * basicPercent) / 100);
  return Math.round((monthlyBasic * 15) / 26);
}

export function isTdsDefaultZero(
  annualGrossPaise: Paise,
  rates: TaxRateConfig = DEFAULT_TAX_RATES,
): boolean {
  return annualGrossPaise <= rates.tdsExemptAnnualLimit;
}

export function resolveEffectiveGrossForMonth(
  person: Pick<Person, 'id' | 'monthlyGross'>,
  salaryChanges: Array<Pick<SalaryChange, 'person' | 'oldGross' | 'newGross' | 'effectiveDate' | 'status'>>,
  month: string,
): Paise {
  const approvedForPerson = salaryChanges
    .filter((sc) => sc.person === person.id && sc.status === 'approved')
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));

  if (approvedForPerson.length === 0) {
    return person.monthlyGross;
  }

  // Determine the base gross prior to any recorded approved change,
  // then apply only changes whose effective month <= target month.
  let effective = person.monthlyGross;
  const futureChanges = approvedForPerson.filter((sc) => sc.effectiveDate.slice(0, 7) > month);
  const pastOrCurrentChanges = approvedForPerson.filter((sc) => sc.effectiveDate.slice(0, 7) <= month);

  if (pastOrCurrentChanges.length > 0) {
    const latestApplicable = pastOrCurrentChanges[pastOrCurrentChanges.length - 1]!;
    return latestApplicable.newGross;
  }

  if (futureChanges.length > 0) {
    // If person.monthlyGross was already updated to a future change, roll back to earliest future oldGross
    const earliestFuture = futureChanges[0]!;
    if (person.monthlyGross === earliestFuture.newGross) {
      effective = earliestFuture.oldGross;
    }
  }

  return effective;
}

export function calculatePayslip(input: PayslipCalculationInput): PayslipCalculationResult {
  const rates = input.rates ?? DEFAULT_TAX_RATES;
  const daysInMonth = getDaysInMonth(input.month);
  const monthlyGross = input.effectiveMonthlyGross ?? input.person.monthlyGross;
  const basicPercent = input.person.basicPercent ?? rates.defaultBasicPercent;
  const unpaidDays = input.unpaidDays ?? 0;

  if (unpaidDays < 0 || unpaidDays > daysInMonth) {
    throw new Error(`Unpaid days (${unpaidDays}) must be between 0 and ${daysInMonth}`);
  }

  if (input.otherDeduction && input.otherDeduction.amount !== 0) {
    if (!input.otherDeduction.type.trim() || !input.otherDeduction.reason.trim()) {
      throw new Error('Every deduction requires both a type and a reason.');
    }
  }

  const activeDays = calculateActiveDaysInMonth(
    input.person.joinDate,
    input.person.exitDate,
    input.month,
  );
  const paidDays = Math.max(0, activeDays - unpaidDays);

  const earnedGross =
    paidDays === daysInMonth
      ? monthlyGross
      : Math.round((monthlyGross * paidDays) / daysInMonth);

  const activeFullGross =
    activeDays === daysInMonth
      ? monthlyGross
      : Math.round((monthlyGross * activeDays) / daysInMonth);

  const unpaidAmount = Math.max(0, activeFullGross - earnedGross);
  const earnedBasic = Math.round((earnedGross * basicPercent) / 100);

  const pfEligibleWage = Math.min(earnedBasic, rates.pfWageCap);
  const employeePF = Math.round(pfEligibleWage * rates.employeePfRate);
  const employerPF = Math.round(pfEligibleWage * rates.employerPfRate);

  const halfYearGross = input.halfYearGrossOverride ?? monthlyGross * 6;
  const professionalTax =
    earnedGross > 0 ? calculateProfessionalTax(halfYearGross, input.month, rates) : 0;

  const TDS = input.tdsOverride ?? input.person.tdsMonthly ?? 0;
  const bonus = input.bonus ?? 0;
  const advanceRecovery = input.advanceRecovery ?? 0;
  const otherAmount = input.otherDeduction?.amount ?? 0;

  const retentionPercent = input.applyRetention
    ? input.retentionPercentOverride ?? input.person.retentionPercent ?? 5
    : 0;
  const retentionHoldback =
    input.applyRetention && earnedGross > 0
      ? calculateMonthlyRetentionHoldback(earnedGross, retentionPercent)
      : 0;

  const totalDeductions =
    employeePF + professionalTax + TDS + advanceRecovery + otherAmount + retentionHoldback;
  const net = earnedGross + bonus - totalDeductions;

  const warnings: string[] = [];
  const totalGrossPay = earnedGross + bonus;
  if (totalGrossPay > 0 && totalDeductions > totalGrossPay * 0.5) {
    warnings.push('Total deductions exceed 50% of gross pay.');
  }
  if (net < 0) {
    warnings.push('Net pay is negative.');
  }

  return {
    monthlyGross,
    basicPercent,
    daysInMonth,
    activeDays,
    paidDays,
    unpaidDays,
    earnedGross,
    earnedBasic,
    unpaidAmount,
    bonus,
    employeePF,
    employerPF,
    professionalTax,
    TDS,
    advanceRecovery,
    otherDeduction: input.otherDeduction ?? null,
    retentionPercent,
    retentionHoldback,
    totalDeductions,
    net,
    warnings,
  };
}

export function getPayrollDueDates(
  yearMonth: string,
  rates: TaxRateConfig = DEFAULT_TAX_RATES,
): {
  salaryDueDate: string;
  tdsDueDate: string;
  pfDueDate: string;
  ptDueDate: string | null;
} {
  const salaryDueDate = getLastWorkingDayOfMonth(yearMonth);
  const nextMonth = addMonths(yearMonth, 1);
  const [nextYearStr, nextMonthStr] = nextMonth.split('-');
  const nextYear = Number(nextYearStr);
  const nextMonthNum = Number(nextMonthStr);

  const tdsDueDate = toIsoDate(nextYear, nextMonthNum, rates.tdsDueDayNextMonth);
  const pfDueDate = toIsoDate(nextYear, nextMonthNum, rates.pfDueDayNextMonth);

  const monthNum = getMonthNumber(yearMonth);
  const [currYearStr] = yearMonth.split('-');
  const currYear = Number(currYearStr);

  let ptDueDate: string | null = null;
  if (monthNum === 8) {
    ptDueDate = `${currYear}-${rates.ptDueDates[0] ?? '09-30'}`;
  } else if (monthNum === 1) {
    ptDueDate = `${currYear}-${rates.ptDueDates[1] ?? '03-31'}`;
  }

  return { salaryDueDate, tdsDueDate, pfDueDate, ptDueDate };
}

export interface MonthlyPayrollSummary {
  month: string;
  headcount: number;
  earnedGross: Paise;
  bonus: Paise;
  employeePF: Paise;
  employerPF: Paise;
  professionalTax: Paise;
  TDS: Paise;
  unpaidAmount: Paise;
  advanceRecovery: Paise;
  otherDeductions: Paise;
  retentionHoldback: Paise;
  net: Paise;
  totalEmployerCost: Paise;
  warnings: string[];
}

export function previewMonthlyPayroll(params: {
  month: string;
  people: Person[];
  salaryChanges: SalaryChange[];
  bonuses: Bonus[];
  advances: Advance[];
  rates?: TaxRateConfig;
  unpaidDaysByPerson?: Record<string, number>;
  applyRetention?: boolean;
}): {
  items: Array<{ person: Person; calculation: PayslipCalculationResult }>;
  summary: MonthlyPayrollSummary;
} {
  const rates = params.rates ?? DEFAULT_TAX_RATES;
  const activePeople = params.people.filter(
    (p) => !p.archived && p.status !== 'exited' && p.status !== 'planned',
  );

  const items: Array<{ person: Person; calculation: PayslipCalculationResult }> = [];
  const warnings: string[] = [];

  for (const person of activePeople) {
    const effectiveGross = resolveEffectiveGrossForMonth(
      person,
      params.salaryChanges,
      params.month,
    );
    const activeDays = calculateActiveDaysInMonth(person.joinDate, person.exitDate, params.month);
    if (activeDays === 0) continue;

    const personBonus = params.bonuses
      .filter(
        (b) =>
          !b.archived &&
          b.person === person.id &&
          b.payMonth === params.month &&
          (b.status === 'approved' || b.status === 'planned'),
      )
      .reduce((acc, b) => acc + b.amount, 0);

    const personAdvanceRecovery = params.advances
      .filter((a) => !a.archived && a.person === person.id && a.balance > 0)
      .reduce((acc, a) => acc + Math.min(a.balance, a.monthlyRecovery), 0);

    const calculation = calculatePayslip({
      person,
      month: params.month,
      rates,
      unpaidDays: params.unpaidDaysByPerson?.[person.id] ?? 0,
      bonus: personBonus,
      advanceRecovery: personAdvanceRecovery,
      effectiveMonthlyGross: effectiveGross,
      applyRetention: params.applyRetention ?? false,
    });

    for (const w of calculation.warnings) {
      warnings.push(`${person.name}: ${w}`);
    }

    items.push({ person, calculation });
  }

  const summary: MonthlyPayrollSummary = {
    month: params.month,
    headcount: items.length,
    earnedGross: items.reduce((s, i) => s + i.calculation.earnedGross, 0),
    bonus: items.reduce((s, i) => s + i.calculation.bonus, 0),
    employeePF: items.reduce((s, i) => s + i.calculation.employeePF, 0),
    employerPF: items.reduce((s, i) => s + i.calculation.employerPF, 0),
    professionalTax: items.reduce((s, i) => s + i.calculation.professionalTax, 0),
    TDS: items.reduce((s, i) => s + i.calculation.TDS, 0),
    unpaidAmount: items.reduce((s, i) => s + i.calculation.unpaidAmount, 0),
    advanceRecovery: items.reduce((s, i) => s + i.calculation.advanceRecovery, 0),
    otherDeductions: items.reduce(
      (s, i) => s + (i.calculation.otherDeduction?.amount ?? 0),
      0,
    ),
    retentionHoldback: items.reduce((s, i) => s + i.calculation.retentionHoldback, 0),
    net: items.reduce((s, i) => s + i.calculation.net, 0),
    totalEmployerCost: items.reduce(
      (s, i) => s + i.calculation.earnedGross + i.calculation.bonus + i.calculation.employerPF,
      0,
    ),
    warnings,
  };

  return { items, summary };
}

export function isPayrollLocked(run: Pick<PayrollRun, 'status'>): boolean {
  return run.status === 'approved' || run.status === 'paid';
}

export function isPayslipEditable(
  payslip: Pick<Payslip, 'paidDate'>,
  run: Pick<PayrollRun, 'status'>,
): boolean {
  return !isPayrollLocked(run) && payslip.paidDate === null;
}

export interface RetentionPersonSummary {
  person: Person;
  retentionPercent: number;
  monthlyRetentionAmount: Paise;
  projected12MonthTotal: Paise;
  projectedMonthlyNetWithoutRetention: Paise;
  projectedMonthlyNetWithRetention: Paise;
  monthsHeldFromPayslips: number;
  actualHeldFromPayslips: Paise;
  elapsedMonths: number;
  remainingLockMonths: number;
  status: 'disabled' | 'accruing' | 'payout_ready' | 'paid_out' | 'forfeited';
  payoutDueAmount: Paise;
  forfeitedAmount: Paise;
}

export interface RetentionLedgerSummary {
  rows: RetentionPersonSummary[];
  lockMonths: number;
  totalMonthlyHoldback: Paise;
  totalProjected12MonthPool: Paise;
  totalActualHeldFromPayslips: Paise;
  totalPayoutReady: Paise;
  totalPaidOut: Paise;
  totalForfeited: Paise;
}

function monthDiff(fromIso: string, toIso: string): number {
  const fy = Number(fromIso.slice(0, 4));
  const fm = Number(fromIso.slice(5, 7));
  const ty = Number(toIso.slice(0, 4));
  const tm = Number(toIso.slice(5, 7));
  if (!fy || !fm || !ty || !tm) return 0;
  return Math.max(0, (ty - fy) * 12 + (tm - fm));
}

export function calculateRetentionLedger(params: {
  people: Person[];
  payslips: Payslip[];
  payrollRuns: PayrollRun[];
  bonuses?: Bonus[];
  rates?: TaxRateConfig;
  asOfDate: string;
  defaultRetentionPercent?: number;
  lockMonths?: number;
}): RetentionLedgerSummary {
  const rates = params.rates ?? DEFAULT_TAX_RATES;
  const defaultPct = params.defaultRetentionPercent ?? 5;
  const lockMonths = params.lockMonths ?? 12;
  const asOfMonth = params.asOfDate.slice(0, 7);

  const validRunIds = new Set(
    params.payrollRuns
      .filter((r) => !r.archived && !r.reversedByRunId)
      .map((r) => r.id),
  );

  const paidRetentionBonuses = new Map<string, Paise>();
  for (const b of params.bonuses ?? []) {
    if (
      !b.archived &&
      b.status === 'paid' &&
      b.trigger.toLowerCase().includes('retention')
    ) {
      paidRetentionBonuses.set(
        b.person,
        (paidRetentionBonuses.get(b.person) ?? 0) + b.amount,
      );
    }
  }

  const rows: RetentionPersonSummary[] = params.people
    .filter((p) => !p.archived)
    .map((person) => {
      const retentionPercent = person.retentionPercent ?? defaultPct;
      const monthlyRetentionAmount =
        person.status === 'exited' || retentionPercent <= 0
          ? 0
          : calculateMonthlyRetentionHoldback(person.monthlyGross, retentionPercent);

      const projected12MonthTotal =
        retentionPercent <= 0
          ? 0
          : calculateMonthlyRetentionHoldback(person.monthlyGross, retentionPercent) *
            lockMonths;

      const sampleWithout = calculatePayslip({
        person,
        month: asOfMonth,
        rates,
        applyRetention: false,
      });
      const sampleWith = calculatePayslip({
        person,
        month: asOfMonth,
        rates,
        applyRetention: retentionPercent > 0,
        retentionPercentOverride: retentionPercent,
      });

      const personRetentionSlips = params.payslips.filter(
        (s) =>
          !s.archived &&
          s.person === person.id &&
          validRunIds.has(s.run) &&
          (s.retentionHoldback ?? 0) > 0,
      );

      const monthsHeldFromPayslips = personRetentionSlips.length;
      const actualHeldFromPayslips = personRetentionSlips.reduce(
        (sum, s) => sum + (s.retentionHoldback ?? 0),
        0,
      );

      const refEndDate = person.exitDate ?? params.asOfDate;
      const elapsedMonths = monthDiff(person.joinDate, refEndDate);
      const effectiveCompletedMonths =
        monthsHeldFromPayslips > 0 ? monthsHeldFromPayslips : elapsedMonths;
      const remainingLockMonths = Math.max(0, lockMonths - effectiveCompletedMonths);

      const paidBonusAmount = paidRetentionBonuses.get(person.id) ?? 0;

      let status: RetentionPersonSummary['status'] = 'accruing';
      let payoutDueAmount = 0;
      let forfeitedAmount = 0;

      if (retentionPercent <= 0) {
        status = 'disabled';
      } else if (paidBonusAmount > 0 && remainingLockMonths === 0) {
        status = 'paid_out';
      } else if (person.status === 'exited' && effectiveCompletedMonths < lockMonths) {
        status = 'forfeited';
        forfeitedAmount =
          actualHeldFromPayslips > 0
            ? actualHeldFromPayslips
            : calculateMonthlyRetentionHoldback(person.monthlyGross, retentionPercent) *
              elapsedMonths;
      } else if (effectiveCompletedMonths >= lockMonths) {
        status = 'payout_ready';
        payoutDueAmount =
          actualHeldFromPayslips > 0 ? actualHeldFromPayslips : projected12MonthTotal;
      }

      return {
        person,
        retentionPercent,
        monthlyRetentionAmount,
        projected12MonthTotal,
        projectedMonthlyNetWithoutRetention: sampleWithout.net,
        projectedMonthlyNetWithRetention: sampleWith.net,
        monthsHeldFromPayslips,
        actualHeldFromPayslips,
        elapsedMonths,
        remainingLockMonths,
        status,
        payoutDueAmount,
        forfeitedAmount,
      };
    });

  return {
    rows,
    lockMonths,
    totalMonthlyHoldback: rows
      .filter((r) => r.person.status !== 'exited' && r.person.status !== 'planned')
      .reduce((s, r) => s + r.monthlyRetentionAmount, 0),
    totalProjected12MonthPool: rows
      .filter((r) => r.person.status !== 'exited')
      .reduce((s, r) => s + r.projected12MonthTotal, 0),
    totalActualHeldFromPayslips: rows.reduce((s, r) => s + r.actualHeldFromPayslips, 0),
    totalPayoutReady: rows.reduce((s, r) => s + r.payoutDueAmount, 0),
    totalPaidOut: Array.from(paidRetentionBonuses.values()).reduce((s, v) => s + v, 0),
    totalForfeited: rows.reduce((s, r) => s + r.forfeitedAmount, 0),
  };
}

export interface YearCompensationProjection {
  yearNumber: 1 | 2 | 3 | 4 | 5;
  label: string;
  headcount: number;
  grossAnnual: Paise;
  grossMonthlyAvg: Paise;
  employerPfAnnual: Paise;
  gratuityAnnual: Paise;
  healthInsuranceAnnual: Paise;
  totalCtcAnnual: Paise;
  totalCtcMonthlyAvg: Paise;
  retentionHeldAnnual: Paise;
  netCashSalaryIssuedAnnual: Paise;
}

export function calculate5YearCompensationPlan(params: {
  people: Person[];
  annualIncrementPercent?: number;
  rates?: TaxRateConfig;
  healthInsuranceAnnualPerPerson?: Paise;
  defaultRetentionPercent?: number;
}): {
  years: YearCompensationProjection[];
  totals: {
    grossAnnual: Paise;
    employerPfAnnual: Paise;
    gratuityAnnual: Paise;
    healthInsuranceAnnual: Paise;
    totalCtcAnnual: Paise;
    retentionHeldAnnual: Paise;
  };
} {
  const rates = params.rates ?? DEFAULT_TAX_RATES;
  const increment = (params.annualIncrementPercent ?? 9) / 100;
  const defaultIns = params.healthInsuranceAnnualPerPerson ?? inrToPaise(12000);
  const defaultRetPct = params.defaultRetentionPercent ?? 5;
  const activePeople = params.people.filter((p) => !p.archived && p.status !== 'exited');

  const years: YearCompensationProjection[] = ([1, 2, 3, 4, 5] as const).map((yr) => {
    const scale = Math.pow(1 + increment, yr - 1);
    let grossAnnual = 0;
    let employerPfAnnual = 0;
    let gratuityAnnual = 0;
    let healthInsuranceAnnual = 0;
    let retentionHeldAnnual = 0;

    for (const p of activePeople) {
      const scaledMonthlyGross = Math.round(p.monthlyGross * scale);
      const basicPct = p.basicPercent ?? rates.defaultBasicPercent;
      const monthlyBasic = Math.round((scaledMonthlyGross * basicPct) / 100);
      const pfWage = Math.min(monthlyBasic, rates.pfWageCap);
      const monthlyErPf = Math.round(pfWage * rates.employerPfRate);

      grossAnnual += scaledMonthlyGross * 12;
      employerPfAnnual += monthlyErPf * 12;
      gratuityAnnual += calculateAnnualGratuityProvision(scaledMonthlyGross, basicPct);
      healthInsuranceAnnual += p.healthInsuranceAnnual ?? defaultIns;

      const retPct = p.retentionPercent ?? defaultRetPct;
      retentionHeldAnnual +=
        calculateMonthlyRetentionHoldback(scaledMonthlyGross, retPct) * 12;
    }

    const totalCtcAnnual =
      grossAnnual + employerPfAnnual + gratuityAnnual + healthInsuranceAnnual;

    return {
      yearNumber: yr,
      label: `Year ${yr}`,
      headcount: activePeople.length,
      grossAnnual,
      grossMonthlyAvg: Math.round(grossAnnual / 12),
      employerPfAnnual,
      gratuityAnnual,
      healthInsuranceAnnual,
      totalCtcAnnual,
      totalCtcMonthlyAvg: Math.round(totalCtcAnnual / 12),
      retentionHeldAnnual,
      netCashSalaryIssuedAnnual: grossAnnual - retentionHeldAnnual,
    };
  });

  const totals = {
    grossAnnual: years.reduce((s, y) => s + y.grossAnnual, 0),
    employerPfAnnual: years.reduce((s, y) => s + y.employerPfAnnual, 0),
    gratuityAnnual: years.reduce((s, y) => s + y.gratuityAnnual, 0),
    healthInsuranceAnnual: years.reduce((s, y) => s + y.healthInsuranceAnnual, 0),
    totalCtcAnnual: years.reduce((s, y) => s + y.totalCtcAnnual, 0),
    retentionHeldAnnual: years.reduce((s, y) => s + y.retentionHeldAnnual, 0),
  };

  return { years, totals };
}

export interface MeritPoolSummary {
  meritPoolPercent: number;
  nonDirectorCount: number;
  nonDirectorAnnualBase: Paise;
  meritPoolCap: Paise;
  approvedRaisesAnnual: Paise;
  approvedBonuses: Paise;
  approvedUsed: Paise;
  pendingRaisesAnnual: Paise;
  pendingBonuses: Paise;
  pendingProposedImpact: Paise;
  meritPoolRemaining: Paise;
  projectedRemainingAfterPending: Paise;
  isOverCap: boolean;
  wouldExceedWithPending: boolean;
}

export function isDirectorRole(person: Pick<Person, 'id' | 'role'>): boolean {
  return (
    person.id === 'per_01' || person.role.toLowerCase().includes('game director')
  );
}

export function calculateMeritPoolSummary(params: {
  people: Person[];
  salaryChanges: SalaryChange[];
  bonuses: Bonus[];
  meritPoolPercent?: number;
}): MeritPoolSummary {
  const meritPoolPercent = params.meritPoolPercent ?? 9;
  const activeNonDirectors = params.people.filter(
    (p) => !p.archived && p.status !== 'exited' && !isDirectorRole(p),
  );
  const nonDirectorIds = new Set(activeNonDirectors.map((p) => p.id));

  // Measure Merit Pool against pre-raise baseline so approving a raise does not inflate the cap itself.
  const nonDirectorAnnualBase = activeNonDirectors.reduce((sum, p) => {
    const approvedForPerson = params.salaryChanges
      .filter((sc) => !sc.archived && sc.status === 'approved' && sc.person === p.id)
      .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
    const baselineMonthly =
      approvedForPerson.length > 0 ? approvedForPerson[0]!.oldGross : p.monthlyGross;
    return sum + baselineMonthly * 12;
  }, 0);
  const meritPoolCap = Math.round((nonDirectorAnnualBase * meritPoolPercent) / 100);

  const approvedRaisesAnnual = params.salaryChanges
    .filter((sc) => !sc.archived && sc.status === 'approved' && nonDirectorIds.has(sc.person))
    .reduce((sum, sc) => sum + Math.max(0, sc.newGross - sc.oldGross) * 12, 0);

  const pendingRaisesAnnual = params.salaryChanges
    .filter((sc) => !sc.archived && sc.status === 'proposed' && nonDirectorIds.has(sc.person))
    .reduce((sum, sc) => sum + Math.max(0, sc.newGross - sc.oldGross) * 12, 0);

  // Retention holdback releases return held salary and do not consume merit budget
  const isRetentionRelease = (b: Bonus) =>
    b.trigger.toLowerCase().includes('retention');

  const approvedBonuses = params.bonuses
    .filter(
      (b) =>
        !b.archived &&
        (b.status === 'approved' || b.status === 'paid') &&
        nonDirectorIds.has(b.person) &&
        !isRetentionRelease(b),
    )
    .reduce((sum, b) => sum + b.amount, 0);

  const pendingBonuses = params.bonuses
    .filter(
      (b) =>
        !b.archived &&
        b.status === 'planned' &&
        nonDirectorIds.has(b.person) &&
        !isRetentionRelease(b),
    )
    .reduce((sum, b) => sum + b.amount, 0);

  const approvedUsed = approvedRaisesAnnual + approvedBonuses;
  const pendingProposedImpact = pendingRaisesAnnual + pendingBonuses;
  const meritPoolRemaining = meritPoolCap - approvedUsed;
  const projectedRemainingAfterPending = meritPoolRemaining - pendingProposedImpact;

  return {
    meritPoolPercent,
    nonDirectorCount: activeNonDirectors.length,
    nonDirectorAnnualBase,
    meritPoolCap,
    approvedRaisesAnnual,
    approvedBonuses,
    approvedUsed,
    pendingRaisesAnnual,
    pendingBonuses,
    pendingProposedImpact,
    meritPoolRemaining,
    projectedRemainingAfterPending,
    isOverCap: meritPoolRemaining < 0,
    wouldExceedWithPending: projectedRemainingAfterPending < 0,
  };
}
