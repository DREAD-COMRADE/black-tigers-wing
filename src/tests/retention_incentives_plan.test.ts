import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  calculate5YearCompensationPlan,
  calculateMonthlyRetentionHoldback,
  calculatePayslip,
  calculateRetentionLedger,
  previewMonthlyPayroll,
} from '../calculations/payroll';
import { createSeedData } from '../db/seedData';
import { StudioDatabase, StudioDexieDB } from '../db/studioDb';
import { MAIN_DB } from '../db/workspaces';
import { inrToPaise, paiseToInr } from '../utils/format';
import { PDF_SETUP_SUMMARY, PDF_STAGE_ALLOCATIONS } from '../utils/studioPlan';

describe('Retention holdback, milestone incentives & 5-year studio plan', () => {
  beforeEach(async () => {
    const main = new StudioDatabase(MAIN_DB);
    await main.resetToBaseline(true);
  });

  it('deducts 5% retention after statutory PF without changing PF/PT/TDS', () => {
    const seed = createSeedData();
    const director = seed.people[0]!; // ₹80,000 gross, 50% basic

    const baselineSlip = calculatePayslip({
      person: director,
      month: '2026-12',
      applyRetention: false,
    });
    expect(baselineSlip.retentionHoldback).toBe(0);
    expect(baselineSlip.employeePF).toBe(inrToPaise(3000));
    expect(baselineSlip.net).toBe(inrToPaise(77000));

    const retentionSlip = calculatePayslip({
      person: director,
      month: '2026-12',
      applyRetention: true,
    });
    expect(retentionSlip.employeePF).toBe(inrToPaise(3000));
    expect(retentionSlip.employerPF).toBe(inrToPaise(3250));
    expect(retentionSlip.retentionHoldback).toBe(inrToPaise(4000));
    expect(retentionSlip.net).toBe(inrToPaise(73000));

    const teamPreview = previewMonthlyPayroll({
      month: '2026-12',
      people: seed.people,
      salaryChanges: [],
      bonuses: [],
      advances: [],
      applyRetention: true,
    });
    expect(teamPreview.summary.earnedGross).toBe(inrToPaise(620000));
    expect(teamPreview.summary.retentionHoldback).toBe(inrToPaise(31000));
    expect(teamPreview.summary.employeePF).toBe(inrToPaise(35100));
    expect(teamPreview.summary.net).toBe(inrToPaise(584900 - 31000));
  });

  it('tracks 12-month completion lump sum vs forfeiture on early exit', async () => {
    const db = new StudioDatabase(MAIN_DB);
    const months = [
      '2026-12',
      '2027-01',
      '2027-02',
      '2027-03',
      '2027-04',
      '2027-05',
      '2027-06',
      '2027-07',
      '2027-08',
      '2027-09',
      '2027-10',
      '2027-11',
    ];
    for (const m of months) {
      await db.generatePayrollDraft(m, {}, { applyRetention: true });
    }

    // Mark programmer 1 exited after 5 months held (still < 12 months in ledger test by using an exited clone)
    const people = await db.listPeople();
    const prog1 = people.find((p) => p.id === 'per_04')!;
    const slips = await db.listPayslips();
    const runs = await db.listPayrollRuns();

    const fiveMonthSlips = slips.filter((s) => s.person === prog1.id).slice(0, 5);
    const otherSlips = slips.filter((s) => s.person !== prog1.id);
    const adjustedPeople = people.map((p) =>
      p.id === prog1.id ? { ...p, status: 'exited' as const, exitDate: '2027-04-30' } : p,
    );

    const ledger = calculateRetentionLedger({
      people: adjustedPeople,
      payslips: [...otherSlips, ...fiveMonthSlips],
      payrollRuns: runs,
      asOfDate: '2027-11-30',
      defaultRetentionPercent: 5,
      lockMonths: 12,
    });

    const directorRow = ledger.rows.find((r) => r.person.id === 'per_01')!;
    expect(directorRow.monthsHeldFromPayslips).toBe(12);
    expect(directorRow.actualHeldFromPayslips).toBe(inrToPaise(48000));
    expect(directorRow.status).toBe('payout_ready');
    expect(directorRow.payoutDueAmount).toBe(inrToPaise(48000));

    const exitedRow = ledger.rows.find((r) => r.person.id === prog1.id)!;
    expect(exitedRow.status).toBe('forfeited');
    expect(exitedRow.forfeitedAmount).toBe(calculateMonthlyRetentionHoldback(prog1.monthlyGross, 5) * 5);
    expect(exitedRow.payoutDueAmount).toBe(0);
  });

  it('seeds milestone incentives and converts an approved incentive to a payroll bonus', async () => {
    const db = new StudioDatabase(MAIN_DB);
    const seededIncentives = await db.listIncentives();
    expect(seededIncentives).toHaveLength(13 * 3);

    const directorS1 = seededIncentives.find(
      (i) => i.person === 'per_01' && i.milestoneKey === 'stage_1_vertical_slice',
    )!;
    // Director annual gross = 80,000 * 12 = 9,60,000; 5% = 48,000
    expect(directorS1.targetAmount).toBe(inrToPaise(48000));

    const { incentive, bonus } = await db.approveIncentiveToBonus(directorS1.id);
    expect(incentive.status).toBe('approved');
    expect(bonus.amount).toBe(inrToPaise(48000));
    expect(bonus.status).toBe('approved');
    expect((await db.listBonuses()).some((b) => b.id === bonus.id)).toBe(true);
  });

  it('matches 5-year 9%/yr CTC math and PDF Stage 1-3 + Section 5 totals cleanly', async () => {
    const seed = createSeedData();
    const compPlan = calculate5YearCompensationPlan({
      people: seed.people,
      annualIncrementPercent: 9,
      healthInsuranceAnnualPerPerson: inrToPaise(12000),
      defaultRetentionPercent: 5,
    });

    const y1 = compPlan.years[0]!;
    expect(y1.grossAnnual).toBe(inrToPaise(7440000));
    expect(y1.employerPfAnnual).toBe(inrToPaise(456300));
    expect(Math.round(paiseToInr(y1.gratuityAnnual))).toBe(178846);
    expect(y1.healthInsuranceAnnual).toBe(inrToPaise(156000));
    expect(Math.round(paiseToInr(y1.totalCtcAnnual))).toBe(8231146);
    expect(y1.retentionHeldAnnual).toBe(inrToPaise(372000));

    const y5 = compPlan.years[4]!;
    expect(paiseToInr(y5.grossAnnual)).toBeGreaterThan(10_500_000);
    expect(paiseToInr(y5.grossAnnual)).toBeLessThan(10_505_000);

    // Stage 1-3 + Setup + Section 5 reconciliation
    const stageSum = seed.stages.reduce((s, st) => s + st.amount, 0);
    expect(stageSum).toBe(inrToPaise(80936000));
    expect(PDF_SETUP_SUMMARY.totalSetupWithGenerator).toBe(inrToPaise(6296496));
    expect(PDF_SETUP_SUMMARY.totalSetupWithoutGenerator).toBe(inrToPaise(5746496));
    expect(PDF_STAGE_ALLOCATIONS[0]!.gate).toContain('vertical slice');

    const section5Total = seed.settings.planExtras.section5Allowances.reduce(
      (s, a) => s + a.amount,
      0,
    );
    expect(section5Total).toBe(inrToPaise(8300000));

    // Legacy settings without planExtras migrate cleanly without crashing
    const rawDexie = new StudioDexieDB(MAIN_DB);
    const existingSettings = (await rawDexie.settings.get('default'))!;
    const { planExtras: _removed, ...legacySettings } = existingSettings as any;
    await rawDexie.settings.put(legacySettings);

    const freshGateway = new StudioDatabase(MAIN_DB);
    const migrated = await freshGateway.getSettings();
    expect(migrated.planExtras.annualIncrementPercent).toBe(9);
    expect(migrated.planExtras.officeRentDeposit).toBe(inrToPaise(540000));
  });
});
