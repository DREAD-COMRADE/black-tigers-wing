import { useMemo, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Modal } from '../components/Modal';
import { ReadOnlyField } from '../components/ReadOnlyField';
import { useTheme } from '../components/ThemeContext';
import {
  calculateBudgetBucketsSummary,
  calculateMonthlyRunningCostTotal,
} from '../calculations/finance';
import { calculate5YearCompensationPlan } from '../calculations/payroll';
import { studioDb } from '../db/studioDb';
import type {
  Bonus,
  Expense,
  HardwareCartItem,
  Income,
  PayrollRun,
  Payslip,
  Person,
  RunningCost,
  Section5Allowance,
  Stage,
  StageStatus,
  StudioSettings,
} from '../types/models';
import {
  formatDateDDMMMYYYY,
  formatINR,
  formatINRCompact,
  inrToPaise,
  paiseToInr,
} from '../utils/format';
import { createDefaultBudgetAssumptions } from '../budgetModel/data/assumptions';
import { CATEGORY_LOCKED_TOTALS } from '../budgetModel/data/manifest';
import { runBudgetModel } from '../budgetModel/engine/calculator';
import { activeDbName } from '../db/workspaces';
import { notify } from '../utils/feedback';
import { reconcileFiveYearModelWithStages } from '../utils/stageReconciliation';
import { PDF_STAGE_ALLOCATIONS } from '../utils/studioPlan';
import { useBeforeUnloadWarning } from '../utils/useUnsavedChanges';

interface FundingPlanScreenProps {
  stages: Stage[];
  incomes: Income[];
  expenses: Expense[];
  people: Person[];
  bonuses: Bonus[];
  payslips: Payslip[];
  payrollRuns: PayrollRun[];
  runningCosts: RunningCost[];
  hardwareCartItems: HardwareCartItem[];
  settings: StudioSettings;
  onRefresh: () => void;
}

