import { useMemo, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Modal } from '../components/Modal';
import { ReadOnlyField } from '../components/ReadOnlyField';
import { useTheme } from '../components/ThemeContext';
import { studioDb } from '../db/studioDb';
import type { Expense, Income, Stage, StageStatus } from '../types/models';
import {
  formatDateDDMMMYYYY,
  formatINR,
  formatINRCompact,
  inrToPaise,
  paiseToInr,
} from '../utils/format';
import { useBeforeUnloadWarning } from '../utils/useUnsavedChanges';

interface FundingPlanScreenProps {
  stages: Stage[];
  incomes: Income[];
  expenses: Expense[];
  onRefresh: () => void;
}

export function FundingPlanScreen({
  stages,
  incomes,
  expenses,
  onRefresh,
}: FundingPlanScreenProps) {
  const t = useTheme();
  const [selectedStage, setSelectedStage] = useState<Stage | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [amountInr, setAmountInr] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [gate, setGate] = useState('');
  const [status, setStatus] = useState<StageStatus>('planned');
  const [pendingDiscard, setPendingDiscard] = useState<(() => void) | null>(null);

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
          <p className="text-2xl font-semibold font-mono mt-1">{formatINRCompact(totalReceived)}</p>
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

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {stageRows.map(({ stage, received, spent, remainingToRaise }) => {
          const pct = stage.amount > 0 ? Math.min(100, Math.round((received / stage.amount) * 100)) : 0;
          return (
            <div key={stage.id} className={`border rounded p-4 ${t.surface} space-y-3`}>
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-base font-semibold">{stage.name}</h3>
                  <span className={`inline-block mt-1 px-2 py-0.5 text-xs rounded ${t.badge}`}>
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
