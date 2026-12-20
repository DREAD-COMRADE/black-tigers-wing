import 'fake-indexeddb/auto';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  calculateAverageMonthlySpend,
  calculateBudgetBucketsSummary,
  calculateHardwareCartSummary,
  calculateMonthlyRunningCostTotal,
  computeHardwareCartLineAmounts,
  splitInclusiveTaxAmount,
} from '../calculations/finance';
import {
  calculateMeritPoolSummary,
  calculatePayslipEmployerCost,
} from '../calculations/payroll';
import { StudioDatabase } from '../db/studioDb';
import { MAIN_DB } from '../db/workspaces';
import { build12MonthForecast, buildYearOnYearSummary } from '../utils/analytics';
import { inrToPaise } from '../utils/format';
import { hydrateRuntimeVault } from '../vault/runtimeVault';
import { createSyntheticFixtureVault } from './fixtureVault';

describe('Relational blueprint: Hardware Cart, Merit Pool Guardrail & Budget Buckets (Synthetic)', () => {
  const fixture = createSyntheticFixtureVault();
  const hwExTotalInr = fixture.planDefaults.hardwareCartAllocatedBudgetInr;

  beforeAll(() => {
    hydrateRuntimeVault(fixture);
  });

  beforeEach(async () => {
    hydrateRuntimeVault(fixture);
    const main = new StudioDatabase(MAIN_DB);
    await main.resetToBaseline(true);
  });

  it('tracks draft vs committed vs received hardware cart math and logs expense on receive', async () => {
    const db = new StudioDatabase(MAIN_DB);
    const settings = await db.getSettings();
    const initialCart = await db.listHardwareCartItems();
    expect(initialCart).toHaveLength(fixture.manifestLines.length);
    expect(initialCart.some((i) => i.componentName.includes('Synthetic GPU Tier A'))).toBe(true);

    await db.updateHardwareCartItem('cart_01', {
      productLink: 'https://vendor.example/custom-gpu',
      unitPrice: inrToPaise(42000),
    });
    await db.syncBaselineHardwareCart(false);
    const updatedCart01 = (await db.listHardwareCartItems()).find((i) => i.id === 'cart_01')!;
    expect(updatedCart01.productLink).toBe('https://vendor.example/custom-gpu');
    expect(updatedCart01.unitPrice).toBe(inrToPaise(42000));

    const initialSummary = calculateHardwareCartSummary({
      items: initialCart,
      allocatedBudget: settings.planExtras.hardwareCartAllocatedBudget ?? inrToPaise(hwExTotalInr),
      expenses: await db.listExpenses(),
      todayIso: '2026-12-14',
    });
    expect(initialSummary.committedExGst).toBe(0);
    expect(initialSummary.draftSubtotalExGst).toBe(inrToPaise(hwExTotalInr));

    const created = await db.createHardwareCartItem({
      componentName: 'UPS Battery Bank',
      category: 'ups',
      vendorName: 'vendor.example',
      productLink: 'https://vendor.example/ups',
      unitPrice: inrToPaise(100000),
      gstPercent: 18,
      quantity: 2,
      quoteValidUntil: '2026-12-01',
      status: 'draft',
      budgetYear: 1,
      linkedExpenseId: null,
      notes: 'Server rack backup',
    });

    await db.transitionHardwareCartStatus(created.id, 'quote_locked', '2026-12-14');
    const lockedSummary = calculateHardwareCartSummary({
      items: await db.listHardwareCartItems(),
      allocatedBudget: inrToPaise(hwExTotalInr + 500000),
      expenses: await db.listExpenses(),
      todayIso: '2026-12-14',
    });
    expect(lockedSummary.committedExGst).toBe(inrToPaise(200000));
    expect(lockedSummary.committedGst).toBe(inrToPaise(36000));
    expect(lockedSummary.expiredCount).toBe(1);

    const { item: receivedItem, createdExpenseId } =
      await db.transitionHardwareCartStatus(created.id, 'received', '2026-12-14');
    expect(receivedItem.status).toBe('received');
    expect(createdExpenseId).not.toBeNull();

    const second = await db.transitionHardwareCartStatus(created.id, 'received', '2026-12-14');
    expect(second.createdExpenseId).toBeNull();

    const expenses = await db.listExpenses();
    const logged = expenses.find((e) => e.id === createdExpenseId)!;
    expect(logged.amount).toBe(inrToPaise(200000));
    expect(logged.GST).toBe(inrToPaise(36000));
    expect(logged.category).toBe('Hardware & Peripherals');
  });

  it('enforces the 9% non-director merit pool cap and flags overages', async () => {
    const db = new StudioDatabase(MAIN_DB);
    const people = await db.listPeople();
    // Non-director base = 471000 - 80000 = 391000/mo -> 4692000/yr; 9% = 422280
    const basePool = calculateMeritPoolSummary({
      people,
      salaryChanges: [],
      bonuses: [],
      meritPoolPercent: 9,
    });
    expect(basePool.nonDirectorCount).toBe(9);
    expect(basePool.nonDirectorAnnualBase).toBe(inrToPaise(4692000));
    expect(basePool.meritPoolCap).toBe(inrToPaise(422280));
    expect(basePool.meritPoolRemaining).toBe(inrToPaise(422280));
    expect(basePool.isOverCap).toBe(false);

    await db.createBonus({
      person: 'per_04',
      amount: inrToPaise(30000),
      trigger: '12-Month Retention Lump Sum Release',
      payMonth: '2027-12',
      status: 'approved',
    });
    const afterRetRelease = calculateMeritPoolSummary({
      people,
      salaryChanges: [],
      bonuses: await db.listBonuses(),
      meritPoolPercent: 9,
    });
    expect(afterRetRelease.approvedUsed).toBe(0);

    // Propose & approve raise exceeding 422280/yr (+40000/mo = +480000/yr)
    const prop = await db.proposeSalaryChange({
      person: 'per_05',
      oldGross: inrToPaise(45000),
      newGross: inrToPaise(85000),
      effectiveDate: '2027-01-01',
      reason: 'Tier A exception test',
      nextReviewDate: null,
      performanceTier: 'tier_a',
      percentChange: 88.9,
    });

    const pendingPool = calculateMeritPoolSummary({
      people,
      salaryChanges: await db.listSalaryChanges(),
      bonuses: await db.listBonuses(),
      meritPoolPercent: 9,
    });
    expect(pendingPool.pendingProposedImpact).toBe(inrToPaise(480000));
    expect(pendingPool.wouldExceedWithPending).toBe(true);

    await db.decideSalaryChange(prop.id, 'approved', '2027-01-01');
    const overCapPool = calculateMeritPoolSummary({
      people: await db.listPeople(),
      salaryChanges: await db.listSalaryChanges(),
      bonuses: await db.listBonuses(),
      meritPoolPercent: 9,
    });
    expect(overCapPool.isOverCap).toBe(true);
    expect(overCapPool.meritPoolRemaining).toBe(inrToPaise(422280 - 480000));
  });

  it('computes Allocated vs Committed vs Actual buckets excluding Recoverable Cash from burn', async () => {
    const db = new StudioDatabase(MAIN_DB);
    const summary = calculateBudgetBucketsSummary({
      settings: await db.getSettings(),
      people: await db.listPeople(),
      bonuses: await db.listBonuses(),
      payslips: await db.listPayslips(),
      payrollRuns: await db.listPayrollRuns(),
      expenses: await db.listExpenses(),
      runningCosts: await db.listRunningCosts(),
      hardwareCartItems: await db.listHardwareCartItems(),
      todayIso: '2026-12-14',
    });

    const rec = summary.buckets.find((b) => b.kind === 'recoverable_cash')!;
    expect(rec.allocated).toBe(
      inrToPaise(
        fixture.planDefaults.officeRentDepositInr + fixture.planDefaults.recoverableGstCreditInr,
      ),
    );
    expect(summary.totalAllocatedExRecoverable).toBeGreaterThan(0);
  });

  it('back-calculates Ex-GST and GST accurately when entering tax-inclusive online store prices', async () => {
    const roundSplit = splitInclusiveTaxAmount(inrToPaise(59000), 18);
    expect(roundSplit.exGst).toBe(inrToPaise(50000));
    expect(roundSplit.gst).toBe(inrToPaise(9000));
    expect(roundSplit.exGst + roundSplit.gst).toBe(inrToPaise(59000));

    const oddSplit = computeHardwareCartLineAmounts({
      priceInputMode: 'inc_gst',
      unitPriceIncGst: inrToPaise(54999),
      unitPrice: splitInclusiveTaxAmount(inrToPaise(54999), 18).exGst,
      gstPercent: 18,
      quantity: 2,
    });
    expect(oddSplit.unitIncGst).toBe(inrToPaise(54999));
    expect(oddSplit.unitExGst + oddSplit.unitGst).toBe(inrToPaise(54999));
    expect(oddSplit.lineTotalCashOut).toBe(inrToPaise(109998));
    expect(oddSplit.lineSubtotalExGst + oddSplit.lineGst).toBe(inrToPaise(109998));

    const db = new StudioDatabase(MAIN_DB);
    await db.updateHardwareCartItem('cart_01', {
      vendorName: 'vendor.example',
      productLink: 'https://vendor.example/sample-part',
      priceInputMode: 'inc_gst',
      unitPriceIncGst: inrToPaise(54999),
      unitPrice: oddSplit.unitExGst,
      gstPercent: 18,
      quantity: 2,
    });

    const summary = calculateHardwareCartSummary({
      items: await db.listHardwareCartItems(),
      allocatedBudget: inrToPaise(hwExTotalInr),
      expenses: await db.listExpenses(),
      todayIso: '2026-12-18',
    });
    const cart01Line = summary.lines.find((l) => l.item.id === 'cart_01')!;
    expect(cart01Line.unitIncGst).toBe(inrToPaise(54999));
    expect(cart01Line.lineTotalCashOut).toBe(inrToPaise(109998));

    const { createdExpenseId } = await db.transitionHardwareCartStatus(
      'cart_01',
      'received',
      '2026-12-18',
    );
    const exp = (await db.listExpenses()).find((e) => e.id === createdExpenseId)!;
    expect(exp.amount).toBe(oddSplit.lineSubtotalExGst);
    expect(exp.GST).toBe(oddSplit.lineGst);
    expect(exp.amount + exp.GST).toBe(inrToPaise(109998));
  });

  it('populates sourced store links while preserving user-edited links & prices', async () => {
    const db = new StudioDatabase(MAIN_DB);
    const initial = await db.listHardwareCartItems();
    expect(initial).toHaveLength(fixture.manifestLines.length);
    expect(initial.every((i) => i.productLink.startsWith('https://') && i.vendorName.length > 0)).toBe(true);

    const customUrl = 'https://customvendor.example/my-deal';
    const customExGst = splitInclusiveTaxAmount(inrToPaise(99999), 18).exGst;
    await db.updateHardwareCartItem('cart_01', {
      vendorName: 'customvendor.example',
      productLink: customUrl,
      priceInputMode: 'inc_gst',
      unitPriceIncGst: inrToPaise(99999),
      unitPrice: customExGst,
    });
    await db.updateHardwareCartItem('cart_02', {
      vendorName: '',
      productLink: '',
      unitPrice: inrToPaise(28000),
    });

    await db.syncBaselineHardwareCart(true);
    const afterSync = await db.listHardwareCartItems();
    const item1 = afterSync.find((i) => i.id === 'cart_01')!;
    const item2 = afterSync.find((i) => i.id === 'cart_02')!;

    expect(item1.productLink).toBe(customUrl);
    expect(item1.vendorName).toBe('customvendor.example');
    expect(item1.unitPriceIncGst).toBe(inrToPaise(99999));

    expect(item2.productLink).toContain('vendor.example');
    expect(item2.unitPrice).toBe(inrToPaise(28000));
  });

  it('includes retention holdback in employer payroll cost and avoids double-counting or /3 dilution', async () => {
    const db = new StudioDatabase(MAIN_DB);

    await db.createIncome({
      date: '2026-12-01',
      amount: inrToPaise(5000000),
      source: 'Seed Tranche',
      type: 'investment',
      stage: 'stg_01',
    });

    await db.createExpense({
      date: '2026-12-02',
      amount: inrToPaise(100000),
      GST: inrToPaise(18000),
      category: 'Hardware & Peripherals',
      vendor: 'vendor.example',
      paymentMethod: 'Bank Transfer',
      invoiceNo: 'INV-100',
      paidDate: '2026-12-02',
    });

    const { run, payslips } = await db.generatePayrollDraft('2026-12', {}, { applyRetention: true });
    await db.approvePayrollRun(run.id, '2026-12-28');
    await db.markPayrollRunPaid(run.id, '2026-12-30', 'UTR-DEC');

    const paidSlips = await db.listPayslips(run.id);
    const employerCostSum = paidSlips.reduce((s, p) => s + calculatePayslipEmployerCost(p), 0);
    // 471000 gross + 27690 employer PF = 498690 (includes withheld retention)
    expect(employerCostSum).toBe(inrToPaise(498690));

    const buckets = calculateBudgetBucketsSummary({
      settings: await db.getSettings(),
      people: await db.listPeople(),
      bonuses: await db.listBonuses(),
      payslips: paidSlips,
      payrollRuns: await db.listPayrollRuns(),
      expenses: await db.listExpenses(),
      runningCosts: await db.listRunningCosts(),
      hardwareCartItems: await db.listHardwareCartItems(),
      todayIso: '2026-12-30',
    });
    expect(buckets.buckets.find((b) => b.id === 'bkt_payroll')!.actual).toBe(inrToPaise(498690));

    const yoy = buildYearOnYearSummary({
      incomes: await db.listIncomes(),
      expenses: await db.listExpenses(),
      payslips: paidSlips,
    });
    expect(yoy[0]!.payroll).toBe(inrToPaise(498690));

    const avg = calculateAverageMonthlySpend({
      expenses: await db.listExpenses(),
      payslips: paidSlips,
      runningCosts: await db.listRunningCosts(),
      people: await db.listPeople(),
      asOfDate: '2027-01-15',
    });
    expect(avg.basis).toBe('actual_3m');
    expect(avg.monthlySpend).toBe(inrToPaise(118000 + 498690));

    const runningMonthly = calculateMonthlyRunningCostTotal(await db.listRunningCosts());
    const forecast = build12MonthForecast({
      startMonth: '2026-12',
      incomes: await db.listIncomes(),
      expenses: await db.listExpenses(),
      payslips: paidSlips,
      people: await db.listPeople(),
      runningCosts: await db.listRunningCosts(),
      stages: await db.listStages(),
      advances: await db.listAdvances(),
    });
    expect(forecast.points[0]!.income).toBe(0);
    // Net paid = 445440 - 19550 retention = 425890; remaining payroll delta = 498690 - 425890 = 72800
    expect(forecast.points[0]!.totalOut).toBe(runningMonthly + inrToPaise(72800));
    expect(payslips).toHaveLength(10);
  });
});
