import type { Payslip, PayrollRun, Person } from '../types/models';
import { formatDateDDMMMYYYY, formatINR, formatMonthMMMYYYY } from '../utils/format';
import { Modal } from './Modal';
import { useTheme } from './ThemeContext';

interface PayslipModalProps {
  payslip: Payslip | null;
  person: Person | null;
  run: PayrollRun | null;
  studioName: string;
  onClose: () => void;
}

export function PayslipModal({
  payslip,
  person,
  run,
  studioName,
  onClose,
}: PayslipModalProps) {
  const t = useTheme();
  if (!payslip || !person || !run) return null;

  return (
    <Modal
      open={Boolean(payslip)}
      title={`Payslip — ${person.name}`}
      subtitle={`${formatMonthMMMYYYY(run.month)} · ${run.status.toUpperCase()}`}
      onClose={onClose}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4 print-only-surface">
        <div className={`border rounded p-4 ${t.border} space-y-4`}>
          <div className="flex items-start justify-between border-b pb-3 border-current/20">
            <div>
              <p className="text-xs uppercase tracking-widest opacity-70">{studioName}</p>
              <h4 className="text-base font-semibold">
                {payslip.isAdjustment ? 'Payroll Adjustment Slip' : 'Monthly Payslip'}
              </h4>
              <p className="text-xs opacity-70">Pay Period: {formatMonthMMMYYYY(run.month)}</p>
            </div>
            <div className="text-right text-xs">
              <p>Code: {person.employeeCode}</p>
              <p>Role: {person.role}</p>
              <p>Bank Ref: {person.bankRefLast4 ? `****${person.bankRefLast4}` : '—'}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5">
              <p className="font-semibold uppercase tracking-wider opacity-70">Earnings</p>
              <div className="flex justify-between">
                <span>Monthly Gross Rate</span>
                <span className="font-mono">{formatINR(payslip.monthlyGrossSnapshot)}</span>
              </div>
              <div className="flex justify-between">
                <span>
                  Earned Gross ({payslip.daysInMonth - payslip.unpaidDays}/{payslip.daysInMonth} days)
                </span>
                <span className="font-mono">{formatINR(payslip.earnedGross)}</span>
              </div>
              <div className="flex justify-between">
                <span>Bonus</span>
                <span className="font-mono">{formatINR(payslip.bonus)}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="font-semibold uppercase tracking-wider opacity-70">Deductions</p>
              <div className="flex justify-between">
                <span>Employee PF (12%)</span>
                <span className="font-mono">{formatINR(payslip.employeePF)}</span>
              </div>
              <div className="flex justify-between">
                <span>Professional Tax (Chennai)</span>
                <span className="font-mono">{formatINR(payslip.professionalTax)}</span>
              </div>
              <div className="flex justify-between">
                <span>TDS</span>
                <span className="font-mono">{formatINR(payslip.TDS)}</span>
              </div>
              <div className="flex justify-between">
                <span>Advance Recovery</span>
                <span className="font-mono">{formatINR(payslip.advanceRecovery)}</span>
              </div>
              {payslip.otherDeduction && payslip.otherDeduction.amount !== 0 && (
                <div className="flex justify-between">
                  <span>
                    {payslip.otherDeduction.type} ({payslip.otherDeduction.reason})
                  </span>
                  <span className="font-mono">{formatINR(payslip.otherDeduction.amount)}</span>
                </div>
              )}
              {(payslip.retentionHoldback ?? 0) > 0 && (
                <div className="flex justify-between">
                  <span>Retention Holdback (12m lock)</span>
                  <span className="font-mono">{formatINR(payslip.retentionHoldback ?? 0)}</span>
                </div>
              )}
            </div>
          </div>

          <div className="border-t pt-3 border-current/20 flex items-center justify-between">
            <div className="text-xs space-y-0.5 opacity-80">
              <p>Employer PF & Charges (13%): {formatINR(payslip.employerPF)}</p>
              <p>
                Due: {formatDateDDMMMYYYY(payslip.dueDate)} · Paid:{' '}
                {payslip.paidDate ? `${formatDateDDMMMYYYY(payslip.paidDate)} (${payslip.paymentRef})` : 'Unpaid'}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs uppercase tracking-wider opacity-70">Net Pay</p>
              <p className="text-xl font-semibold font-mono">{formatINR(payslip.net)}</p>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 no-print">
          <button
            type="button"
            onClick={() => window.print()}
            className={`px-4 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
          >
            Print / Save PDF
          </button>
        </div>
      </div>
    </Modal>
  );
}
