import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  calculateAnnualGratuityProvision,
  calculatePayslip,
  previewMonthlyPayroll,
} from '../calculations/payroll';
import { calculateCashInHand, calculateMonthlyRunningCostTotal } from '../calculations/finance';
import { StudioDatabase } from '../db/studioDb';
import { formatDateDDMMMYYYY, formatINR, formatINRCompact, inrToPaise } from '../utils/format';
import { getFinancialYear } from '../utils/dates';

let dbCounter = 0;

function createTestDb(): StudioDatabase {
  dbCounter += 1;
  return new StudioDatabase(`TestStudioDB_${Date.now()}_${dbCounter}`);
}

describe('Phase 1 — Studio Control System Core', () => {
  let db: StudioDatabase;

  beforeEach(async () => {
    db = createTestDb();
    await db.ensureSeeded();
  });

  it('seeds baseline studio data with 13 people, planned assets, running costs, stages, and 0 cash in hand', async () => {
    const people = await db.listPeople();
    const assets = await db.listAssets();
    const runningCosts = await db.listRunningCosts();
    const stages = await db.listStages();
    const incomes = await db.listIncomes();
    const expenses = await db.listExpenses();
    const payslips = await db.listPayslips();

    expect(people).toHaveLength(13);
    expect(people.reduce((sum, p) => sum + p.monthlyGross, 0)).toBe(inrToPaise(665000));

    // 13 seats * 4 items (workstation, monitor, mount, peripheral) + 14 shared items = 66 assets
    expect(assets).toHaveLength(66);
    expect(assets.every((a) => a.status === 'planned')).toBe(true);

    expect(runningCosts).toHaveLength(11);
    expect(calculateMonthlyRunningCostTotal(runningCosts)).toBe(inrToPaise(402600));

    expect(stages).toHaveLength(3);
    expect(stages.reduce((sum, s) => sum + s.amount, 0)).toBe(inrToPaise(80936000));

    expect(calculateCashInHand({ incomes, expenses, payslips })).toBe(0);
  });

  it('Normal month: gross 665000, employee PF 33300, net 631700, employer PF 36075', async () => {
    const people = await db.listPeople();
    const salaryChanges = await db.listSalaryChanges();
    const bonuses = await db.listBonuses();
    const advances = await db.listAdvances();

    const { summary } = previewMonthlyPayroll({
      month: '2026-12',
      people,
      salaryChanges,
      bonuses,
      advances,
    });

    expect(summary.headcount).toBe(13);
    expect(summary.earnedGross).toBe(inrToPaise(665000));
    expect(summary.employeePF).toBe(inrToPaise(33300));
    expect(summary.professionalTax).toBe(0);
    expect(summary.net).toBe(inrToPaise(631700));
    expect(summary.employerPF).toBe(inrToPaise(36075));
  });

  it('August or January: PT 16250, net 615450', async () => {
    const people = await db.listPeople();
    const salaryChanges = await db.listSalaryChanges();
    const bonuses = await db.listBonuses();
    const advances = await db.listAdvances();

    for (const month of ['2026-08', '2027-01']) {
      // Set joinDate earlier so everyone is active in Aug 2026 as well as Jan 2027
      const activePeople = people.map((p) => ({ ...p, joinDate: '2026-04-01' }));
      const { summary } = previewMonthlyPayroll({
        month,
        people: activePeople,
        salaryChanges,
        bonuses,
        advances,
      });

      expect(summary.professionalTax).toBe(inrToPaise(16250));
      expect(summary.net).toBe(inrToPaise(615450));
    }
  });

  it('Director, normal month: net 97000. In August: 95750', async () => {
    const people = await db.listPeople();
    const director = people.find((p) => p.role === 'Game Director');
    expect(director).toBeDefined();

    const fullYearDirector = { ...director!, joinDate: '2026-04-01' };

    const normalRes = calculatePayslip({
      person: fullYearDirector,
      month: '2026-12',
    });
    expect(normalRes.net).toBe(inrToPaise(97000));

    const augRes = calculatePayslip({
      person: fullYearDirector,
      month: '2026-08',
    });
    expect(augRes.professionalTax).toBe(inrToPaise(1250));
    expect(augRes.net).toBe(inrToPaise(95750));
  });

  it('Programmer with 2 unpaid days in a 30-day month: earned 46666.67, PF 2800, net 43866.67', async () => {
    const people = await db.listPeople();
    const programmer = people.find((p) => p.role === 'Gameplay Programmer');
    expect(programmer).toBeDefined();

    const res = calculatePayslip({
      person: { ...programmer!, joinDate: '2026-04-01' },
      month: '2026-11', // November has 30 days
      unpaidDays: 2,
    });

    expect(res.daysInMonth).toBe(30);
    expect(res.earnedGross).toBe(4666667); // ₹46,666.67 in paise
    expect(res.employeePF).toBe(280000); // ₹2,800.00 in paise
    expect(res.net).toBe(4386667); // ₹43,866.67 in paise
  });

  it('Approving a raise from next month does not change earlier payslips', async () => {
    const people = await db.listPeople();
    const designer = people.find((p) => p.role === 'Game Designer')!;

    // Generate and approve December 2026 payroll
    const { run, payslips } = await db.generatePayrollDraft('2026-12');
    await db.approvePayrollRun(run.id, '2026-12-28');

    const decSlipBefore = payslips.find((p) => p.person === designer.id)!;
    expect(decSlipBefore.earnedGross).toBe(inrToPaise(40000));

    // Propose and approve a raise effective next month (2027-01-01) on 2026-12-29
    const sc = await db.proposeSalaryChange({
      person: designer.id,
      oldGross: designer.monthlyGross,
      newGross: inrToPaise(55000),
      effectiveDate: '2027-01-01',
      reason: 'Milestone raise',
      nextReviewDate: '2027-07-01',
    });
    await db.decideSalaryChange(sc.id, 'approved', '2026-12-29');

    // Verify December 2026 payslip is untouched
    const decSlipsAfter = await db.listPayslips(run.id);
    const decSlipAfter = decSlipsAfter.find((p) => p.person === designer.id)!;
    expect(decSlipAfter.earnedGross).toBe(inrToPaise(40000));
    expect(decSlipAfter.net).toBe(decSlipBefore.net);

    // Verify January 2027 draft picks up the new gross
    const janDraft = await db.generatePayrollDraft('2027-01');
    const janSlip = janDraft.payslips.find((p) => p.person === designer.id)!;
    expect(janSlip.earnedGross).toBe(inrToPaise(55000));
  });

  it('A simulator change leaves real records unchanged', async () => {
    const snapshot = await db.createReadOnlySnapshot();

    // Mutate snapshot in memory as Simulator would
    snapshot.people[0]!.monthlyGross = inrToPaise(150000);
    const rentRow = snapshot.runningCosts.find((r) => r.id === 'rc_rent')!;
    rentRow.amount = inrToPaise(350000);
    snapshot.stages[0]!.amount = inrToPaise(1000000);

    // Real DB records must remain completely unchanged
    const realPeople = await db.listPeople();
    const realRunningCosts = await db.listRunningCosts();
    const realStages = await db.listStages();

    expect(realPeople[0]!.monthlyGross).toBe(inrToPaise(100000));
    expect(realRunningCosts.find((r) => r.id === 'rc_rent')!.amount).toBe(inrToPaise(200000));
    expect(realStages[0]!.amount).toBe(inrToPaise(30470000));
  });

  it('Editing an approved payslip is blocked', async () => {
    const { run, payslips } = await db.generatePayrollDraft('2026-12');
    await db.approvePayrollRun(run.id, '2026-12-28');

    const targetSlip = payslips[0]!;
    await expect(
      db.updateDraftPayslip(targetSlip.id, { bonus: inrToPaise(5000) }),
    ).rejects.toThrow(/cannot be edited/i);

    await expect(db.deletePayslip(targetSlip.id)).rejects.toThrow(/cannot be deleted/i);

    // Instead, adjustment entry is allowed with a reason and records ChangeLog
    const adj = await db.createPayslipAdjustment({
      adjustsPayslipId: targetSlip.id,
      reason: 'Overtime correction',
      netDelta: inrToPaise(2500),
      bonusDelta: inrToPaise(2500),
      dueDate: '2027-01-05',
    });
    expect(adj.isAdjustment).toBe(true);
    expect(adj.net).toBe(inrToPaise(2500));
  });

  it('enforces deduction safety rules, paid expense immutability, and ChangeLog audit trail', async () => {
    const people = await db.listPeople();
    const director = people[0]!;

    // Deduction without reason must fail
    expect(() =>
      calculatePayslip({
        person: director,
        month: '2026-12',
        otherDeduction: { type: 'Equipment', reason: '', amount: inrToPaise(1000) },
      }),
    ).toThrow(/type and a reason/i);

    // Deduction > 50% triggers warning (1,00,000 gross -> 50% threshold = 50,000)
    const highDeduction = calculatePayslip({
      person: director,
      month: '2026-12',
      otherDeduction: { type: 'Loan', reason: 'Large recovery', amount: inrToPaise(55000) },
    });
    expect(highDeduction.warnings.some((w) => w.includes('50%'))).toBe(true);

    // Paid expense cannot be edited, only reversed with reason
    const exp = await db.createExpense({
      date: '2026-12-10',
      amount: inrToPaise(10000),
      GST: inrToPaise(1800),
      category: 'Software & Licenses',
      vendor: 'Adobe',
      paymentMethod: 'Bank Transfer',
      invoiceNo: 'INV-001',
      paidDate: '2026-12-10',
    });

    await expect(db.updateExpense(exp.id, { amount: inrToPaise(5000) })).rejects.toThrow(
      /cannot be edited/i,
    );

    const rev = await db.reverseExpense(exp.id, 'Duplicate invoice', '2026-12-11');
    expect(rev.amount).toBe(-inrToPaise(10000));
    expect(rev.GST).toBe(-inrToPaise(1800));

    const logs = await db.listChangeLogs();
    expect(logs.length).toBeGreaterThan(0);
  });

  it('formats INR, lakh/crore, DD MMM YYYY, financial year, and gratuity correctly', () => {
    expect(formatINR(inrToPaise(620000))).toBe('₹6,20,000');
    expect(formatINR(4666667)).toBe('₹46,666.67');
    expect(formatINRCompact(inrToPaise(3837781))).toBe('₹38.38 L');
    expect(formatINRCompact(inrToPaise(30470000))).toBe('₹3.05 Cr');
    expect(formatDateDDMMMYYYY('2026-12-14')).toBe('14 Dec 2026');
    expect(getFinancialYear('2026-12-14')).toBe('FY 2026-27');
    expect(getFinancialYear('2027-02-01')).toBe('FY 2026-27');

    // Gratuity provision per year = monthly basic * 15/26
    // For 80,000 gross (40,000 basic): 40000 * 15 / 26 = 23076.923 -> 2307692 paise
    expect(calculateAnnualGratuityProvision(inrToPaise(80000), 50)).toBe(2307692);
  });
});