export function FundingPlanScreen({
  stages,
  incomes,
  expenses,
  people,
  bonuses,
  payslips,
  payrollRuns,
  runningCosts,
  hardwareCartItems,
  settings,
  onRefresh,
}: FundingPlanScreenProps) {
  const t = useTheme();
  const planExtras = settings.planExtras;
  const [selectedStage, setSelectedStage] = useState<Stage | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [amountInr, setAmountInr] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [gate, setGate] = useState('');
  const [status, setStatus] = useState<StageStatus>('planned');
  const [pendingDiscard, setPendingDiscard] = useState<(() => void) | null>(null);

  // Editable Section 5 Allowances & Recoverable Capital
  const [editingAllowance, setEditingAllowance] = useState<Section5Allowance | null>(null);
  const [allowanceAmountInr, setAllowanceAmountInr] = useState('');
  const [allowanceWindow, setAllowanceWindow] = useState('');
  const [allowanceNotes, setAllowanceNotes] = useState('');

  const [editingCapital, setEditingCapital] = useState(false);
  const [depositInr, setDepositInr] = useState(String(paiseToInr(planExtras.officeRentDeposit)));
  const [gstCreditInr, setGstCreditInr] = useState(String(paiseToInr(planExtras.recoverableGstCredit)));
  const [y4RefreshInr, setY4RefreshInr] = useState(String(paiseToInr(planExtras.year4HardwareRefresh)));
  const [includeGenerator, setIncludeGenerator] = useState(true);

  const stageRows = useMemo(() => {
    return stages.map((st) => {
      const received = incomes
        .filter((i) => !i.archived && i.stage === st.id)
        .reduce((s, i) => s + i.amount, 0);
      const spent = expenses
        .filter((e) => !e.archived && e.stage === st.id && e.paidDate !== null)
        .reduce((s, e) => s + e.amount + e.GST, 0);
      const remainingToRaise = Math.max(0, st.amount - received);
      return { stage: st, received, spent, remainingToRaise };
    });
  }, [stages, incomes, expenses]);

  const totalTarget = stageRows.reduce((s, r) => s + r.stage.amount, 0);
  const totalReceived = incomes
    .filter((i) => !i.archived)
    .reduce((s, i) => s + i.amount, 0);
  const stillToRaise = Math.max(0, totalTarget - totalReceived);

  const compPlan = useMemo(
    () =>
      calculate5YearCompensationPlan({
        people,
        annualIncrementPercent: planExtras.annualIncrementPercent,
        rates: settings.rates,
        healthInsuranceAnnualPerPerson: planExtras.healthInsuranceAnnualPerPerson,
        defaultRetentionPercent: planExtras.defaultRetentionPercent,
      }),
    [people, settings.rates, planExtras],
  );

  const y1RunningMonthly = calculateMonthlyRunningCostTotal(runningCosts);
  const y1PayrollCtcMonthly = compPlan.years[0]?.totalCtcMonthlyAvg ?? 0;
  const y1TotalMonthlyBurn = y1PayrollCtcMonthly + y1RunningMonthly;
  const section5Total = planExtras.section5Allowances.reduce((s, a) => s + a.amount, 0);
  const recoverableTotal = planExtras.officeRentDeposit + planExtras.recoverableGstCredit;

  const reconciliation = useMemo(() => {
    const baseAssumptions = createDefaultBudgetAssumptions();
    let loaded = baseAssumptions;
    try {
      const raw = localStorage.getItem(`dcs.budgetModel.assumptions.v2:${activeDbName()}`);
      if (raw) {
        loaded = { ...baseAssumptions, ...JSON.parse(raw) };
      }
    } catch {
      loaded = baseAssumptions;
    }
    const model = runBudgetModel(loaded);
    return reconcileFiveYearModelWithStages({
      model,
      stages,
      section5Allowances: planExtras.section5Allowances,
    });
  }, [stages, planExtras.section5Allowances]);

  const bucketSummary = useMemo(
    () =>
      calculateBudgetBucketsSummary({
        settings,
        people,
        bonuses,
        payslips,
        payrollRuns,
        expenses,
        runningCosts,
        hardwareCartItems,
        todayIso: new Date().toISOString().slice(0, 10),
      }),
    [settings, people, bonuses, payslips, payrollRuns, expenses, runningCosts, hardwareCartItems],
  );

  async function handleSaveAllowance(e: React.FormEvent) {
    e.preventDefault();
    if (!editingAllowance) return;
    const updated = planExtras.section5Allowances.map((a) =>
      a.id === editingAllowance.id
        ? {
            ...a,
            amount: inrToPaise(Number(allowanceAmountInr || 0)),
            stageWindow: allowanceWindow.trim(),
            notes: allowanceNotes.trim(),
          }
        : a,
    );
    await studioDb.updateSettings({
      planExtras: { ...planExtras, section5Allowances: updated },
    });
    setEditingAllowance(null);
    notify.success('Allowance updated', editingAllowance.label);
    onRefresh();
  }

  async function handleSaveCapital(e: React.FormEvent) {
    e.preventDefault();
    await studioDb.updateSettings({
      planExtras: {
        ...planExtras,
        officeRentDeposit: inrToPaise(Number(depositInr || 0)),
        recoverableGstCredit: inrToPaise(Number(gstCreditInr || 0)),
        year4HardwareRefresh: inrToPaise(Number(y4RefreshInr || 0)),
      },
    });
    setEditingCapital(false);
    notify.success('Deposits & refresh cap updated');
    onRefresh();
  }

  const isDirty = Boolean(
    isEditing &&
      selectedStage &&
      (inrToPaise(Number(amountInr || 0)) !== selectedStage.amount ||
        (startDate || null) !== selectedStage.startDate ||
        (endDate || null) !== selectedStage.endDate ||
        gate.trim() !== selectedStage.gate ||
        status !== selectedStage.status),
  );

  useBeforeUnloadWarning(isDirty);

  function guardUnsaved(action: () => void) {
    if (isDirty) {
      setPendingDiscard(() => action);
    } else {
      action();
    }
  }

  function openStage(st: Stage) {
    setSelectedStage(st);
    setIsEditing(false);
    setAmountInr(String(paiseToInr(st.amount)));
    setStartDate(st.startDate ?? '');
    setEndDate(st.endDate ?? '');
    setGate(st.gate);
    setStatus(st.status);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedStage) return;
    await studioDb.updateStage(selectedStage.id, {
      amount: inrToPaise(Number(amountInr || 0)),
      startDate: startDate || null,
      endDate: endDate || null,
      gate: gate.trim(),
      status,
    });
    setIsEditing(false);
    setSelectedStage(null);
    notify.success('Funding stage updated', selectedStage.name);
    onRefresh();
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className={t.card}>
          <p className={`text-xs uppercase tracking-wider ${t.muted}`}>Total Planned Funding</p>
          <p className="text-2xl font-semibold font-mono mt-1">{formatINRCompact(totalTarget)}</p>
          {Math.abs(totalTarget) >= 10_000_000 && (
            <p className={`text-xs ${t.muted}`}>{formatINR(totalTarget)}</p>
          )}
        </div>
        <div className={t.card}>
          <p className={`text-xs uppercase tracking-wider ${t.muted}`}>Total Received</p>
          <p className={`text-2xl font-semibold font-mono mt-1 ${totalReceived > 0 ? t.textSuccess : ''}`}>
            {formatINRCompact(totalReceived)}
          </p>
          {Math.abs(totalReceived) >= 10_000_000 ? (
            <p className={`text-xs ${t.muted}`}>{formatINR(totalReceived)}</p>
          ) : (
            <p className={`text-xs ${t.muted}`}>Record funding under Money → Ledger</p>
          )}
        </div>
        <div className={t.card}>
          <p className={`text-xs uppercase tracking-wider ${t.muted}`}>Money Still to Raise</p>
          <p className="text-2xl font-semibold font-mono mt-1">{formatINRCompact(stillToRaise)}</p>
          {Math.abs(stillToRaise) >= 10_000_000 && (
            <p className={`text-xs ${t.muted}`}>{formatINR(stillToRaise)}</p>
          )}
        </div>
      </div>

      {/* Stage Target vs 5-Year Model Reconciliation */}
      <div className={`border rounded-xl p-4 ${t.surface} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">
              Stage Target vs. 5-Year Model Reconciliation
            </h3>
            <p className={`text-xs ${t.muted}`}>
              Compares live 5-year model outflow + Section 5 allowances directly against your stage targets so both sheets stay aligned.
            </p>
          </div>
          <span className={`px-2 py-0.5 text-[11px] font-mono ${reconciliation.fitsTarget ? t.badgeSuccess : t.badgeStrong}`}>
            {reconciliation.fitsTarget
              ? 'Fits Target'
              : `Over Target by ${formatINRCompact(inrToPaise(reconciliation.totalVarianceInr))}`}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className={t.tableHeader}>
                <th className="py-2 px-2 text-left">Stage</th>
                <th className="py-2 px-2 text-right">5Y Model Outflow</th>
                <th className="py-2 px-2 text-right">Sec 5 Allowances</th>
                <th className="py-2 px-2 text-right">Combined Total</th>
                <th className="py-2 px-2 text-right">Stage Target</th>
                <th className="py-2 px-2 text-right">Gap / Variance</th>
              </tr>
            </thead>
            <tbody>
              {reconciliation.rows.map((r) => (
                <tr key={r.stageId} className={`border-b ${t.border}`}>
                  <td className="py-2 px-2 font-medium">
                    {r.stageName} <span className={`font-normal ${t.muted}`}>({r.window})</span>
                  </td>
                  <td className="py-2 px-2 text-right font-mono">{formatINRCompact(inrToPaise(r.modelBurnInr))}</td>
                  <td className="py-2 px-2 text-right font-mono">{formatINRCompact(inrToPaise(r.allowancesInr))}</td>
                  <td className="py-2 px-2 text-right font-mono font-semibold">{formatINRCompact(inrToPaise(r.modelPlusAllowancesInr))}</td>
                  <td className="py-2 px-2 text-right font-mono">{formatINRCompact(inrToPaise(r.stageTargetInr))}</td>
                  <td className={`py-2 px-2 text-right font-mono font-semibold ${r.fitsTarget ? t.textSuccess : ''}`}>
                    {r.varianceInr > 0 ? '+' : ''}
                    {formatINRCompact(inrToPaise(r.varianceInr))}
                  </td>
                </tr>
              ))}
              <tr className={`font-semibold border-t ${t.border}`}>
                <td className="py-2 px-2">Total (5 Years)</td>
                <td className="py-2 px-2 text-right font-mono">{formatINRCompact(inrToPaise(reconciliation.totalModelBurnInr))}</td>
                <td className="py-2 px-2 text-right font-mono">{formatINRCompact(inrToPaise(reconciliation.totalAllowancesInr))}</td>
                <td className="py-2 px-2 text-right font-mono">{formatINRCompact(inrToPaise(reconciliation.totalModelPlusAllowancesInr))}</td>
                <td className="py-2 px-2 text-right font-mono">{formatINRCompact(inrToPaise(reconciliation.totalStageTargetInr))}</td>
                <td className={`py-2 px-2 text-right font-mono ${reconciliation.fitsTarget ? t.textSuccess : ''}`}>
                  {reconciliation.totalVarianceInr > 0 ? '+' : ''}
                  {formatINRCompact(inrToPaise(reconciliation.totalVarianceInr))}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {stageRows.map(({ stage, received, spent, remainingToRaise }) => {
          const pct = stage.amount > 0 ? Math.min(100, Math.round((received / stage.amount) * 100)) : 0;
          const pdfAlloc = PDF_STAGE_ALLOCATIONS.find((p) => p.id === stage.id);
          return (
            <div key={stage.id} className={`border rounded p-4 ${t.surface} space-y-3`}>
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-base font-semibold">{stage.name}</h3>
                  {pdfAlloc && <p className={`text-[11px] ${t.muted}`}>{pdfAlloc.window}</p>}
                  <span
                    className={`mt-1 px-2 py-0.5 text-xs ${
                      stage.status === 'active'
                        ? t.badgeSuccess
                        : stage.status === 'completed'
                          ? t.badgeInfo
                          : t.badgeWarning
                    }`}
                  >
                    {stage.status}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => openStage(stage)}
                  className={`px-2.5 py-1 text-xs rounded ${t.btnSecondary} cursor-pointer`}
                >
                  View
                </button>
              </div>

              <div className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className={t.muted}>Target Budget</span>
                  <span className="font-mono font-semibold">{formatINRCompact(stage.amount)}</span>
                </div>
                {pdfAlloc && (
                  <div className="flex justify-between">
                    <span className={t.muted}>Base Plan / Sec 5 Allowance</span>
                    <span className="font-mono">
                      {formatINRCompact(pdfAlloc.basePlanCost)} + {formatINRCompact(pdfAlloc.allowances)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className={t.muted}>Actual Received</span>
                  <span className="font-mono">{formatINR(received)}</span>
                </div>
                <div className="flex justify-between">
                  <span className={t.muted}>Actual Spent (Tagged)</span>
                  <span className="font-mono">{formatINR(spent)}</span>
                </div>
                <div className="flex justify-between">
                  <span className={t.muted}>Remaining to Raise</span>
                  <span className="font-mono">{formatINRCompact(remainingToRaise)}</span>
                </div>
              </div>

              <div className={`h-2 rounded overflow-hidden ${t.surfaceMuted}`}>
                <div
                  className={t.dark ? 'h-full bg-zinc-100' : 'h-full bg-zinc-900'}
                  style={{ width: `${pct}%` }}
                />
              </div>

              <div className={`pt-2 border-t ${t.border} text-xs space-y-1 ${t.muted}`}>
                <p>Gate: {stage.gate}</p>
                <p>
                  Dates: {formatDateDDMMMYYYY(stage.startDate)} →{' '}
                  {formatDateDDMMMYYYY(stage.endDate)}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Setup & Working Capital Plan (from Chennai Studio Budget PDF) */}
      <div className={`border rounded p-4 ${t.surface} space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">
              5-Year Studio Capital & Setup Issuance Plan
            </h3>
            <p className={`text-xs ${t.muted}`}>
              Full reconciliation across One-Time Setup, Refundable Deposits, Recoverable GST, Year 4 Hardware Refresh, and Section 5 Allowances.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeGenerator}
                onChange={(e) => setIncludeGenerator(e.target.checked)}
              />
              <span>Include ₹5.00L Generator</span>
            </label>
            {!editingCapital && (
              <button
                type="button"
                onClick={() => {
                  setDepositInr(String(paiseToInr(planExtras.officeRentDeposit)));
                  setGstCreditInr(String(paiseToInr(planExtras.recoverableGstCredit)));
                  setY4RefreshInr(String(paiseToInr(planExtras.year4HardwareRefresh)));
                  setEditingCapital(true);
                }}
                className={`px-3 py-1.5 rounded ${t.btnSecondary} cursor-pointer`}
              >
                Edit Deposits & Refresh
              </button>
            )}
          </div>
        </div>

        {editingCapital && (
          <form onSubmit={handleSaveCapital} className={`grid grid-cols-1 sm:grid-cols-4 gap-3 p-3 border rounded ${t.surfaceMuted} text-xs items-end`}>
            <div>
              <label className="block font-medium mb-1">6m Rent Deposit (₹)</label>
              <input
                type="number"
                min={0}
                value={depositInr}
                onChange={(e) => setDepositInr(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Recoverable GST Credit (₹)</label>
              <input
                type="number"
                min={0}
                value={gstCreditInr}
                onChange={(e) => setGstCreditInr(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Year 4 HW Refresh (₹)</label>
              <input
                type="number"
                min={0}
                value={y4RefreshInr}
                onChange={(e) => setY4RefreshInr(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setEditingCapital(false)}
                className={`px-3 py-1.5 rounded ${t.btnSecondary} cursor-pointer`}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`px-3 py-1.5 rounded ${t.btnPrimary} cursor-pointer`}
              >
                Save
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className={`border rounded p-3 ${t.surfaceMuted} space-y-1.5`}>
            <p className="font-semibold uppercase tracking-wider text-[11px]">
              Day-1 Locked Manifest Capex ({includeGenerator ? 'With ₹5L Genset' : 'Without Genset'})
            </p>
            {CATEGORY_LOCKED_TOTALS.map((cat) => {
              const displayInc =
                cat.categoryNo === 8 && !includeGenerator ? cat.incGst - 500000 : cat.incGst;
              return (
                <div key={cat.categoryNo} className="flex justify-between">
                  <span className={t.muted}>
                    {cat.categoryNo}. {cat.name}
                  </span>
                  <span className="font-mono">{formatINR(inrToPaise(displayInc))}</span>
                </div>
              );
            })}
            <div className={`flex justify-between pt-1.5 border-t ${t.border} font-semibold`}>
              <span>Total Day-1 Inc-GST Capex</span>
              <span className="font-mono">
                {formatINR(
                  inrToPaise(
                    CATEGORY_LOCKED_TOTALS.reduce((s, c) => s + c.incGst, 0) -
                      (includeGenerator ? 0 : 500000),
                  ),
                )}
              </span>
            </div>
          </div>

          <div className={`border rounded p-3 ${t.surfaceMuted} space-y-1.5`}>
            <p className="font-semibold uppercase tracking-wider text-[11px]">
              Monthly Burn, Reserves & Recoverables
            </p>
            <div className="flex justify-between">
              <span className={t.muted}>Y1 Monthly Payroll CTC (incl. PF, Gratuity, Ins.)</span>
              <span className="font-mono">{formatINR(y1PayrollCtcMonthly)}/mo</span>
            </div>
            <div className="flex justify-between">
              <span className={t.muted}>Y1 Monthly Studio & Software Overhead</span>
              <span className="font-mono">{formatINR(y1RunningMonthly)}/mo</span>
            </div>
            <div className="flex justify-between font-medium">
              <span>Live Total Y1 Burn / Month</span>
              <span className="font-mono">{formatINR(y1TotalMonthlyBurn)}/mo</span>
            </div>
            <div className="flex justify-between">
              <span className={t.muted}>Suggested 6-Month Reserve (Live)</span>
              <span className="font-mono">{formatINR(y1TotalMonthlyBurn * 6)}</span>
            </div>
            <div className="flex justify-between">
              <span className={t.muted}>Refundable Rent Deposit (6m)</span>
              <span className="font-mono">{formatINR(planExtras.officeRentDeposit)}</span>
            </div>
            <div className="flex justify-between">
              <span className={t.muted}>Upfront Recoverable GST Input Credit</span>
              <span className="font-mono">{formatINR(planExtras.recoverableGstCredit)}</span>
            </div>
            <div className={`flex justify-between pt-1.5 border-t ${t.border} font-semibold`}>
              <span>Year 4 Hardware Refresh Reserve</span>
              <span className="font-mono">{formatINR(planExtras.year4HardwareRefresh)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Section 5 Allowances (₹83L outside base plan) */}
      <div className={`border rounded p-4 ${t.surface} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">
              Year-1 Budget Buckets: Allocated vs Committed vs Actual
            </h3>
            <p className={`text-xs ${t.muted}`}>
              Committed includes locked/ordered Hardware Cart quotes, approved bonuses & unpaid locked payroll. Recoverable Cash (deposit &amp; GST input credit) is separated from burned Opex/Capex.
            </p>
          </div>
          <div className={`px-3 py-1.5 rounded border ${t.surfaceMuted} text-xs font-mono`}>
            GST ITC Tracked: {formatINR(bucketSummary.gstInputCreditRecorded)}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className={t.tableHeader}>
                <th className="py-2 px-3 text-left">Budget Bucket</th>
                <th className="py-2 px-3 text-left">Type</th>
                <th className="py-2 px-3 text-right">Allocated</th>
                <th className="py-2 px-3 text-right">Committed</th>
                <th className="py-2 px-3 text-right">Actual</th>
                <th className="py-2 px-3 text-right">Remaining Available</th>
              </tr>
            </thead>
            <tbody>
              {bucketSummary.buckets.map((b) => (
                <tr key={b.id} className={`border-b ${t.border} last:border-b-0`}>
                  <td className="py-2 px-3">
                    <p className="font-medium">{b.name}</p>
                    <p className={`text-[11px] ${t.muted}`}>{b.note}</p>
                  </td>
                  <td className="py-2 px-3">
                    <span className={`px-2 py-0.5 rounded ${t.badge}`}>
                      {b.kind === 'recoverable_cash'
                        ? 'Recoverable Cash'
                        : b.kind.toUpperCase()}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-right font-mono">{formatINRCompact(b.allocated)}</td>
                  <td className="py-2 px-3 text-right font-mono">{formatINR(b.committed)}</td>
                  <td className="py-2 px-3 text-right font-mono">{formatINR(b.actual)}</td>
                  <td
                    className={`py-2 px-3 text-right font-mono font-semibold ${
                      b.remaining < 0 ? 'underline' : ''
                    }`}
                  >
                    {formatINRCompact(b.remaining)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className={t.tableHeader}>
                <td className="py-2 px-3 font-semibold" colSpan={2}>
                  Operating + Capex Total (Excl. Recoverable Cash)
                </td>
                <td className="py-2 px-3 text-right font-mono font-semibold">
                  {formatINRCompact(bucketSummary.totalAllocatedExRecoverable)}
                </td>
                <td className="py-2 px-3 text-right font-mono font-semibold">
                  {formatINR(bucketSummary.totalCommittedExRecoverable)}
                </td>
                <td className="py-2 px-3 text-right font-mono font-semibold">
                  {formatINR(bucketSummary.totalActualExRecoverable)}
                </td>
                <td className="py-2 px-3 text-right font-mono font-semibold">
                  {formatINRCompact(bucketSummary.totalRemainingExRecoverable)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Section 5 Allowances (₹83L outside base plan) */}
      <div className={`border rounded p-4 ${t.surface} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">
              Section 5 Production & Launch Allowances ({formatINRCompact(section5Total)})
            </h3>
            <p className={`text-xs ${t.muted}`}>
              Additional funding lines included in Stages 2 & 3 outside the base Y1–Y5 running budget. Click a row to edit.
            </p>
          </div>
          <div className={`px-3 py-1.5 rounded border ${t.surfaceMuted} text-xs font-mono`}>
            5-Yr Target Reconciliation: Base + {formatINRCompact(section5Total)} Sec 5 +{' '}
            {formatINRCompact(recoverableTotal)} Deposit/GST = {formatINRCompact(totalTarget)}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className={t.tableHeader}>
                <th className="py-2 px-3 text-left">Allowance Line</th>
                <th className="py-2 px-3 text-left">Stage Window</th>
                <th className="py-2 px-3 text-left">Scope</th>
                <th className="py-2 px-3 text-right">Budget</th>
                <th className="py-2 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {planExtras.section5Allowances.map((a) => (
                <tr key={a.id} className={`border-b ${t.border} last:border-b-0`}>
                  <td className="py-2 px-3 font-medium">{a.label}</td>
                  <td className="py-2 px-3 whitespace-nowrap">{a.stageWindow}</td>
                  <td className={`py-2 px-3 ${t.muted}`}>{a.notes}</td>
                  <td className="py-2 px-3 text-right font-mono font-semibold">
                    {formatINRCompact(a.amount)}
                  </td>
                  <td className="py-2 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingAllowance(a);
                        setAllowanceAmountInr(String(paiseToInr(a.amount)));
                        setAllowanceWindow(a.stageWindow);
                        setAllowanceNotes(a.notes);
                      }}
                      className={`px-2 py-1 rounded ${t.btnSecondary} cursor-pointer`}
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Section 5 Allowance Modal */}
      <Modal
        open={Boolean(editingAllowance)}
        title={`Edit Allowance — ${editingAllowance?.label ?? ''}`}
        onClose={() => setEditingAllowance(null)}
      >
        <form onSubmit={handleSaveAllowance} className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Amount (₹)</label>
              <input
                type="number"
                min={0}
                value={allowanceAmountInr}
                onChange={(e) => setAllowanceAmountInr(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Stage Window</label>
              <input
                type="text"
                value={allowanceWindow}
                onChange={(e) => setAllowanceWindow(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Scope / Notes</label>
            <input
              type="text"
              value={allowanceNotes}
              onChange={(e) => setAllowanceNotes(e.target.value)}
              className={`w-full px-3 py-1.5 rounded ${t.input}`}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingAllowance(null)}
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

      <Modal
        open={Boolean(selectedStage)}
        title={selectedStage?.name ?? ''}
        subtitle={isEditing ? 'Editing funding stage' : 'Read-only stage details'}
        onClose={() =>
          guardUnsaved(() => {
            setSelectedStage(null);
            setIsEditing(false);
          })
        }
      >
        {selectedStage && !isEditing && (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between">
              <span className={`px-2 py-0.5 text-xs rounded ${t.badge}`}>
                {selectedStage.status}
              </span>
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className={`px-3 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
              >
                Edit
              </button>
            </div>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
              <ReadOnlyField
                label="Target Amount"
                value={formatINR(selectedStage.amount)}
                mono
              />
              <ReadOnlyField label="Status" value={selectedStage.status} />
              <ReadOnlyField
                label="Start Date"
                value={formatDateDDMMMYYYY(selectedStage.startDate)}
              />
              <ReadOnlyField
                label="End Date"
                value={formatDateDDMMMYYYY(selectedStage.endDate)}
              />
              <ReadOnlyField label="Milestone Gate" value={selectedStage.gate} span={2} />
            </dl>
          </div>
        )}

        {selectedStage && isEditing && (
          <form onSubmit={handleSave} className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Target Amount (₹)</label>
                <input
                  type="number"
                  value={amountInr}
                  onChange={(e) => setAmountInr(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as StageStatus)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                >
                  <option value="planned">Planned</option>
                  <option value="active">Active</option>
                  <option value="completed">Completed</option>
                  <option value="delayed">Delayed</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Start Date</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">End Date</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Milestone Gate</label>
              <input
                type="text"
                value={gate}
                onChange={(e) => setGate(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() =>
                  guardUnsaved(() => {
                    openStage(selectedStage);
                  })
                }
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

      <ConfirmDialog
        open={Boolean(pendingDiscard)}
        title="Discard Unsaved Changes?"
        message="You have unsaved edits to this funding stage. Leaving now will discard them."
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
