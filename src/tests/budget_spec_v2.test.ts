import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { createDefaultBudgetAssumptions } from '../budgetModel/data/assumptions';
import { CATEGORY_LOCKED_TOTALS } from '../budgetModel/data/manifest';
import { PAYROLL_ROLES_LOCKED } from '../budgetModel/data/payroll';
import { computeRoleMonthly, runBudgetModel } from '../budgetModel/engine/calculator';
import { buildBudgetWorkbook } from '../budgetModel/export/xlsxExport';

describe('Chennai Game Studio 5-Year Budget Spec (Section 11 Checks & Engine)', () => {
  it('passes all 17 Section 11 validation checks and zero category variance', () => {
    const assumptions = createDefaultBudgetAssumptions();
    const model = runBudgetModel(assumptions);

    for (const check of model.checks) {
      expect(check.passed, `Check #${check.id} (${check.label}) failed: got ${check.actual}, expected ${check.expected}`).toBe(true);
    }
    expect(model.checks).toHaveLength(17);

    // Every manifest category sums cleanly against locked values
    expect(model.categories).toHaveLength(8);
    for (const cat of model.categories) {
      expect(Math.abs(cat.varianceExGst), `Category ${cat.categoryNo} ex-GST mismatch`).toBeLessThanOrEqual(10);
      const locked = CATEGORY_LOCKED_TOTALS.find((c) => c.categoryNo === cat.categoryNo)!;
      expect(cat.incGstTotal).toBe(locked.incGst);
    }
    expect(model.manifestGrandTotalExGst).toBe(5821938);
    expect(model.manifestGrandTotalGst).toBe(1038949);
    expect(model.manifestGrandTotalIncGst).toBe(6860887);
  });

  it('reproduces both worked employer on-cost examples from Section 5', () => {
    const assumptions = createDefaultBudgetAssumptions();

    // Example 1: Level Designer (gross 30,000, basic 15,000) -> 3,921.5 -> 3,922
    const levelDesigner = computeRoleMonthly({
      role: PAYROLL_ROLES_LOCKED[10]!,
      monthlyGross: 30000,
      assumptions,
    });
    expect(levelDesigner.basic).toBe(15000);
    expect(levelDesigner.employerPf).toBe(1800);
    expect(levelDesigner.gratuity).toBe(721.5);
    expect(levelDesigner.healthMonthly).toBe(1250);
    expect(levelDesigner.edliAdmin).toBe(150);
    expect(levelDesigner.employerOnCostExact).toBe(3921.5);
    expect(levelDesigner.employerOnCostRounded).toBe(3922);
    expect(levelDesigner.annualCtc).toBe(407064);

    // Example 2: Game Director (gross 1,00,000, basic 50,000, cap 25,000) -> 6,905
    const director = computeRoleMonthly({
      role: PAYROLL_ROLES_LOCKED[0]!,
      monthlyGross: 100000,
      assumptions,
    });
    expect(director.basic).toBe(50000);
    expect(director.pfWage).toBe(25000);
    expect(director.employerPf).toBe(3000);
    expect(director.gratuity).toBe(2405);
    expect(director.healthMonthly).toBe(1250);
    expect(director.edliAdmin).toBe(250);
    expect(director.employerOnCostRounded).toBe(6905);
    expect(director.annualCtc).toBe(1282860);
  });

  it('handles scenario toggles (flat 15%, prudent HW, Director step-up, statutory ceiling, PF cap)', () => {
    const base = createDefaultBudgetAssumptions();
    const mBase = runBudgetModel(base);

    // Flat 15% vs baseline 9/8/7/7 cumulative gap & Year 5 comparison
    expect(mBase.fiveYearFlat15Gross - mBase.fiveYearBaselineGross).toBeGreaterThan(6500000);
    expect(mBase.fiveYearFlat15Gross - mBase.fiveYearBaselineGross).toBeLessThan(7500000);

    // Prudent hardware scenario adds reserve in Years 2-5
    const prudent = runBudgetModel({ ...base, hardwareScenario: 'prudent' });
    expect(prudent.annuals[0]!.hardwareCapexAndReserve).toBe(6860887);
    expect(prudent.annuals[1]!.hardwareCapexAndReserve).toBeGreaterThan(270000);

    // Statutory bonus basis toggle (5 eligible roles * ₹7,000 ceiling -> ₹34,985 vs ₹84,966)
    const ceilingBonus = runBudgetModel({ ...base, statutoryBonusBasis: 'statutory_ceiling' });
    expect(ceilingBonus.y1StatutoryBonus).toBe(34985);

    // Director step-up from Month 13
    const stepUp = runBudgetModel({
      ...base,
      directorStepUpEnabled: true,
      directorStepUpFromMonth: 13,
      directorStepUpMonthlyGrossInr: 150000,
    });
    expect(stepUp.annuals[1]!.grossPayroll).toBeGreaterThan(mBase.annuals[1]!.grossPayroll);

    // Lower PF cap (₹15,000 statutory floor) reduces employer PF on-cost
    const lowCap = runBudgetModel({ ...base, pfWageCapInr: 15000 });
    expect(lowCap.y1MonthlyOnCostTotal).toBeLessThan(mBase.y1MonthlyOnCostTotal);
  });

  it('tracks 60-month cashflow, Day-1 full inc-GST outflow, ITC carry-forward, and WDV depreciation', () => {
    const assumptions = createDefaultBudgetAssumptions();
    assumptions.openingCashInr = 95000000; // ₹9.5 Cr covers full 5 years cleanly
    const model = runBudgetModel(assumptions);

    expect(model.months).toHaveLength(60);
    expect(model.months[0]!.hardwareCapexOut).toBe(6860887);
    expect(model.months[0]!.itcAddedThisMonth).toBeGreaterThanOrEqual(960000);
    expect(model.firstZeroCashMonth).toBeNull();
    expect(model.runwayHeadline).toBe('Not exhausted within 60 months');

    // Half-rate depreciation in Year 1 (20% Computers, 5% Furniture, 7.5% Plant)
    const y1Comp = model.depreciationSchedule.find(
      (d) => d.year === 1 && d.block === 'computers_software_40',
    )!;
    expect(y1Comp.effectiveRatePctY1).toBe(20);
    expect(y1Comp.depreciation).toBeGreaterThan(800000);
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
    expect(aoa[0]).toHaveLength(61); // label + M1..M60
    expect(aoa[0]![1]).toBe('M1');
    expect(aoa[0]![60]).toBe('M60');

    const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    expect(bytes.byteLength).toBeGreaterThan(5000);
  });
});
