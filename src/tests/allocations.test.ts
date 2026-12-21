import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDefaultBudgetAssumptions } from '../budgetModel/data/assumptions';
import { runBudgetModel } from '../budgetModel/engine/calculator';
import { createSeedData } from '../db/seedData';
import { buildStudioAllocationsSummary, pct } from '../utils/allocations';
import { reconcileFiveYearModelWithStages } from '../utils/stageReconciliation';
import { hydrateRuntimeVault } from '../vault/runtimeVault';
import { createSyntheticFixtureVault } from './fixtureVault';

describe('Studio Capital Allocations (%)', () => {
  beforeAll(() => {
    hydrateRuntimeVault(createSyntheticFixtureVault());
  });

  it('computes percentages summing to 100% across every allocation group', () => {
    const seed = createSeedData();
    const summary = buildStudioAllocationsSummary({
      stages: seed.stages,
      people: seed.people,
      runningCosts: seed.runningCosts,
      bonuses: [],
      payslips: [],
      payrollRuns: [],
      expenses: [],
      hardwareCartItems: seed.hardwareCartItems,
      settings: seed.settings,
      todayIso: '2026-12-15',
    });

    const sum = (vals: number[]) => vals.reduce((s, v) => s + v, 0);

    expect(sum(summary.masterSplit.map((s) => s.pctOfGroup))).toBeCloseTo(100, 0);
    expect(sum(summary.stageSplit.map((s) => s.pctOfTotalFunding))).toBeCloseTo(100, 0);
    expect(sum(summary.departmentPayrollSplit.map((s) => s.pctOfGroup))).toBeCloseTo(100, 0);
    expect(sum(summary.runningCostSplit.map((s) => s.pctOfGroup))).toBeCloseTo(100, 0);
    expect(sum(summary.hardwareCategorySplit.map((s) => s.pctOfGroup))).toBeCloseTo(100, 0);
    expect(sum(summary.allowanceSplit.map((s) => s.pctOfGroup))).toBeCloseTo(100, 0);
    expect(summary.y1PayrollPct + summary.y1RunningPct).toBeCloseTo(100, 0);

    for (const st of summary.stageSplit) {
      expect(
        st.basePlanPctOfStage + st.allowancesPctOfStage + st.recoverablePctOfStage,
      ).toBeCloseTo(100, 0);
    }
  });

  it('handles empty datasets and zero denominators cleanly without NaN', () => {
    const seed = createSeedData();
    expect(pct(50, 0)).toBe(0);
    expect(pct(0, 0)).toBe(0);

    const emptySummary = buildStudioAllocationsSummary({
      stages: [],
      people: [],
      runningCosts: [],
      bonuses: [],
      payslips: [],
      payrollRuns: [],
      expenses: [],
      hardwareCartItems: [],
      settings: {
        ...seed.settings,
        planExtras: {
          ...seed.settings.planExtras,
          section5Allowances: [],
          officeRentDeposit: 0,
          recoverableGstCredit: 0,
          year4HardwareRefresh: 0,
        },
      },
      todayIso: '2026-12-15',
    });

    expect(emptySummary.totalPlannedFunding).toBe(0);
    expect(emptySummary.y1PayrollPct).toBe(0);
    expect(emptySummary.y1RunningPct).toBe(0);
    expect(emptySummary.departmentPayrollSplit).toEqual([]);
    expect(emptySummary.runningCostSplit).toEqual([]);
    expect(emptySummary.allowanceSplit).toEqual([]);
    expect(Number.isNaN(emptySummary.masterSplit[0]?.pctOfTotalFunding)).toBe(false);
  });

  it('reconciles 5-year model + Section 5 allowances with stage targets and supports flat_0 raises', () => {
    const seed = createSeedData();
    const base = createDefaultBudgetAssumptions();
    const model = runBudgetModel(base);
    const rec = reconcileFiveYearModelWithStages({
      model,
      stages: seed.stages,
      section5Allowances: seed.settings.planExtras.section5Allowances,
    });

    expect(rec.rows).toHaveLength(3);
    expect(rec.totalModelPlusAllowancesInr).toBe(
      rec.totalModelBurnInr + rec.totalAllowancesInr,
    );
    expect(rec.totalVarianceInr).toBe(
      rec.totalModelPlusAllowancesInr - rec.totalStageTargetInr,
    );

    const flat0 = runBudgetModel({ ...base, incrementScenario: 'flat_0' });
    expect(flat0.annuals[0]!.grossPayroll).toBe(flat0.annuals[4]!.grossPayroll);
  });
});
