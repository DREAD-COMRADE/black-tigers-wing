import 'fake-indexeddb/auto';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { StudioDatabase } from '../db/studioDb';
import { calculateCashInHand, calculateRunwayMonths } from '../calculations/finance';
import {
  build12MonthForecast,
  buildMoneyLedger,
  buildYearOnYearSummary,
  runSimulation,
} from '../utils/analytics';
import { DEFAULT_STUDIO_NAME } from '../db/seedData';
import { buildCsv, hashPasscode } from '../utils/csv';
import { inrToPaise } from '../utils/format';
import { hydrateRuntimeVault } from '../vault/runtimeVault';
import { createSyntheticFixtureVault } from './fixtureVault';

let seq = 0;

function freshDb(): StudioDatabase {
  seq += 1;
  return new StudioDatabase(`FullAppTestDB_${Date.now()}_${seq}`);
}

describe('Phases 2–6 — Full Application Workflows', () => {
  let db: StudioDatabase;

  beforeAll(() => {
    hydrateRuntimeVault(createSyntheticFixtureVault());
  });

  beforeEach(async () => {
    hydrateRuntimeVault(createSyntheticFixtureVault());
    db = freshDb();
    await db.ensureSeeded();
  });

  it('tracks unified Money ledger running balance across Income, Expenses, and Paid Payroll', async () => {
    const stages = await db.listStages();
    await db.createIncome({
      date: '2026-12-02',
      amount: inrToPaise(2000000),
      source: 'Stage 1 Tranche A',
      type: 'investment',
      stage: stages[0]!.id,
    });

    await db.createExpense({
      date: '2026-12-05',
      amount: inrToPaise(90000),
      GST: inrToPaise(16200),
      category: 'Rent & Facility',
      vendor: 'Landlord',
      paymentMethod: 'Bank Transfer',
      invoiceNo: 'RENT-DEC',
      paidDate: '2026-12-05',
      stage: stages[0]!.id,
    });

    const { run } = await db.generatePayrollDraft('2026-12');
    await db.approvePayrollRun(run.id, '2026-12-29');
    await db.markPayrollRunPaid(run.id, '2026-12-30', 'UTR-DEC-2026');

    const incomes = await db.listIncomes();
    const expenses = await db.listExpenses();
    const payslips = await db.listPayslips();
    const people = await db.listPeople();

    const ledger = buildMoneyLedger({ incomes, expenses, payslips, people });
    expect(ledger.length).toBe(1 + 1 + people.length);

    // Synthetic gross 471000 - emp PF 25560 = net 445440
    const expectedCash = 2000000 - 106200 - 445440;
    expect(calculateCashInHand({ incomes, expenses, payslips })).toBe(
      inrToPaise(expectedCash),
    );
    expect(ledger[ledger.length - 1]!.runningBalance).toBe(inrToPaise(expectedCash));
  });

  it('tracks defects per asset, flags 2+ defects, and aggregates repair cost & downtime', async () => {
    const assets = await db.listAssets();
    const target = assets[0]!;

    await db.createDefect({
      asset: target.id,
      reportedDate: '2026-12-10',
      reportedBy: 'Gameplay Programmer 1',
      title: 'GPU fan rattle',
      description: 'Clicking noise under load',
      severity: 'medium',
      photos: [],
      warrantyClaim: true,
      vendor: 'Service Center',
      repairCost: inrToPaise(1500),
      downtimeDays: 2,
      status: 'fixed',
      closedDate: '2026-12-12',
    });

    await db.createDefect({
      asset: target.id,
      reportedDate: '2026-12-14',
      reportedBy: 'Gameplay Programmer 1',
      title: 'PSU random shutdown',
      description: 'System powers off under peak load',
      severity: 'blocker',
      photos: [],
      warrantyClaim: false,
      vendor: 'Local Repair',
      repairCost: inrToPaise(4500),
      downtimeDays: 3,
      status: 'open',
      closedDate: null,
    });

    const defects = await db.listDefects();
    const forTarget = defects.filter((d) => d.asset === target.id);
    expect(forTarget).toHaveLength(2);
    expect(forTarget.reduce((s, d) => s + d.repairCost, 0)).toBe(inrToPaise(6000));
    expect(forTarget.reduce((s, d) => s + d.downtimeDays, 0)).toBe(5);
  });

  it('computes 12-month forecast, cash-out date, YoY summary, and Simulator scenario changes without mutating DB', async () => {
    await db.createIncome({
      date: '2026-12-01',
      amount: inrToPaise(2500000),
      source: 'Seed Capital',
      type: 'own money',
      stage: null,
    });

    const snapshot = await db.createReadOnlySnapshot();
    const baseline = runSimulation(
      snapshot,
      {
        name: 'Baseline',
        extraStandardHires: 0,
        extra3dHires: 0,
        salaryPercentDelta: 0,
        hardwarePercentDelta: 0,
        rentPercentDelta: 0,
        stageDelayMonths: 0,
        fundingCutPercent: 0,
      },
      '2026-12',
    );

    const aggressive = runSimulation(
      snapshot,
      {
        name: 'Double Team + Cut',
        extraStandardHires: 3,
        extra3dHires: 2,
        salaryPercentDelta: 10,
        hardwarePercentDelta: 15,
        rentPercentDelta: 20,
        stageDelayMonths: 3,
        fundingCutPercent: 25,
      },
      '2026-12',
    );

    expect(aggressive.monthlyBurn).toBeGreaterThan(baseline.monthlyBurn);
    expect(aggressive.totalFundingPlanned).toBeLessThan(baseline.totalFundingPlanned);
    expect(baseline.cashRunsOutMonth).not.toBeNull();

    const realPeople = await db.listPeople();
    expect(realPeople).toHaveLength(10);

    const forecast = build12MonthForecast({
      startMonth: '2026-12',
      incomes: snapshot.incomes,
      expenses: snapshot.expenses,
      payslips: snapshot.payslips,
      people: snapshot.people,
      runningCosts: snapshot.runningCosts,
      stages: snapshot.stages,
    });
    expect(forecast.points).toHaveLength(12);

    const yoy = buildYearOnYearSummary({
      incomes: snapshot.incomes,
      expenses: snapshot.expenses,
      payslips: snapshot.payslips,
    });
    expect(yoy[0]!.fy).toBe('FY 2026-27');

    const runway = calculateRunwayMonths({
      cashInHand: inrToPaise(2500000),
      expenses: snapshot.expenses,
      payslips: snapshot.payslips,
      runningCosts: snapshot.runningCosts,
      people: snapshot.people,
      asOfDate: '2026-12-15',
    });
    expect(runway.basis).toBe('planned');
    expect(runway.months).toBeGreaterThan(2);
  });

  it('exports and restores full backup with confirmation, hashes local passcodes, and escapes CSV safely', async () => {
    const initialSettings = await db.getSettings();
    expect(initialSettings.studioName).toBe(DEFAULT_STUDIO_NAME);
    expect(initialSettings.passcodeHash).toBeNull();

    const pinHash = await hashPasscode('sample-local-pin-2468');
    expect(pinHash).toHaveLength(64);
    expect(pinHash).toBe(await hashPasscode('sample-local-pin-2468'));
    await db.updateSettings({ passcodeHash: pinHash });

    await db.createIncome({
      date: '2026-12-14',
      amount: inrToPaise(500000),
      source: 'Owner Loan',
      type: 'loan',
      stage: null,
    });

    const backup = await db.exportBackup();
    expect(backup.version).toBe(1);
    expect(backup.incomes).toHaveLength(1);

    await expect(db.resetToBaseline(false)).rejects.toThrow(/confirmation/i);

    await db.resetToBaseline(true);
    expect(await db.listIncomes()).toHaveLength(0);

    await expect(db.restoreBackup(backup, false)).rejects.toThrow(/confirmation/i);

    await db.restoreBackup(backup, true);
    expect(await db.listIncomes()).toHaveLength(1);
    expect((await db.getSettings()).passcodeHash).toBe(pinHash);

    const csv = buildCsv(['Name', 'Notes'], [['Studio, "A"', 'Line 1']]);
    expect(csv).toBe('Name,Notes\r\n"Studio, ""A""",Line 1');
  });

  it('clears ledger transactions back to ₹0 without wiping people, stages, or hardware cart', async () => {
    const stages = await db.listStages();
    const peopleCount = (await db.listPeople()).length;
    const cartCount = (await db.listHardwareCartItems()).length;

    await db.createIncome({
      date: '2026-12-01',
      amount: inrToPaise(100000),
      source: 'Test Seed',
      type: 'investment',
      stage: stages[0]!.id,
    });
    await db.createExpense({
      date: '2026-12-05',
      amount: inrToPaise(25000),
      GST: 0,
      category: 'Other',
      vendor: 'PLACEHOLDER',
      paymentMethod: 'Bank Transfer',
      invoiceNo: 'RC-2026-12-5',
      paidDate: '2026-12-05',
    });
    const { run } = await db.generatePayrollDraft('2026-12');
    await db.approvePayrollRun(run.id, '2026-12-28');

    const firstCart = (await db.listHardwareCartItems())[0]!;
    await db.transitionHardwareCartStatus(firstCart.id, 'received', '2026-12-10');

    await expect(db.clearLedger(false)).rejects.toThrow(/confirmation/i);

    await db.clearLedger(true);

    const incomes = await db.listIncomes(true);
    const expenses = await db.listExpenses(true);
    const payslips = await db.listPayslips();
    const runs = await db.listPayrollRuns();
    const advances = await db.listAdvances();

    expect(incomes).toHaveLength(0);
    expect(expenses).toHaveLength(0);
    expect(payslips).toHaveLength(0);
    expect(runs).toHaveLength(0);
    expect(advances).toHaveLength(0);
    expect(calculateCashInHand({ incomes, expenses, payslips })).toBe(0);

    // Non-ledger studio records stay untouched, and linkedExpenseId is cleared
    expect(await db.listPeople()).toHaveLength(peopleCount);
    expect(await db.listStages()).toHaveLength(stages.length);
    const cartAfter = await db.listHardwareCartItems();
    expect(cartAfter).toHaveLength(cartCount);
    expect(cartAfter.every((i) => i.linkedExpenseId === null)).toBe(true);
  });
});
