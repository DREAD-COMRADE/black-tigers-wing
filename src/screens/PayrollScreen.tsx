import { useMemo, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Modal } from '../components/Modal';
import { PayslipModal } from '../components/PayslipModal';
import { ReadOnlyField } from '../components/ReadOnlyField';
import { useTheme } from '../components/ThemeContext';
import { previewMonthlyPayroll } from '../calculations/payroll';
import { studioDb } from '../db/studioDb';
import type {
  Advance,
  Bonus,
  PayrollRun,
  Payslip,
  Person,
  SalaryChange,
  StudioSettings,
} from '../types/models';
import { exportCsvFile } from '../utils/csv';
import { notify } from '../utils/feedback';
import {
  formatDateDDMMMYYYY,
  formatINR,
  formatMonthMMMYYYY,
  inrToPaise,
  paiseToInr,
} from '../utils/format';
import { useBeforeUnloadWarning } from '../utils/useUnsavedChanges';

interface PayrollScreenProps {
  selectedMonth: string;
  onMonthChange: (month: string) => void;
  people: Person[];
  payrollRuns: PayrollRun[];
  payslips: Payslip[];
  salaryChanges: SalaryChange[];
  bonuses: Bonus[];
  advances: Advance[];
  settings: StudioSettings;
  onRefresh: () => void;
}

