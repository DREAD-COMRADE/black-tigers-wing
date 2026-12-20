import { useMemo, useState } from 'react';
import { ConfirmDialog } from './ConfirmDialog';
import { Modal } from './Modal';
import { ReadOnlyField } from './ReadOnlyField';
import { useTheme } from './ThemeContext';
import {
  calculateMonthlyRetentionHoldback,
  calculatePayslip,
  calculateRetentionLedger,
} from '../calculations/payroll';
import { studioDb } from '../db/studioDb';
import type { Bonus, PayrollRun, Payslip, Person, StudioSettings } from '../types/models';
import { exportCsvFile } from '../utils/csv';
import { formatINR, formatINRCompact, inrToPaise, paiseToInr } from '../utils/format';

interface RetentionPanelProps {
  people: Person[];
  payslips: Payslip[];
  payrollRuns: PayrollRun[];
  bonuses: Bonus[];
  settings: StudioSettings;
  selectedMonth: string;
  onRefresh: () => void;
}

const STATUS_LABELS: Record<string, string> = {
  accruing: 'Accruing',
  payout_ready: 'Payout Ready (12m)',
  paid_out: 'Paid Out',
  forfeited: 'Forfeited (Early Exit)',
  disabled: 'Exempt (0%)',
};

export function RetentionPanel({
  people,
  payslips,
  payrollRuns,
  bonuses,
  settings,
  selectedMonth,
  onRefresh,
}: RetentionPanelProps) {
  const t = useTheme();
  const planExtras = settings.planExtras;
  const asOfDate = `${selectedMonth}-28`;

  const [editingPolicy, setEditingPolicy] = useState(false);
  const [policyPct, setPolicyPct] = useState(String(planExtras.defaultRetentionPercent));
  const [policyMonths, setPolicyMonths] = useState(String(planExtras.retentionLockMonths));

  const [calcGrossInr, setCalcGrossInr] = useState('80000');
  const [calcPct, setCalcPct] = useState(String(planExtras.defaultRetentionPercent));
  const [calcMonths, setCalcMonths] = useState('12');
  const [calcExitedEarly, setCalcExitedEarly] = useState(false);

  const [editPerson, setEditPerson] = useState<Person | null>(null);
  const [personRetPct, setPersonRetPct] = useState('5');
  const [confirmReleasePerson, setConfirmReleasePerson] = useState<{
    person: Person;
    amount: number;
  } | null>(null);
  const [error, setError] = useState('');

  const ledger = useMemo(
    () =>
      calculateRetentionLedger({
        people,
        payslips,
        payrollRuns,
        bonuses,
        rates: settings.rates,
        asOfDate,
        defaultRetentionPercent: planExtras.defaultRetentionPercent,
        lockMonths: planExtras.retentionLockMonths,
      }),
    [people, payslips, payrollRuns, bonuses, settings.rates, asOfDate, planExtras],
  );

  const whatIf = useMemo(() => {
    const grossPaise = inrToPaise(Number(calcGrossInr || 0));
    const pct = Math.max(0, Math.min(50, Number(calcPct || 0)));
    const months = Math.max(0, Math.min(60, Number(calcMonths || 0)));
    const lock = planExtras.retentionLockMonths;

    const slipSample = calculatePayslip({
      person: {
        id: 'sim',
        monthlyGross: grossPaise,
        basicPercent: settings.rates.defaultBasicPercent,
        tdsMonthly: 0,
        joinDate: '2026-01-01',
        exitDate: null,
        status: 'active',
        retentionPercent: pct,
      },
      month: selectedMonth,
      rates: settings.rates,
      applyRetention: pct > 0,
      retentionPercentOverride: pct,
    });

    const monthlyCut = calculateMonthlyRetentionHoldback(grossPaise, pct);
    const totalHeldForMonths = monthlyCut * months;
    const completedLock = !calcExitedEarly && months >= lock;
    const payoutAmount = completedLock ? totalHeldForMonths : 0;
    const forfeitedAmount = calcExitedEarly && months < lock ? totalHeldForMonths : 0;

    return {
      grossPaise,
      monthlyCut,
      empPf: slipSample.employeePF,
      takeHomeAfterCut: slipSample.net,
      totalHeldForMonths,
      payoutAmount,
      forfeitedAmount,
      lock,
    };
  }, [calcGrossInr, calcPct, calcMonths, calcExitedEarly, planExtras.retentionLockMonths, settings.rates, selectedMonth]);

  async function handleSavePolicy(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await studioDb.updateSettings({
        planExtras: {
          ...planExtras,
          defaultRetentionPercent: Math.max(0, Math.min(50, Number(policyPct || 0))),
          retentionLockMonths: Math.max(1, Math.min(60, Math.round(Number(policyMonths || 12)))),
        },
      });
      setEditingPolicy(false);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save retention policy.');
    }
  }

  async function handleSavePersonPct(e: React.FormEvent) {
    e.preventDefault();
    if (!editPerson) return;
    setError('');
    try {
      await studioDb.updatePerson(editPerson.id, {
        retentionPercent: Math.max(0, Math.min(50, Number(personRetPct || 0))),
      });
      setEditPerson(null);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update employee retention rate.');
    }
  }

  async function handleReleaseLumpSum() {
    if (!confirmReleasePerson) return;
    const { person, amount } = confirmReleasePerson;
    setConfirmReleasePerson(null);
    setError('');
    try {
      await studioDb.createBonus({
        person: person.id,
        amount,
        trigger: `12-Month Retention Lump Sum Release (${person.retentionPercent ?? planExtras.defaultRetentionPercent}% holdback)`,
        payMonth: selectedMonth,
        status: 'approved',
        notes: 'Completed 12-month retention lock period; add to monthly payroll.',
      });
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to schedule retention payout.');
    }
  }

  function handleExportCsv() {
    exportCsvFile(
      `retention-tracker-${selectedMonth}.csv`,
      [
        'Code',
        'Name',
        'Status',
        'Monthly Gross',
        'Retention %',
        'Monthly Cut',
        'Take-Home After Cut & PF',
        'Months Held (Payslips)',
        'Actual Held (Ledger)',
        '12m Lump Sum',
        'Forfeited',
        'Retention Status',
      ],
      ledger.rows.map((r) => [
        r.person.employeeCode,
        r.person.name,
        r.person.status,
        paiseToInr(r.person.monthlyGross),
        r.retentionPercent,
        paiseToInr(r.monthlyRetentionAmount),
        paiseToInr(r.projectedMonthlyNetWithRetention),
        r.monthsHeldFromPayslips,
        paiseToInr(r.actualHeldFromPayslips),
        paiseToInr(r.projected12MonthTotal),
        paiseToInr(r.forfeitedAmount),
        STATUS_LABELS[r.status] ?? r.status,
      ]),
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className={t.card}>
          <p className={`text-xs uppercase tracking-wider ${t.muted}`}>Monthly Retention Cut</p>
          <p className="text-xl font-semibold font-mono mt-1">
            {formatINR(ledger.totalMonthlyHoldback)}
          </p>
          <p className={`text-[11px] mt-0.5 ${t.muted}`}>
            Held monthly across active team
          </p>
        </div>
        <div className={t.card}>
          <p className={`text-xs uppercase tracking-wider ${t.muted}`}>
            12-Month Retention Pool
          </p>
          <p className="text-xl font-semibold font-mono mt-1">
            {formatINRCompact(ledger.totalProjected12MonthPool)}
          </p>
          <p className={`text-[11px] mt-0.5 ${t.muted}`}>
            {formatINR(ledger.totalProjected12MonthPool)} annual lump sum
          </p>
        </div>
        <div className={t.card}>
          <p className={`text-xs uppercase tracking-wider ${t.muted}`}>Held in Payroll Ledger</p>
          <p className="text-xl font-semibold font-mono mt-1">
            {formatINR(ledger.totalActualHeldFromPayslips)}
          </p>
          <p className={`text-[11px] mt-0.5 ${t.muted}`}>
            From generated payslips to date
          </p>
        </div>
        <div className={t.card}>
          <p className={`text-xs uppercase tracking-wider ${t.muted}`}>
            Payout Ready / Forfeited
          </p>
          <p className="text-xl font-semibold font-mono mt-1">
            {formatINR(ledger.totalPayoutReady)}
          </p>
          <p className={`text-[11px] mt-0.5 ${t.muted}`}>
            Forfeited on early exit: {formatINR(ledger.totalForfeited)}
          </p>
        </div>
      </div>

      {/* Policy Card (Read-Only -> Edit) */}
      <div className={`border rounded p-4 ${t.surface} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold">12-Month Retention Holdback Rule</h4>
            <p className={`text-xs ${t.muted}`}>
              Held monthly from net pay after statutory PF/PT/TDS. Paid as a lump sum upon completing lock period; forfeited if exited early.
            </p>
          </div>
          <div className="flex gap-2">
            {!editingPolicy ? (
              <button
                type="button"
                onClick={() => {
                  setPolicyPct(String(planExtras.defaultRetentionPercent));
                  setPolicyMonths(String(planExtras.retentionLockMonths));
                  setEditingPolicy(true);
                }}
                className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
              >
                Edit Policy
              </button>
            ) : null}
            <button
              type="button"
              onClick={handleExportCsv}
              className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
            >
              Export CSV
            </button>
          </div>
        </div>

        {editingPolicy ? (
          <form onSubmit={handleSavePolicy} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end text-xs">
            <div>
              <label className="block font-medium mb-1">Default Retention Cut (% of Gross)</label>
              <input
                type="number"
                min={0}
                max={50}
                step="0.5"
                value={policyPct}
                onChange={(e) => setPolicyPct(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Lock Period (Months)</label>
              <input
                type="number"
                min={1}
                max={60}
                value={policyMonths}
                onChange={(e) => setPolicyMonths(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setEditingPolicy(false)}
                className={`px-3 py-1.5 rounded ${t.btnSecondary} cursor-pointer`}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`px-3 py-1.5 rounded ${t.btnPrimary} cursor-pointer`}
              >
                Save Policy
              </button>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <ReadOnlyField
              label="Studio Retention Rate"
              value={`${planExtras.defaultRetentionPercent}% of Monthly Gross`}
              mono
            />
            <ReadOnlyField
              label="Vesting / Lock Period"
              value={`${planExtras.retentionLockMonths} completed months`}
              mono
            />
            <ReadOnlyField
              label="PF & Early Exit Treatment"
              value="PF on full basic; balance forfeited if exited early"
            />
          </div>
        )}
      </div>

      {/* Interactive Calculator */}
      <div className={`border rounded p-4 ${t.surface} space-y-3`}>
        <h4 className="text-sm font-semibold">Retention Pay-Cut & Payout Calculator</h4>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block font-medium mb-1">Monthly Gross (₹)</label>
            <input
              type="number"
              min={0}
              value={calcGrossInr}
              onChange={(e) => setCalcGrossInr(e.target.value)}
              className={`w-full px-3 py-1.5 rounded ${t.input}`}
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Retention Cut (%)</label>
            <input
              type="number"
              min={0}
              max={50}
              step="0.5"
              value={calcPct}
              onChange={(e) => setCalcPct(e.target.value)}
              className={`w-full px-3 py-1.5 rounded ${t.input}`}
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Months Completed</label>
            <input
              type="number"
              min={0}
              max={60}
              value={calcMonths}
              onChange={(e) => setCalcMonths(e.target.value)}
              className={`w-full px-3 py-1.5 rounded ${t.input}`}
            />
          </div>
          <div className="flex items-end pb-1.5">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={calcExitedEarly}
                onChange={(e) => setCalcExitedEarly(e.target.checked)}
              />
              <span>Employee exited before {whatIf.lock}m</span>
            </label>
          </div>
        </div>

        <div className={`grid grid-cols-2 lg:grid-cols-5 gap-3 p-3 rounded border ${t.surfaceMuted} text-xs`}>
          <div>
            <p className={t.muted}>Monthly Cut ({calcPct || 0}%)</p>
            <p className="font-mono font-semibold text-sm">{formatINR(whatIf.monthlyCut)}</p>
          </div>
          <div>
            <p className={t.muted}>Employee PF (Full Basic)</p>
            <p className="font-mono font-semibold text-sm">{formatINR(whatIf.empPf)}</p>
          </div>
          <div>
            <p className={t.muted}>Monthly Take-Home Issued</p>
            <p className="font-mono font-semibold text-sm">{formatINR(whatIf.takeHomeAfterCut)}</p>
          </div>
          <div>
            <p className={t.muted}>Held Over {calcMonths || 0} Months</p>
            <p className="font-mono font-semibold text-sm">{formatINR(whatIf.totalHeldForMonths)}</p>
          </div>
          <div>
            <p className={t.muted}>
              {calcExitedEarly && Number(calcMonths || 0) < whatIf.lock
                ? 'Forfeited Back to Studio'
                : 'Lump Sum Issued to Employee'}
            </p>
            <p className="font-mono font-semibold text-sm">
              {calcExitedEarly && Number(calcMonths || 0) < whatIf.lock
                ? formatINR(whatIf.forfeitedAmount)
                : formatINR(whatIf.payoutAmount)}
            </p>
          </div>
        </div>
      </div>

      {error && <div className={`p-3 border rounded ${t.surface} text-xs underline`}>{error}</div>}

      {/* Per-Person Retention Table */}
      <div className={`border rounded ${t.surface} overflow-x-auto`}>
        <table className="w-full text-xs">
          <thead>
            <tr className={t.tableHeader}>
              <th className="py-2.5 px-3 text-left">Employee</th>
              <th className="py-2.5 px-3 text-right">Monthly Gross</th>
              <th className="py-2.5 px-3 text-right">Cut %</th>
              <th className="py-2.5 px-3 text-right">Monthly Cut</th>
              <th className="py-2.5 px-3 text-right">Net Issued / mo</th>
              <th className="py-2.5 px-3 text-right">Months Held</th>
              <th className="py-2.5 px-3 text-right">Actual Held</th>
              <th className="py-2.5 px-3 text-right">12m Lump Sum</th>
              <th className="py-2.5 px-3 text-left">Status</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {ledger.rows.map((r) => (
              <tr key={r.person.id} className={`border-b ${t.border} last:border-b-0`}>
                <td className="py-2.5 px-3">
                  <p className="font-medium">{r.person.name}</p>
                  <p className={`text-[11px] font-mono ${t.muted}`}>{r.person.employeeCode}</p>
                </td>
                <td className="py-2.5 px-3 text-right font-mono">
                  {formatINR(r.person.monthlyGross)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono">{r.retentionPercent}%</td>
                <td className="py-2.5 px-3 text-right font-mono">
                  {formatINR(r.monthlyRetentionAmount)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono">
                  {formatINR(r.projectedMonthlyNetWithRetention)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono">
                  {r.monthsHeldFromPayslips}/{ledger.lockMonths}
                </td>
                <td className="py-2.5 px-3 text-right font-mono">
                  {formatINR(r.actualHeldFromPayslips)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono font-semibold">
                  {formatINR(r.projected12MonthTotal)}
                </td>
                <td className="py-2.5 px-3">
                  <span className={`px-2 py-0.5 rounded ${t.badge}`}>
                    {STATUS_LABELS[r.status] ?? r.status}
                  </span>
                </td>
                <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditPerson(r.person);
                      setPersonRetPct(String(r.retentionPercent));
                    }}
                    className={`px-2 py-1 rounded ${t.btnSecondary} cursor-pointer`}
                  >
                    Edit %
                  </button>
                  {r.status === 'payout_ready' && r.payoutDueAmount > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmReleasePerson({
                          person: r.person,
                          amount: r.payoutDueAmount,
                        })
                      }
                      className={`px-2 py-1 rounded ${t.btnPrimary} cursor-pointer`}
                    >
                      Release Lump Sum
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Edit Person Retention % Modal */}
      <Modal
        open={Boolean(editPerson)}
        title={`Retention % — ${editPerson?.name ?? ''}`}
        subtitle="Set to 0% to exempt this person from the 12-month retention holdback."
        onClose={() => setEditPerson(null)}
      >
        <form onSubmit={handleSavePersonPct} className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-medium mb-1">Retention Cut (% of Monthly Gross)</label>
            <input
              type="number"
              min={0}
              max={50}
              step="0.5"
              value={personRetPct}
              onChange={(e) => setPersonRetPct(e.target.value)}
              className={`w-full px-3 py-1.5 rounded ${t.input}`}
              required
            />
          </div>
          {editPerson && (
            <p className={`text-xs ${t.muted}`}>
              Monthly Cut:{' '}
              <span className="font-mono font-semibold">
                {formatINR(
                  calculateMonthlyRetentionHoldback(
                    editPerson.monthlyGross,
                    Number(personRetPct || 0),
                  ),
                )}
              </span>{' '}
              · 12m Lump Sum:{' '}
              <span className="font-mono font-semibold">
                {formatINR(
                  calculateMonthlyRetentionHoldback(
                    editPerson.monthlyGross,
                    Number(personRetPct || 0),
                  ) * ledger.lockMonths,
                )}
              </span>
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditPerson(null)}
              className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-4 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
            >
              Save
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmReleasePerson)}
        title="Release 12-Month Retention Lump Sum?"
        message={
          confirmReleasePerson
            ? `This will add an approved bonus of ${formatINR(confirmReleasePerson.amount)} for ${confirmReleasePerson.person.name} into ${selectedMonth} payroll.`
            : ''
        }
        confirmLabel="Approve Payout Bonus"
        onCancel={() => setConfirmReleasePerson(null)}
        onConfirm={() => void handleReleaseLumpSum()}
      />
    </div>
  );
}
