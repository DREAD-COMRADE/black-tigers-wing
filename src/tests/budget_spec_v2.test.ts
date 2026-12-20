import { beforeAll, describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { createDefaultBudgetAssumptions } from '../budgetModel/data/assumptions';
import { CATEGORY_LOCKED_TOTALS } from '../budgetModel/data/manifest';
import { PAYROLL_ROLES_LOCKED } from '../budgetModel/data/payroll';
import { computeRoleMonthly, runBudgetModel } from '../budgetModel/engine/calculator';
import { buildBudgetWorkbook } from '../budgetModel/export/xlsxExport';
import { hydrateRuntimeVault } from '../vault/runtimeVault';
import { createSyntheticFixtureVault } from './fixtureVault';

describe('5-Year Budget Spec Engine (Synthetic Fixture)', () => {
  const fixture = createSyntheticFixtureVault();

  beforeAll(() => {
    hydrateRuntimeVault(fixture);
  });

  it('passes all 17 self-consistency validation checks and zero category variance', () => {
    const assumptions = createDefaultBudgetAssumptions();
    const model = runBudgetModel(assumptions);

    for (const check of model.checks) {
      expect(
        check.passed,
        `Check #${check.id} (${check.label}) failed: got ${check.actual}, expected ${check.expected}`,
      ).toBe(true);
    }
    expect(model.checks).toHaveLength(17);

    const expectedEx = CATEGORY_LOCKED_TOTALS.reduce((s, c) => s + c.exGst, 0);
    const expectedGst = CATEGORY_LOCKED_TOTALS.reduce((s, c) => s + c.gst, 0);
    const expectedInc = CATEGORY_LOCKED_TOTALS.reduce((s, c) => s + c.incGst, 0);

    expect(model.categories).toHaveLength(8);
    for (const cat of model.categories) {
      expect(Math.abs(cat.varianceExGst)).toBeLessThanOrEqual(10);
      const locked = CATEGORY_LOCKED_TOTALS.find((c) => c.categoryNo === cat.categoryNo)!;
      expect(cat.incGstTotal).toBe(locked.incGst);
    }
    expect(model.manifestGrandTotalExGst).toBe(expectedEx);
    expect(model.manifestGrandTotalGst).toBe(expectedGst);
    expect(model.manifestGrandTotalIncGst).toBe(expectedInc);
  });

  it('computes employer on-cost accurately below and above the PF wage cap', () => {
    const assumptions = createDefaultBudgetAssumptions();

    // Below cap: Game Designer (gross 35,000, basic 17,500)
    const designer = computeRoleMonthly({
      role: PAYROLL_ROLES_LOCKED.find((r) => r.role === 'Game Designer')!,
      monthlyGross: 35000,
      assumptions,
    });
    expect(designer.basic).toBe(17500);
    expect(designer.pfWage).toBe(17500);
    expect(designer.employerPf).toBe(2100);
    expect(designer.edliAdmin).toBe(175);
    expect(designer.statutoryBonusEligible).toBe(true);

    // Above cap: Game Director (gross 80,000, basic 40,000, cap 25,000)
    const director = computeRoleMonthly({
      role: PAYROLL_ROLES_LOCKED[0]!,
      monthlyGross: 80000,
      assumptions,
    });
    expect(director.basic).toBe(40000);
    expect(director.pfWage).toBe(25000);
    expect(director.employerPf).toBe(3000);
    expect(director.edliAdmin).toBe(250);
    expect(director.statutoryBonusEligible).toBe(false);
  });

  it('handles scenario toggles (flat 15%, prudent HW, Director step-up, statutory ceiling, PF cap)', () => {
    const base = createDefaultBudgetAssumptions();
    const mBase = runBudgetModel(base);

    expect(mBase.fiveYearFlat15Gross).toBeGreaterThan(mBase.fiveYearBaselineGross);

    const prudent = runBudgetModel({ ...base, hardwareScenario: 'prudent' });
    expect(prudent.annuals[0]!.hardwareCapexAndReserve).toBe(mBase.manifestGrandTotalIncGst);
    expect(prudent.annuals[1]!.hardwareCapexAndReserve).toBeGreaterThan(0);

    const ceilingBonus = runBudgetModel({ ...base, statutoryBonusBasis: 'statutory_ceiling' });
    expect(ceilingBonus.y1StatutoryBonus).toBeLessThan(mBase.y1StatutoryBonus);

    const stepUp = runBudgetModel({
      ...base,
      directorStepUpEnabled: true,
      directorStepUpFromMonth: 13,
      directorStepUpMonthlyGrossInr: 140000,
    });
    expect(stepUp.annuals[1]!.grossPayroll).toBeGreaterThan(mBase.annuals[1]!.grossPayroll);

    const lowCap = runBudgetModel({ ...base, pfWageCapInr: 15000 });
    expect(lowCap.y1MonthlyOnCostTotal).toBeLessThan(mBase.y1MonthlyOnCostTotal);
  });

  it('tracks 60-month cashflow, Day-1 inc-GST outflow, ITC carry-forward, and WDV depreciation', () => {
    const assumptions = createDefaultBudgetAssumptions();
    assumptions.openingCashInr = 80000000;
    const model = runBudgetModel(assumptions);

    expect(model.months).toHaveLength(60);
    expect(model.months[0]!.hardwareCapexOut).toBe(model.manifestGrandTotalIncGst);
    expect(model.firstZeroCashMonth).toBeNull();
    expect(model.runwayHeadline).toBe('Not exhausted within 60 months');

    const y1Comp = model.depreciationSchedule.find(
      (d) => d.year === 1 && d.block === 'computers_software_40',
    )!;
    expect(y1Comp.effectiveRatePctY1).toBe(20);
    expect(y1Comp.depreciation).toBeGreaterThan(0);
  });

  it('builds a complete 9-sheet XLSX workbook with 60-month matrix columns', () => {
    const assumptions = createDefaultBudgetAssumptions();
    const model = runBudgetModel(assumptions);
    const wb = buildBudgetWorkbook(assumptions, model);

    expect(wb.SheetNames).toEqual([
      'Assumptions',
      'Hardware',
      'Payroll',
      'Monthly',
      'Annual',
      'GST-ITC',
      'Depreciation',
      'Checks',
      'Issues & Policy',
    ]);

    const monthlySheet = wb.Sheets['Monthly']!;
    const aoa = XLSX.utils.sheet_to_json<string[]>(monthlySheet, { header: 1 });
    expect(aoa[0]).toHaveLength(61);
    expect(aoa[0]![1]).toBe('M1');
    expect(aoa[0]![60]).toBe('M60');

    const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    expect(bytes.byteLength).toBeGreaterThan(5000);
  });
});