export function PayrollScreen({
  selectedMonth,
  onMonthChange,
  people,
  payrollRuns,
  payslips,
  salaryChanges,
  bonuses,
  advances,
  settings,
  onRefresh,
}: PayrollScreenProps) {
  const t = useTheme();
  const [error, setError] = useState('');
  const [selectedSlip, setSelectedSlip] = useState<Payslip | null>(null);
  const [isEditingSlip, setIsEditingSlip] = useState(false);
  const [unpaidDaysInput, setUnpaidDaysInput] = useState('0');
  const [bonusInput, setBonusInput] = useState('0');
  const [tdsInput, setTdsInput] = useState('0');
  const [advInput, setAdvInput] = useState('0');
  const [dedType, setDedType] = useState('');
  const [dedReason, setDedReason] = useState('');
  const [dedAmount, setDedAmount] = useState('0');
  const [pendingDiscard, setPendingDiscard] = useState<(() => void) | null>(null);
  const [confirmApproveRun, setConfirmApproveRun] = useState(false);

  const [showPayModal, setShowPayModal] = useState(false);
  const [paidDate, setPaidDate] = useState(new Date().toISOString().slice(0, 10));
  const [paymentRef, setPaymentRef] = useState('');

  const [adjTarget, setAdjTarget] = useState<Payslip | null>(null);
  const [adjReason, setAdjReason] = useState('');
  const [adjNetInr, setAdjNetInr] = useState('0');
  const [applyRetention, setApplyRetention] = useState(true);

  const [pdfSlip, setPdfSlip] = useState<Payslip | null>(null);

  const personById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  const activeRun = useMemo(
    () =>
      payrollRuns.find((r) => r.month === selectedMonth && !r.archived) ?? null,
    [payrollRuns, selectedMonth],
  );

  const runPayslips = useMemo(
    () => (activeRun ? payslips.filter((p) => p.run === activeRun.id && !p.archived) : []),
    [activeRun, payslips],
  );

  const preview = useMemo(
    () =>
      previewMonthlyPayroll({
        month: selectedMonth,
        people,
        salaryChanges,
        bonuses,
        advances,
        rates: settings.rates,
        applyRetention,
      }),
    [selectedMonth, people, salaryChanges, bonuses, advances, settings.rates, applyRetention],
  );

  async function handleGenerateDraft() {
    setError('');
    try {
      await studioDb.generatePayrollDraft(selectedMonth, {}, { applyRetention });
      notify.success('Payroll draft generated', formatMonthMMMYYYY(selectedMonth));
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate payroll draft.');
    }
  }

  async function handleApproveRun() {
    if (!activeRun) return;
    setError('');
    try {
      await studioDb.approvePayrollRun(activeRun.id);
      notify.success('Payroll run approved', formatMonthMMMYYYY(selectedMonth));
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to approve payroll.');
    }
  }

  async function handleMarkPaid(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRun) return;
    setError('');
    try {
      await studioDb.markPayrollRunPaid(activeRun.id, paidDate, paymentRef);
      setShowPayModal(false);
      setPaymentRef('');
      notify.success('Payroll marked paid', formatMonthMMMYYYY(selectedMonth));
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to mark payroll paid.');
    }
  }

  const isDirty = Boolean(
    isEditingSlip &&
      selectedSlip &&
      (Number(unpaidDaysInput || 0) !== selectedSlip.unpaidDays ||
        inrToPaise(Number(bonusInput || 0)) !== selectedSlip.bonus ||
        inrToPaise(Number(tdsInput || 0)) !== selectedSlip.TDS ||
        inrToPaise(Number(advInput || 0)) !== selectedSlip.advanceRecovery ||
        dedType.trim() !== (selectedSlip.otherDeduction?.type ?? '') ||
        dedReason.trim() !== (selectedSlip.otherDeduction?.reason ?? '') ||
        inrToPaise(Number(dedAmount || 0)) !== (selectedSlip.otherDeduction?.amount ?? 0)),
  );

  useBeforeUnloadWarning(isDirty);

  function guardUnsaved(action: () => void) {
    if (isDirty) {
      setPendingDiscard(() => action);
    } else {
      action();
    }
  }

  function openViewSlip(slip: Payslip) {
    setSelectedSlip(slip);
    setIsEditingSlip(false);
    setUnpaidDaysInput(String(slip.unpaidDays));
    setBonusInput(String(paiseToInr(slip.bonus)));
    setTdsInput(String(paiseToInr(slip.TDS)));
    setAdvInput(String(paiseToInr(slip.advanceRecovery)));
    setDedType(slip.otherDeduction?.type ?? '');
    setDedReason(slip.otherDeduction?.reason ?? '');
    setDedAmount(String(paiseToInr(slip.otherDeduction?.amount ?? 0)));
    setError('');
  }

  async function handleSaveSlipEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSlip) return;
    setError('');
    try {
      const otherAmt = inrToPaise(Number(dedAmount || 0));
      await studioDb.updateDraftPayslip(selectedSlip.id, {
        unpaidDays: Number(unpaidDaysInput || 0),
        bonus: inrToPaise(Number(bonusInput || 0)),
        TDS: inrToPaise(Number(tdsInput || 0)),
        advanceRecovery: inrToPaise(Number(advInput || 0)),
        otherDeduction:
          otherAmt !== 0
            ? { type: dedType.trim(), reason: dedReason.trim(), amount: otherAmt }
            : null,
      });
      setIsEditingSlip(false);
      setSelectedSlip(null);
      notify.success('Payslip updated');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update payslip.');
    }
  }

  async function handleSaveAdjustment(e: React.FormEvent) {
    e.preventDefault();
    if (!adjTarget) return;
    setError('');
    try {
      await studioDb.createPayslipAdjustment({
        adjustsPayslipId: adjTarget.id,
        reason: adjReason,
        netDelta: inrToPaise(Number(adjNetInr || 0)),
        dueDate: new Date().toISOString().slice(0, 10),
      });
      setAdjTarget(null);
      setAdjReason('');
      setAdjNetInr('0');
      notify.success('Adjustment added');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create adjustment.');
    }
  }

  function handleExportCsv() {
    const rows = runPayslips.map((ps) => {
      const p = personById.get(ps.person);
      return [
        p?.name ?? ps.person,
        paiseToInr(ps.earnedGross),
        paiseToInr(ps.bonus),
        paiseToInr(ps.employeePF),
        paiseToInr(ps.employerPF),
        paiseToInr(ps.professionalTax),
        paiseToInr(ps.TDS),
        ps.unpaidDays,
        paiseToInr(ps.unpaidAmount),
        paiseToInr(ps.advanceRecovery),
        paiseToInr(ps.otherDeduction?.amount ?? 0),
        paiseToInr(ps.retentionHoldback ?? 0),
        paiseToInr(ps.net),
        ps.dueDate,
        ps.paidDate ?? 'Unpaid',
        ps.paymentRef ?? '',
      ];
    });
    exportCsvFile(
      `payroll-${selectedMonth}.csv`,
      [
        'Name',
        'Earned Gross',
        'Bonus',
        'Employee PF',
        'Employer PF',
        'PT',
        'TDS',
        'Unpaid Days',
        'Unpaid Leave ₹',
        'Advance Recovery',
        'Other Deduction',
        'Retention Holdback',
        'Net',
        'Due Date',
        'Paid Date',
        'Payment Ref',
      ],
      rows,
    );
  }

  const totalNet = activeRun
    ? runPayslips.reduce((s, p) => s + p.net, 0)
    : preview.summary.net;
  const totalEmpPf = activeRun
    ? runPayslips.reduce((s, p) => s + p.employeePF, 0)
    : preview.summary.employeePF;
  const totalErPf = activeRun
    ? runPayslips.reduce((s, p) => s + p.employerPF, 0)
    : preview.summary.employerPF;
  const totalPt = activeRun
    ? runPayslips.reduce((s, p) => s + p.professionalTax, 0)
    : preview.summary.professionalTax;
  const totalRetention = activeRun
    ? runPayslips.reduce((s, p) => s + (p.retentionHoldback ?? 0), 0)
    : preview.summary.retentionHoldback;

  return (
    <div className="space-y-4">
      <div className={`border rounded p-4 ${t.surface} flex flex-wrap items-center justify-between gap-3`}>
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className={`block text-xs ${t.muted}`}>Payroll Month</label>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => onMonthChange(e.target.value)}
              className={`px-2.5 py-1.5 text-sm rounded ${t.input}`}
            />
          </div>
          <div>
            <p className={`text-xs ${t.muted}`}>Run Status</p>
            <div className="flex flex-wrap items-center gap-2 mt-0.5">
              <span
                className={`px-2.5 py-1 text-xs ${
                  activeRun?.status === 'paid'
                    ? t.badgeSuccess
                    : activeRun?.status === 'approved'
                      ? t.badgeInfo
                      : activeRun?.status === 'draft'
                        ? t.badgeWarning
                        : t.badge
                }`}
              >
                {activeRun ? activeRun.status.toUpperCase() : 'NOT GENERATED (PREVIEW)'}
              </span>
              {activeRun && (activeRun.status === 'approved' || activeRun.status === 'paid') && (
                <span className={`text-xs ${t.muted}`}>
                  Locked ({activeRun.approvedOn ? `approved ${formatDateDDMMMYYYY(activeRun.approvedOn)}` : activeRun.status}) — edits disabled; use Adjust for corrections.
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(!activeRun || activeRun.status === 'draft') && (
            <>
              <label className="flex items-center gap-1.5 text-xs cursor-pointer mr-1">
                <input
                  type="checkbox"
                  checked={applyRetention}
                  onChange={(e) => setApplyRetention(e.target.checked)}
                />
                <span>5% Retention Cut (12m holdback)</span>
              </label>
              <button
                type="button"
                onClick={handleGenerateDraft}
                className={`px-3 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
              >
                {activeRun ? 'Regenerate Draft' : 'Generate Draft'}
              </button>
            </>
          )}
          {activeRun?.status === 'draft' && (
            <button
              type="button"
              onClick={() => setConfirmApproveRun(true)}
              className={`px-3 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
            >
              Approve & Lock Run
            </button>
          )}
          {activeRun?.status === 'approved' && (
            <button
              type="button"
              onClick={() => setShowPayModal(true)}
              className={`px-3 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
            >
              Mark Paid with Reference
            </button>
          )}
          {activeRun && (
            <button
              type="button"
              onClick={handleExportCsv}
              className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
            >
              Export CSV
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className={`p-3 border rounded ${t.surface} text-xs font-medium underline`}>
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className={`p-3.5 border rounded ${t.surface}`}>
          <p className={`text-xs ${t.muted}`}>Total Net Payable</p>
          <p className="text-xl font-semibold font-mono mt-0.5">{formatINR(totalNet)}</p>
        </div>
        <div className={`p-3.5 border rounded ${t.surface}`}>
          <p className={`text-xs ${t.muted}`}>Retention Held (12m Lock)</p>
          <p className="text-xl font-semibold font-mono mt-0.5">{formatINR(totalRetention)}</p>
        </div>
        <div className={`p-3.5 border rounded ${t.surface}`}>
          <p className={`text-xs ${t.muted}`}>Employee PF (12%)</p>
          <p className="text-xl font-semibold font-mono mt-0.5">{formatINR(totalEmpPf)}</p>
        </div>
        <div className={`p-3.5 border rounded ${t.surface}`}>
          <p className={`text-xs ${t.muted}`}>Employer PF & Charges (13%)</p>
          <p className="text-xl font-semibold font-mono mt-0.5">{formatINR(totalErPf)}</p>
        </div>
        <div className={`p-3.5 border rounded ${t.surface}`}>
          <p className={`text-xs ${t.muted}`}>Professional Tax (Aug/Jan)</p>
          <p className="text-xl font-semibold font-mono mt-0.5">{formatINR(totalPt)}</p>
        </div>
      </div>

      <div className={`border rounded ${t.surface} overflow-x-auto`}>
        <table className="w-full text-xs">
          <thead>
            <tr className={t.tableHeader}>
              <th className="py-2.5 px-3 text-left">Name</th>
              <th className="py-2.5 px-3 text-right">Gross</th>
              <th className="py-2.5 px-3 text-right">Bonus</th>
              <th className="py-2.5 px-3 text-right">PF</th>
              <th className="py-2.5 px-3 text-right">PT</th>
              <th className="py-2.5 px-3 text-right">TDS</th>
              <th className="py-2.5 px-3 text-right">Unpaid</th>
              <th className="py-2.5 px-3 text-right">Advance</th>
              <th className="py-2.5 px-3 text-right">Other</th>
              <th className="py-2.5 px-3 text-right">Retention</th>
              <th className="py-2.5 px-3 text-right">Net</th>
              <th className="py-2.5 px-3 text-left">Due</th>
              <th className="py-2.5 px-3 text-left">Paid</th>
              {activeRun && <th className="py-2.5 px-3 text-right">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {activeRun
              ? runPayslips.map((ps) => {
                  const person = personById.get(ps.person);
                  const totalDed =
                    ps.employeePF +
                    ps.professionalTax +
                    ps.TDS +
                    ps.advanceRecovery +
                    (ps.otherDeduction?.amount ?? 0) +
                    (ps.retentionHoldback ?? 0);
                  const overHalf = ps.earnedGross + ps.bonus > 0 && totalDed > (ps.earnedGross + ps.bonus) * 0.5;
                  return (
                    <tr
                      key={ps.id}
                      onClick={() => openViewSlip(ps)}
                      className={`border-b ${t.border} last:border-b-0 cursor-pointer hover:opacity-85`}
                    >
                      <td className="py-2.5 px-3">
                        <p className="font-medium">{person?.name ?? ps.person}</p>
                        {ps.isAdjustment && (
                          <span className={`text-[10px] px-1.5 py-0.5 rounded ${t.badge}`}>
                            ADJ: {ps.adjustmentReason}
                          </span>
                        )}
                        {overHalf && (
                          <span className="block text-[10px] underline mt-0.5">
                            Warning: deductions &gt; 50%
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">{formatINR(ps.earnedGross)}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{formatINR(ps.bonus)}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{formatINR(ps.employeePF)}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{formatINR(ps.professionalTax)}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{formatINR(ps.TDS)}</td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        {ps.unpaidDays > 0 ? `${ps.unpaidDays}d (${formatINR(ps.unpaidAmount)})` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">{formatINR(ps.advanceRecovery)}</td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        {ps.otherDeduction ? formatINR(ps.otherDeduction.amount) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        {(ps.retentionHoldback ?? 0) > 0 ? formatINR(ps.retentionHoldback ?? 0) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold">{formatINR(ps.net)}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">{formatDateDDMMMYYYY(ps.dueDate)}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {ps.paidDate ? `${formatDateDDMMMYYYY(ps.paidDate)} (${ps.paymentRef})` : 'Unpaid'}
                      </td>
                      <td
                        className="py-2.5 px-3 text-right whitespace-nowrap space-x-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => openViewSlip(ps)}
                          className={`px-2 py-1 rounded ${t.btnSecondary} cursor-pointer`}
                        >
                          View
                        </button>
                        {activeRun.status !== 'draft' && !ps.isAdjustment && (
                          <button
                            type="button"
                            onClick={() => {
                              setAdjTarget(ps);
                              setAdjReason('');
                              setAdjNetInr('0');
                            }}
                            className={`px-2 py-1 rounded ${t.btnSecondary} cursor-pointer`}
                          >
                            Adjust
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPdfSlip(ps)}
                          className={`px-2 py-1 rounded ${t.btnSecondary} cursor-pointer`}
                        >
                          PDF
                        </button>
                      </td>
                    </tr>
                  );
                })
              : preview.items.map(({ person, calculation }) => (
                  <tr key={person.id} className={`border-b ${t.border} last:border-b-0 opacity-85`}>
                    <td className="py-2.5 px-3 font-medium">{person.name}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{formatINR(calculation.earnedGross)}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{formatINR(calculation.bonus)}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{formatINR(calculation.employeePF)}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{formatINR(calculation.professionalTax)}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{formatINR(calculation.TDS)}</td>
                    <td className="py-2.5 px-3 text-right font-mono">—</td>
                    <td className="py-2.5 px-3 text-right font-mono">{formatINR(calculation.advanceRecovery)}</td>
                    <td className="py-2.5 px-3 text-right font-mono">—</td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      {calculation.retentionHoldback > 0 ? formatINR(calculation.retentionHoldback) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold">{formatINR(calculation.net)}</td>
                    <td className="py-2.5 px-3">Preview</td>
                    <td className="py-2.5 px-3">—</td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>

      {/* View / Edit Draft Payslip Modal */}
      <Modal
        open={Boolean(selectedSlip)}
        title={`Payslip — ${selectedSlip ? personById.get(selectedSlip.person)?.name ?? '' : ''}`}
        subtitle={`Month: ${formatMonthMMMYYYY(selectedMonth)} · ${activeRun ? activeRun.status.toUpperCase() : ''}`}
        onClose={() =>
          guardUnsaved(() => {
            setSelectedSlip(null);
            setIsEditingSlip(false);
          })
        }
      >
        {selectedSlip && !isEditingSlip && (
          <div className="space-y-4 text-sm">
            {activeRun && activeRun.status === 'draft' && selectedSlip.paidDate === null ? (
              <div className="flex items-center justify-between">
                <p className={`text-xs ${t.muted}`}>Read-only view. Click Edit to adjust leave, bonus, or deductions.</p>
                <button
                  type="button"
                  onClick={() => setIsEditingSlip(true)}
                  className={`px-3 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
                >
                  Edit
                </button>
              </div>
            ) : (
              <div className={`p-3 border rounded ${t.surfaceMuted} text-xs`}>
                Locked: {selectedSlip.paidDate
                  ? `Paid on ${formatDateDDMMMYYYY(selectedSlip.paidDate)}`
                  : `Payroll run approved on ${formatDateDDMMMYYYY(activeRun?.approvedOn)}`}.
                Approved and paid payslips cannot be edited or deleted.
              </div>
            )}

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
              <ReadOnlyField
                label="Monthly Gross Rate"
                value={formatINR(selectedSlip.monthlyGrossSnapshot)}
                mono
              />
              <ReadOnlyField
                label="Earned Gross"
                value={formatINR(selectedSlip.earnedGross)}
                mono
              />
              <ReadOnlyField label="Bonus" value={formatINR(selectedSlip.bonus)} mono />
              <ReadOnlyField
                label="Unpaid Leave"
                value={
                  selectedSlip.unpaidDays > 0
                    ? `${selectedSlip.unpaidDays}d (${formatINR(selectedSlip.unpaidAmount)})`
                    : '0 days'
                }
              />
              <ReadOnlyField
                label="Employee PF (12%)"
                value={formatINR(selectedSlip.employeePF)}
                mono
              />
              <ReadOnlyField
                label="Employer PF (13%)"
                value={formatINR(selectedSlip.employerPF)}
                mono
              />
              <ReadOnlyField
                label="Professional Tax"
                value={formatINR(selectedSlip.professionalTax)}
                mono
              />
              <ReadOnlyField label="TDS" value={formatINR(selectedSlip.TDS)} mono />
              <ReadOnlyField
                label="Advance Recovery"
                value={formatINR(selectedSlip.advanceRecovery)}
                mono
              />
              <ReadOnlyField
                label="Other Deduction"
                value={
                  selectedSlip.otherDeduction
                    ? `${selectedSlip.otherDeduction.type}: ${formatINR(selectedSlip.otherDeduction.amount)} (${selectedSlip.otherDeduction.reason})`
                    : 'None'
                }
              />
              <ReadOnlyField
                label="Retention Holdback (12m)"
                value={
                  (selectedSlip.retentionHoldback ?? 0) > 0
                    ? formatINR(selectedSlip.retentionHoldback ?? 0)
                    : '₹0'
                }
                mono
              />
              <ReadOnlyField label="Net Pay" value={formatINR(selectedSlip.net)} mono />
              <ReadOnlyField label="Due Date" value={formatDateDDMMMYYYY(selectedSlip.dueDate)} />
            </dl>
          </div>
        )}

        {selectedSlip && isEditingSlip && (
        <form onSubmit={handleSaveSlipEdit} className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Unpaid Leave Days</label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={unpaidDaysInput}
                onChange={(e) => setUnpaidDaysInput(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Bonus (₹)</label>
              <input
                type="number"
                value={bonusInput}
                onChange={(e) => setBonusInput(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">TDS (₹)</label>
              <input
                type="number"
                value={tdsInput}
                onChange={(e) => setTdsInput(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Advance Recovery (₹)</label>
              <input
                type="number"
                value={advInput}
                onChange={(e) => setAdvInput(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              />
            </div>
          </div>

          <div className={`p-3 border rounded ${t.surfaceMuted} space-y-2`}>
            <p className="text-xs font-semibold">Other Deduction (type & reason required if non-zero)</p>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                placeholder="Type (e.g. Damage)"
                value={dedType}
                onChange={(e) => setDedType(e.target.value)}
                className={`px-2 py-1.5 text-xs rounded ${t.input}`}
              />
              <input
                type="text"
                placeholder="Reason"
                value={dedReason}
                onChange={(e) => setDedReason(e.target.value)}
                className={`px-2 py-1.5 text-xs rounded ${t.input}`}
              />
              <input
                type="number"
                placeholder="Amount (₹)"
                value={dedAmount}
                onChange={(e) => setDedAmount(e.target.value)}
                className={`px-2 py-1.5 text-xs rounded ${t.input}`}
              />
            </div>
          </div>

          {error && <p className="text-xs font-medium underline">{error}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => guardUnsaved(() => openViewSlip(selectedSlip))}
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
        )}
      </Modal>

      {/* Mark Paid Modal */}
      <Modal
        open={showPayModal}
        title={`Mark ${formatMonthMMMYYYY(selectedMonth)} Payroll Paid`}
        onClose={() => setShowPayModal(false)}
      >
        <form onSubmit={handleMarkPaid} className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-medium mb-1">Paid Date</label>
            <input
              type="date"
              value={paidDate}
              onChange={(e) => setPaidDate(e.target.value)}
              className={`w-full px-3 py-1.5 rounded ${t.input}`}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Bank / UTR Payment Reference</label>
            <input
              type="text"
              value={paymentRef}
              onChange={(e) => setPaymentRef(e.target.value)}
              placeholder="UTR-2026-12-..."
              className={`w-full px-3 py-1.5 rounded ${t.input}`}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowPayModal(false)}
              className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-4 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
            >
              Confirm Paid
            </button>
          </div>
        </form>
      </Modal>

      {/* Post-Approval Adjustment Modal */}
      <Modal
        open={Boolean(adjTarget)}
        title="Add Payroll Adjustment Entry"
        subtitle="Approved/paid payslips are locked; corrections are saved as adjustment entries."
        onClose={() => setAdjTarget(null)}
      >
        <form onSubmit={handleSaveAdjustment} className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-medium mb-1">Net Adjustment Amount (₹, + or -)</label>
            <input
              type="number"
              value={adjNetInr}
              onChange={(e) => setAdjNetInr(e.target.value)}
              className={`w-full px-3 py-1.5 rounded ${t.input}`}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Reason (Required)</label>
            <input
              type="text"
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
              placeholder="e.g. Missed overtime hours or reimbursement"
              className={`w-full px-3 py-1.5 rounded ${t.input}`}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAdjTarget(null)}
              className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-4 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
            >
              Create Adjustment
            </button>
          </div>
        </form>
      </Modal>

      {/* Printable PDF Payslip Modal */}
      <PayslipModal
        payslip={pdfSlip}
        person={pdfSlip ? personById.get(pdfSlip.person) ?? null : null}
        run={activeRun}
        studioName={settings.studioName}
        onClose={() => setPdfSlip(null)}
      />

      <ConfirmDialog
        open={confirmApproveRun}
        title={`Approve & Lock ${formatMonthMMMYYYY(selectedMonth)} Payroll?`}
        message="Once approved, payslips in this run cannot be edited or deleted. Future fixes must be recorded as adjustment entries."
        confirmLabel="Approve & Lock"
        onCancel={() => setConfirmApproveRun(false)}
        onConfirm={() => {
          setConfirmApproveRun(false);
          void handleApproveRun();
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDiscard)}
        title="Discard Unsaved Changes?"
        message="You have unsaved changes to this payslip. Leaving now will discard them."
        confirmLabel="Discard Changes"
        cancelLabel="Keep Editing"
        onCancel={() => setPendingDiscard(null)}
        onConfirm={() => {
          const fn = pendingDiscard;
          setPendingDiscard(null);
          fn?.();
        }}
      />
    </div>
  );
}
