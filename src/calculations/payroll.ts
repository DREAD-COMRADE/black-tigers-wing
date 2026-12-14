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
    'id' | 'monthlyGross' | 'basicPercent' | 'tdsMonthly' | 'joinDate' | 'exitDate' | 'status'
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
  totalDeductions: Paise;
  net: Paise;
  warnings: string[];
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

  const totalDeductions =
    employeePF + professionalTax + TDS + advanceRecovery + otherAmount;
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
