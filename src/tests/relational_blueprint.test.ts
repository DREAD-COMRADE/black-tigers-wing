import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  calculateAverageMonthlySpend,
  calculateBudgetBucketsSummary,
  calculateHardwareCartSummary,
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

describe('Relational blueprint: Hardware Cart, Merit Pool Guardrail & Budget Buckets', () => {
  beforeEach(async () => {
    const main = new StudioDatabase(MAIN_DB);
    await main.resetToBaseline(true);
  });

  it('tracks draft vs committed vs received hardware cart math and logs expense on receive', async () => {
    const db = new StudioDatabase(MAIN_DB);
    const settings = await db.getSettings();
    const initialCart = await db.listHardwareCartItems();
    expect(initialCart).toHaveLength(52);
    expect(initialCart.some((i) => i.componentName.includes('Synology DS923+'))).toBe(true);
    expect(initialCart.some((i) => i.componentName.includes('ASUS Dual RTX 5060 Ti 16GB'))).toBe(true);

    // Editing a price persists across syncBaselineHardwareCart
    await db.updateHardwareCartItem('cart_01', {
      productLink: 'https://mdcomputers.in/rtx-5060-ti',
      unitPrice: inrToPaise(85000),
    });
    await db.syncBaselineHardwareCart(false);
    const updatedCart01 = (await db.listHardwareCartItems()).find((i) => i.id === 'cart_01')!;
    expect(updatedCart01.productLink).toBe('https://mdcomputers.in/rtx-5060-ti');
    expect(updatedCart01.unitPrice).toBe(inrToPaise(85000));

    // Seeded items are draft, so Committed Ex-GST is 0 initially
    const initialSummary = calculateHardwareCartSummary({
      items: initialCart,
      allocatedBudget: settings.planExtras.hardwareCartAllocatedBudget ?? inrToPaise(5821938),
      expenses: await db.listExpenses(),
      todayIso: '2026-12-14',
    });
    expect(initialSummary.committedExGst).toBe(0);
    expect(initialSummary.draftSubtotalExGst).toBe(inrToPaise(5821938));

    // Create a fresh cart item, lock quote -> commits budget, receive -> creates Expense idempotently
    const created = await db.createHardwareCartItem({
      componentName: 'UPS Battery Bank',
      category: 'ups',
      vendorName: 'APC Partner Chennai',
      productLink: 'https://example.com/ups',
      unitPrice: inrToPaise(100000),
      gstPercent: 18,
      quantity: 2,
      quoteValidUntil: '2026-12-01', // expired relative to 2026-12-14
      status: 'draft',
      budgetYear: 1,
      linkedExpenseId: null,
      notes: 'Server rack backup',
    });

    await db.transitionHardwareCartStatus(created.id, 'quote_locked', '2026-12-14');
    const lockedSummary = calculateHardwareCartSummary({
      items: await db.listHardwareCartItems(),
      allocatedBudget: inrToPaise(6296496),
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

    // Idempotent second call must not duplicate Expense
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
    // Non-director base = ₹6,70,000 - ₹90,000 Director = ₹5,80,000/mo -> ₹69,60,000/yr; 9% = ₹6,26,400
    const basePool = calculateMeritPoolSummary({
      people,
      salaryChanges: [],
      bonuses: [],
      meritPoolPercent: 9,
    });
    expect(basePool.nonDirectorCount).toBe(12);
    expect(basePool.nonDirectorAnnualBase).toBe(inrToPaise(6960000));
    expect(basePool.meritPoolCap).toBe(inrToPaise(626400));
    expect(basePool.meritPoolRemaining).toBe(inrToPaise(626400));
    expect(basePool.isOverCap).toBe(false);

    // Retention lump-sum release bonus does NOT consume Merit Pool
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

    // Propose & approve a large raise that exceeds ₹6,26,400/yr (+₹55,000/mo = +₹6,60,000/yr)
    const prop = await db.proposeSalaryChange({
      person: 'per_05',
      oldGross: inrToPaise(50000),
      newGross: inrToPaise(105000),
      effectiveDate: '2027-01-01',
      reason: 'Tier A exception test',
      nextReviewDate: null,
      performanceTier: 'tier_a',
      percentChange: 110,
    });

    const pendingPool = calculateMeritPoolSummary({
      people,
      salaryChanges: await db.listSalaryChanges(),
      bonuses: await db.listBonuses(),
      meritPoolPercent: 9,
    });
    expect(pendingPool.pendingProposedImpact).toBe(inrToPaise(660000));
    expect(pendingPool.wouldExceedWithPending).toBe(true);

    await db.decideSalaryChange(prop.id, 'approved', '2027-01-01');
    const overCapPool = calculateMeritPoolSummary({
      people: await db.listPeople(),
      salaryChanges: await db.listSalaryChanges(),
      bonuses: await db.listBonuses(),
      meritPoolPercent: 9,
    });
    expect(overCapPool.isOverCap).toBe(true);
    expect(overCapPool.meritPoolRemaining).toBe(inrToPaise(626400 - 660000));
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
    expect(rec.allocated).toBe(inrToPaise(1200000 + 960000));
    expect(summary.totalAllocatedExRecoverable).toBeGreaterThan(inrToPaise(17000000));
  });

  it('back-calculates Ex-GST and GST accurately when entering tax-inclusive online store prices', async () => {
    // Exact round store price: ₹59,000 Inc-GST @ 18% -> ₹50,000 Ex-GST + ₹9,000 GST
    const roundSplit = splitInclusiveTaxAmount(inrToPaise(59000), 18);
    expect(roundSplit.exGst).toBe(inrToPaise(50000));
    expect(roundSplit.gst).toBe(inrToPaise(9000));
    expect(roundSplit.exGst + roundSplit.gst).toBe(inrToPaise(59000));

    // Online store checkout price: ₹54,999 Inc-GST x 2 = ₹1,09,998 exact Cash Out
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

    // Saving in DB & marking received logs exact derived Ex-GST and GST to Expense
    const db = new StudioDatabase(MAIN_DB);
    await db.updateHardwareCartItem('cart_01', {
      vendorName: 'mdcomputers.in',
      productLink: 'https://mdcomputers.in/asus-dual-rtx-5060-ti-16gb',
      priceInputMode: 'inc_gst',
      unitPriceIncGst: inrToPaise(54999),
      unitPrice: oddSplit.unitExGst,
      gstPercent: 18,
      quantity: 2,
    });

    const summary = calculateHardwareCartSummary({
      items: await db.listHardwareCartItems(),
      allocatedBudget: inrToPaise(5821938),
      expenses: await db.listExpenses(),
      todayIso: '2026-12-18',
    });
    const cart01Line = summary.lines.find((l) => l.item.id === 'cart_01')!;
    expect(cart01Line.unitIncGst).toBe(inrToPaise(54999));
    expect(cart01Line.lineTotalCashOut).toBe(inrToPaise(109998));
    expect(cart01Line.lineSubtotalExGst).toBe(oddSplit.lineSubtotalExGst);
    expect(cart01Line.lineGst).toBe(oddSplit.lineGst);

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

  it('populates sourced store links on all 52 hardware items while preserving user-edited links & prices', async () => {
    const db = new StudioDatabase(MAIN_DB);
    const initial = await db.listHardwareCartItems();
    expect(initial).toHaveLength(52);
    expect(initial.every((i) => i.productLink.startsWith('https://') && i.vendorName.length > 0)).toBe(true);

    // Simulate user sourcing a custom link & Inc-GST price on cart_01, and clearing link on cart_02
    const customUrl = 'https://customvendor.in/my-gpu-deal';
    const customExGst = splitInclusiveTaxAmount(inrToPaise(125999), 18).exGst;
    await db.updateHardwareCartItem('cart_01', {
      vendorName: 'customvendor.in',
      productLink: customUrl,
      priceInputMode: 'inc_gst',
      unitPriceIncGst: inrToPaise(125999),
      unitPrice: customExGst,
    });
    await db.updateHardwareCartItem('cart_02', {
      vendorName: '',
      productLink: '',
      unitPrice: inrToPaise(49999),
    });

    await db.syncBaselineHardwareCart(true);
    const afterSync = await db.listHardwareCartItems();
    const item1 = afterSync.find((i) => i.id === 'cart_01')!;
    const item2 = afterSync.find((i) => i.id === 'cart_02')!;

    // User's link and custom price on cart_01 stay untouched
    expect(item1.productLink).toBe(customUrl);
    expect(item1.vendorName).toBe('customvendor.in');
    expect(item1.unitPriceIncGst).toBe(inrToPaise(125999));

    // Empty link on cart_02 gets backfilled cleanly without overwriting user's edited unitPrice
    expect(item2.productLink).toContain('mdcomputers.in');
    expect(item2.unitPrice).toBe(inrToPaise(49999));
  });

  it('includes retention holdback in employer payroll cost and avoids double-counting or /3 dilution', async () => {
    const db = new StudioDatabase(MAIN_DB);

    await db.createIncome({
      date: '2026-12-01',
      amount: inrToPaise(5000000), // ₹50L Seed capital
      source: 'Seed Tranche',
      type: 'investment',
      stage: 'stg_01',
    });

    await db.createExpense({
      date: '2026-12-02',
      amount: inrToPaise(100000),
      GST: inrToPaise(18000),
      category: 'Hardware & Peripherals',
      vendor: 'mdcomputers.in',
      paymentMethod: 'Bank Transfer',
      invoiceNo: 'INV-100',
      paidDate: '2026-12-02',
    });

    // Generate & pay Dec 2026 payroll with 5% retention (₹29,000/mo held)
    const { run, payslips } = await db.generatePayrollDraft('2026-12', {}, { applyRetention: true });
    await db.approvePayrollRun(run.id, '2026-12-28');
    await db.markPayrollRunPaid(run.id, '2026-12-30', 'UTR-DEC');

    const paidSlips = await db.listPayslips(run.id);
    const employerCostSum = paidSlips.reduce((s, p) => s + calculatePayslipEmployerCost(p), 0);
    // ₹6,70,000 gross + ₹37,050 employer PF = ₹7,07,050 (includes the ₹29,000 withheld retention!)
    expect(employerCostSum).toBe(inrToPaise(707050));

    // Bucket actual payroll & YoY summary both reflect ₹7,07,050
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
    expect(buckets.buckets.find((b) => b.id === 'bkt_payroll')!.actual).toBe(inrToPaise(707050));

    const yoy = buildYearOnYearSummary({
      incomes: await db.listIncomes(),
      expenses: await db.listExpenses(),
      payslips: paidSlips,
    });
    expect(yoy[0]!.payroll).toBe(inrToPaise(707050));

    // With 1 month of actuals in window (Dec 2026 when viewing Jan 2027), divide by 1 active month (not 3)
    const avg = calculateAverageMonthlySpend({
      expenses: await db.listExpenses(),
      payslips: paidSlips,
      runningCosts: await db.listRunningCosts(),
      people: await db.listPeople(),
      asOfDate: '2027-01-15',
    });
    expect(avg.basis).toBe('actual_3m');
    expect(avg.monthlySpend).toBe(inrToPaise(118000 + 707050));

    // 12-month forecast from 2026-12 must not double-count ₹50L income or ₹1.18L paid expense in Month 1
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
    // Running costs (₹4,02,600) + remaining payroll above ₹6,06,800 net (₹7,07,050 - ₹6,06,800 = ₹1,00,250)
    expect(forecast.points[0]!.totalOut).toBe(inrToPaise(402600 + 100250));
    expect(payslips).toHaveLength(13);
  });
});
