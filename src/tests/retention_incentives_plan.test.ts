import 'fake-indexeddb/auto';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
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
import { hydrateRuntimeVault } from '../vault/runtimeVault';
import { createSyntheticFixtureVault } from './fixtureVault';

describe('Retention holdback, milestone incentives & 5-year studio plan (Synthetic)', () => {
  const fixture = createSyntheticFixtureVault();

  beforeAll(() => {
    hydrateRuntimeVault(fixture);
  });

  beforeEach(async () => {
    hydrateRuntimeVault(fixture);
    const main = new StudioDatabase(MAIN_DB);
    await main.resetToBaseline(true);
  });

  it('deducts 5% retention after statutory PF without changing PF/PT/TDS (Director excluded)', () => {
    const seed = createSeedData();
    const director = seed.people[0]!; // 80000 gross, retentionPercent 0
    const leadProg = seed.people[1]!; // 60000 gross, retentionPercent 5

    const dirSlip = calculatePayslip({
      person: director,
      month: '2026-12',
      applyRetention: true,
    });
    expect(dirSlip.retentionHoldback).toBe(0);
    expect(dirSlip.net).toBe(inrToPaise(77000));

    const baselineLead = calculatePayslip({
      person: leadProg,
      month: '2026-12',
      applyRetention: false,
    });
    expect(baselineLead.retentionHoldback).toBe(0);
    expect(baselineLead.employeePF).toBe(inrToPaise(3000));
    expect(baselineLead.net).toBe(inrToPaise(57000));

    const retentionLead = calculatePayslip({
      person: leadProg,
      month: '2026-12',
      applyRetention: true,
    });
    expect(retentionLead.employeePF).toBe(inrToPaise(3000));
    expect(retentionLead.employerPF).toBe(inrToPaise(3250));
    expect(retentionLead.retentionHoldback).toBe(inrToPaise(3000));
    expect(retentionLead.net).toBe(inrToPaise(54000));

    const teamPreview = previewMonthlyPayroll({
      month: '2026-12',
      people: seed.people,
      salaryChanges: [],
      bonuses: [],
      advances: [],
      applyRetention: true,
    });
    expect(teamPreview.summary.earnedGross).toBe(inrToPaise(471000));
    expect(teamPreview.summary.retentionHoldback).toBe(inrToPaise(19550)); // 5% of 391000
    expect(teamPreview.summary.employeePF).toBe(inrToPaise(25560));
    expect(teamPreview.summary.net).toBe(inrToPaise(445440 - 19550));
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

    const leadRow = ledger.rows.find((r) => r.person.id === 'per_02')!;
    expect(leadRow.monthsHeldFromPayslips).toBe(12);
    expect(leadRow.actualHeldFromPayslips).toBe(inrToPaise(36000)); // 3000 * 12
    expect(leadRow.status).toBe('payout_ready');
    expect(leadRow.payoutDueAmount).toBe(inrToPaise(36000));

    const exitedRow = ledger.rows.find((r) => r.person.id === prog1.id)!;
    expect(exitedRow.status).toBe('forfeited');
    expect(exitedRow.forfeitedAmount).toBe(calculateMonthlyRetentionHoldback(prog1.monthlyGross, 5) * 5);
    expect(exitedRow.payoutDueAmount).toBe(0);
  });

  it('seeds milestone incentives and converts an approved incentive to a payroll bonus', async () => {
    const db = new StudioDatabase(MAIN_DB);
    const seededIncentives = await db.listIncentives();
    expect(seededIncentives).toHaveLength(10 * 3);

    const directorS1 = seededIncentives.find(
      (i) => i.person === 'per_01' && i.milestoneKey === 'stage_1_vertical_slice',
    )!;
    // Director annual gross = 80000 * 12 = 960000; 5% = 48000
    expect(directorS1.targetAmount).toBe(inrToPaise(48000));

    const { incentive, bonus } = await db.approveIncentiveToBonus(directorS1.id);
    expect(incentive.status).toBe('approved');
    expect(bonus.amount).toBe(inrToPaise(48000));
    expect(bonus.status).toBe('approved');
    expect((await db.listBonuses()).some((b) => b.id === bonus.id)).toBe(true);
  });

  it('matches 5-year 9%/yr CTC math and Stage 1-3 totals cleanly', async () => {
    const seed = createSeedData();
    const compPlan = calculate5YearCompensationPlan({
      people: seed.people,
      annualIncrementPercent: 9,
      healthInsuranceAnnualPerPerson: inrToPaise(15000),
      defaultRetentionPercent: 5,
    });

    const y1 = compPlan.years[0]!;
    expect(y1.grossAnnual).toBe(inrToPaise(471000 * 12));
    expect(y1.employerPfAnnual).toBe(inrToPaise(27690 * 12));
    expect(y1.healthInsuranceAnnual).toBe(inrToPaise(15000 * 10));
    expect(y1.retentionHeldAnnual).toBe(inrToPaise(19550 * 12));

    const y5 = compPlan.years[4]!;
    expect(paiseToInr(y5.grossAnnual)).toBeGreaterThan(paiseToInr(y1.grossAnnual) * 1.4);

    const stageSum = seed.stages.reduce((s, st) => s + st.amount, 0);
    expect(stageSum).toBe(inrToPaise(30000000));
    expect(PDF_SETUP_SUMMARY.totalSetupWithGenerator).toBe(fixture.pdfSetupSummary.totalSetupWithGenerator);
    expect(PDF_STAGE_ALLOCATIONS[0]!.gate).toContain('vertical slice');

    const section5Total = seed.settings.planExtras.section5Allowances.reduce(
      (s, a) => s + a.amount,
      0,
    );
    expect(section5Total).toBe(inrToPaise(2500000));

    const rawDexie = new StudioDexieDB(MAIN_DB);
    const existingSettings = (await rawDexie.settings.get('default'))!;
    const { planExtras: _removed, ...legacySettings } = existingSettings as any;
    await rawDexie.settings.put(legacySettings);

    const freshGateway = new StudioDatabase(MAIN_DB);
    const migrated = await freshGateway.getSettings();
    expect(migrated.planExtras.annualIncrementPercent).toBe(9);
    expect(migrated.planExtras.officeRentDeposit).toBe(
      inrToPaise(fixture.planDefaults.officeRentDepositInr),
    );
  });
});
