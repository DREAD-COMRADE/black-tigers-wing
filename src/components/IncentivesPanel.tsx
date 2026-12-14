import { useMemo, useState } from 'react';
import { ConfirmDialog } from './ConfirmDialog';
import { Modal } from './Modal';
import { ReadOnlyField } from './ReadOnlyField';
import { useTheme } from './ThemeContext';
import { studioDb } from '../db/studioDb';
import type {
  Incentive,
  IncentiveMilestoneKey,
  IncentiveStatus,
  Person,
  Stage,
} from '../types/models';
import { exportCsvFile } from '../utils/csv';
import { formatINR, formatINRCompact, formatMonthMMMYYYY, inrToPaise, paiseToInr } from '../utils/format';
import { MILESTONE_DEFINITIONS } from '../utils/studioPlan';
import { useBeforeUnloadWarning } from '../utils/useUnsavedChanges';

interface IncentivesPanelProps {
  people: Person[];
  incentives: Incentive[];
  stages: Stage[];
  selectedMonth: string;
  onRefresh: () => void;
}

const MILESTONE_FILTERS: Array<{ value: 'all' | IncentiveMilestoneKey; label: string }> = [
  { value: 'all', label: 'All Milestones' },
  { value: 'stage_1_vertical_slice', label: 'Stage 1 — Vertical Slice' },
  { value: 'stage_2_alpha', label: 'Stage 2 — Alpha' },
  { value: 'stage_3_launch', label: 'Stage 3 — Launch' },
  { value: 'custom', label: 'Custom' },
];

export function IncentivesPanel({
  people,
  incentives,
  stages,
  selectedMonth,
  onRefresh,
}: IncentivesPanelProps) {
  const t = useTheme();
  const [filter, setFilter] = useState<'all' | IncentiveMilestoneKey>('all');
  const [error, setError] = useState('');

  // View / Edit modal
  const [selected, setSelected] = useState<Incentive | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editAmountInr, setEditAmountInr] = useState('');
  const [editPercent, setEditPercent] = useState('');
  const [editMonth, setEditMonth] = useState(selectedMonth);
  const [editTrigger, setEditTrigger] = useState('');
  const [editStatus, setEditStatus] = useState<IncentiveStatus>('planned');
  const [pendingDiscard, setPendingDiscard] = useState<(() => void) | null>(null);

  // Add modal
  const [showAdd, setShowAdd] = useState(false);
  const [addPersonId, setAddPersonId] = useState(people[0]?.id ?? '');
  const [addMilestoneKey, setAddMilestoneKey] = useState<IncentiveMilestoneKey>('custom');
  const [addLabel, setAddLabel] = useState('');
  const [addStageId, setAddStageId] = useState<string>(stages[0]?.id ?? '');
  const [addPercent, setAddPercent] = useState('5');
  const [addAmountInr, setAddAmountInr] = useState('30000');
  const [addMonth, setAddMonth] = useState(selectedMonth);
  const [addTrigger, setAddTrigger] = useState('');

  const [approveTarget, setApproveTarget] = useState<Incentive | null>(null);

  const personById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  const filtered = useMemo(
    () =>
      incentives.filter(
        (inc) => !inc.archived && (filter === 'all' || inc.milestoneKey === filter),
      ),
    [incentives, filter],
  );

  const totals = useMemo(() => {
    const active = incentives.filter((i) => !i.archived);
    return {
      planned: active
        .filter((i) => i.status === 'planned')
        .reduce((s, i) => s + i.targetAmount, 0),
      approvedOrEligible: active
        .filter((i) => i.status === 'eligible' || i.status === 'approved')
        .reduce((s, i) => s + i.targetAmount, 0),
      paid: active
        .filter((i) => i.status === 'paid')
        .reduce((s, i) => s + i.targetAmount, 0),
      forfeited: active
        .filter((i) => i.status === 'forfeited')
        .reduce((s, i) => s + i.targetAmount, 0),
      totalPool: active
        .filter((i) => i.status !== 'forfeited')
        .reduce((s, i) => s + i.targetAmount, 0),
    };
  }, [incentives]);

  const isDirty = Boolean(
    isEditing &&
      selected &&
      (inrToPaise(Number(editAmountInr || 0)) !== selected.targetAmount ||
        Number(editPercent || 0) !== selected.percentOfAnnualGross ||
        editMonth !== selected.payMonth ||
        editTrigger.trim() !== selected.trigger ||
        editStatus !== selected.status),
  );

  useBeforeUnloadWarning(isDirty);

  function guardUnsaved(action: () => void) {
    if (isDirty) {
      setPendingDiscard(() => action);
    } else {
      action();
    }
  }

  function openItem(inc: Incentive) {
    setSelected(inc);
    setIsEditing(false);
    setEditAmountInr(String(paiseToInr(inc.targetAmount)));
    setEditPercent(String(inc.percentOfAnnualGross));
    setEditMonth(inc.payMonth);
    setEditTrigger(inc.trigger);
    setEditStatus(inc.status);
    setError('');
  }

  function handlePercentRecalc(newPctStr: string, targetPersonId: string) {
    setEditPercent(newPctStr);
    const p = personById.get(targetPersonId);
    const pct = Number(newPctStr || 0);
    if (p && Number.isFinite(pct) && pct >= 0) {
      const calcPaise = Math.round((p.monthlyGross * 12 * pct) / 100);
      setEditAmountInr(String(paiseToInr(calcPaise)));
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setError('');
    try {
      await studioDb.updateIncentive(selected.id, {
        targetAmount: inrToPaise(Number(editAmountInr || 0)),
        percentOfAnnualGross: Number(editPercent || 0),
        payMonth: editMonth,
        trigger: editTrigger.trim(),
        status: editStatus,
      });
      setIsEditing(false);
      setSelected(null);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save incentive.');
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const def = MILESTONE_DEFINITIONS.find((m) => m.key === addMilestoneKey);
      const label = addLabel.trim() || def?.label || 'Custom Performance Incentive';
      await studioDb.createIncentive({
        person: addPersonId,
        milestoneKey: addMilestoneKey,
        milestoneLabel: label,
        stageId: addStageId || null,
        targetAmount: inrToPaise(Number(addAmountInr || 0)),
        percentOfAnnualGross: Number(addPercent || 0),
        trigger: addTrigger.trim() || def?.trigger || 'Milestone achievement',
        payMonth: addMonth,
        status: 'planned',
      });
      setShowAdd(false);
      setAddLabel('');
      setAddTrigger('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add incentive.');
    }
  }

  async function handleApproveToPayroll() {
    if (!approveTarget) return;
    const item = approveTarget;
    setApproveTarget(null);
    setError('');
    try {
      await studioDb.approveIncentiveToBonus(item.id);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to approve incentive.');
    }
  }

  function handleExportCsv() {
    exportCsvFile(
      `incentive-tracker-${selectedMonth}.csv`,
      [
        'Person',
        'Milestone',
        'Pay Month',
        '% of Annual Gross',
        'Target Amount (INR)',
        'Trigger',
        'Status',
      ],
      filtered.map((i) => [
        personById.get(i.person)?.name ?? i.person,
        i.milestoneLabel,
        i.payMonth,
        i.percentOfAnnualGross,
        paiseToInr(i.targetAmount),
        i.trigger,
        i.status,
      ]),
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className={t.card}>
          <p className={`text-xs uppercase tracking-wider ${t.muted}`}>Total Active Pool</p>
          <p className="text-xl font-semibold font-mono mt-1">
            {formatINRCompact(totals.totalPool)}
          </p>
          <p className={`text-[11px] mt-0.5 ${t.muted}`}>{formatINR(totals.totalPool)}</p>
        </div>
        <div className={t.card}>
          <p className={`text-xs uppercase tracking-wider ${t.muted}`}>Planned Targets</p>
          <p className="text-xl font-semibold font-mono mt-1">{formatINR(totals.planned)}</p>
        </div>
        <div className={t.card}>
          <p className={`text-xs uppercase tracking-wider ${t.muted}`}>Eligible / Approved</p>
          <p className="text-xl font-semibold font-mono mt-1">
            {formatINR(totals.approvedOrEligible)}
          </p>
        </div>
        <div className={t.card}>
          <p className={`text-xs uppercase tracking-wider ${t.muted}`}>Paid / Forfeited</p>
          <p className="text-xl font-semibold font-mono mt-1">{formatINR(totals.paid)}</p>
          <p className={`text-[11px] mt-0.5 ${t.muted}`}>
            Forfeited: {formatINR(totals.forfeited)}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {MILESTONE_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setFilter(f.value)}
              className={`px-2.5 py-1 text-xs rounded cursor-pointer ${
                filter === f.value ? t.tabActive : t.tabInactive
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => {
              const p = people[0];
              setAddPersonId(p?.id ?? '');
              setAddMilestoneKey('custom');
              setAddPercent('5');
              setAddAmountInr(
                p ? String(paiseToInr(Math.round((p.monthlyGross * 12 * 5) / 100))) : '30000',
              );
              setShowAdd(true);
            }}
            className={`px-3 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
          >
            + Add Incentive
          </button>
        </div>
      </div>

      {error && <div className={`p-3 border rounded ${t.surface} text-xs underline`}>{error}</div>}

      <div className={`border rounded ${t.surface} overflow-x-auto`}>
        <table className="w-full text-xs">
          <thead>
            <tr className={t.tableHeader}>
              <th className="py-2.5 px-3 text-left">Person</th>
              <th className="py-2.5 px-3 text-left">Milestone</th>
              <th className="py-2.5 px-3 text-left">Target Month</th>
              <th className="py-2.5 px-3 text-right">% Annual</th>
              <th className="py-2.5 px-3 text-right">Target Amount</th>
              <th className="py-2.5 px-3 text-left">Status</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((inc) => {
              const person = personById.get(inc.person);
              return (
                <tr
                  key={inc.id}
                  onClick={() => openItem(inc)}
                  className={`border-b ${t.border} last:border-b-0 cursor-pointer hover:opacity-85`}
                >
                  <td className="py-2.5 px-3 font-medium">{person?.name ?? inc.person}</td>
                  <td className="py-2.5 px-3">
                    <p className="font-medium">{inc.milestoneLabel}</p>
                    <p className={`text-[11px] ${t.muted}`}>{inc.trigger}</p>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    {formatMonthMMMYYYY(inc.payMonth)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono">
                    {inc.percentOfAnnualGross}%
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-semibold">
                    {formatINR(inc.targetAmount)}
                  </td>
                  <td className="py-2.5 px-3">
                    <span className={`px-2 py-0.5 rounded ${t.badge}`}>{inc.status}</span>
                  </td>
                  <td
                    className="py-2.5 px-3 text-right whitespace-nowrap space-x-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => openItem(inc)}
                      className={`px-2 py-1 rounded ${t.btnSecondary} cursor-pointer`}
                    >
                      View
                    </button>
                    {(inc.status === 'planned' || inc.status === 'eligible') && (
                      <button
                        type="button"
                        onClick={() => setApproveTarget(inc)}
                        className={`px-2 py-1 rounded ${t.btnPrimary} cursor-pointer`}
                      >
                        Approve Bonus
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className={`py-8 text-center ${t.muted}`}>
                  No milestone incentives match this filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* View / Edit Incentive Modal */}
      <Modal
        open={Boolean(selected)}
        title={selected?.milestoneLabel ?? 'Milestone Incentive'}
        subtitle={
          selected
            ? `${personById.get(selected.person)?.name ?? ''} · ${isEditing ? 'Editing' : 'Read-only view'}`
            : ''
        }
        onClose={() =>
          guardUnsaved(() => {
            setSelected(null);
            setIsEditing(false);
          })
        }
      >
        {selected && !isEditing && (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between">
              <span className={`px-2 py-0.5 text-xs rounded ${t.badge}`}>{selected.status}</span>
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
                label="Employee"
                value={personById.get(selected.person)?.name ?? selected.person}
              />
              <ReadOnlyField
                label="Target Pay Month"
                value={formatMonthMMMYYYY(selected.payMonth)}
              />
              <ReadOnlyField
                label="% of Annual Gross"
                value={`${selected.percentOfAnnualGross}%`}
                mono
              />
              <ReadOnlyField
                label="Target Amount"
                value={formatINR(selected.targetAmount)}
                mono
              />
              <ReadOnlyField label="Completion Gate / Trigger" value={selected.trigger} span={2} />
            </dl>
          </div>
        )}

        {selected && isEditing && (
          <form onSubmit={handleSaveEdit} className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">% of Annual Gross</label>
                <input
                  type="number"
                  min={0}
                  max={200}
                  step="0.5"
                  value={editPercent}
                  onChange={(e) => handlePercentRecalc(e.target.value, selected.person)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Target Amount (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={editAmountInr}
                  onChange={(e) => setEditAmountInr(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Target Pay Month</label>
                <input
                  type="month"
                  value={editMonth}
                  onChange={(e) => setEditMonth(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as IncentiveStatus)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                >
                  <option value="planned">Planned</option>
                  <option value="eligible">Eligible (Gate Passed)</option>
                  <option value="approved">Approved</option>
                  <option value="paid">Paid</option>
                  <option value="forfeited">Forfeited</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Trigger / Gate</label>
              <input
                type="text"
                value={editTrigger}
                onChange={(e) => setEditTrigger(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => guardUnsaved(() => openItem(selected))}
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

      {/* Add Incentive Modal */}
      <Modal
        open={showAdd}
        title="Schedule Milestone Incentive"
        onClose={() => setShowAdd(false)}
      >
        <form onSubmit={handleCreate} className="space-y-3 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Employee</label>
              <select
                value={addPersonId}
                onChange={(e) => {
                  const id = e.target.value;
                  setAddPersonId(id);
                  const p = personById.get(id);
                  if (p) {
                    const pct = Number(addPercent || 0);
                    setAddAmountInr(
                      String(paiseToInr(Math.round((p.monthlyGross * 12 * pct) / 100))),
                    );
                  }
                }}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              >
                {people
                  .filter((p) => !p.archived)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Milestone</label>
              <select
                value={addMilestoneKey}
                onChange={(e) => {
                  const key = e.target.value as IncentiveMilestoneKey;
                  setAddMilestoneKey(key);
                  const def = MILESTONE_DEFINITIONS.find((m) => m.key === key);
                  if (def) {
                    setAddLabel(def.label);
                    setAddStageId(def.stageId);
                    setAddMonth(def.defaultPayMonth);
                    setAddPercent(String(def.defaultPercentAnnualGross));
                    setAddTrigger(def.trigger);
                    const p = personById.get(addPersonId);
                    if (p) {
                      setAddAmountInr(
                        String(
                          paiseToInr(
                            Math.round((p.monthlyGross * 12 * def.defaultPercentAnnualGross) / 100),
                          ),
                        ),
                      );
                    }
                  }
                }}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              >
                <option value="stage_1_vertical_slice">Stage 1 — Vertical Slice</option>
                <option value="stage_2_alpha">Stage 2 — Alpha</option>
                <option value="stage_3_launch">Stage 3 — Launch</option>
                <option value="custom">Custom Milestone / Performance</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Label</label>
              <input
                type="text"
                value={addLabel}
                onChange={(e) => setAddLabel(e.target.value)}
                placeholder="Performance / Ship Bonus"
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Target Month</label>
              <input
                type="month"
                value={addMonth}
                onChange={(e) => setAddMonth(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">% of Annual Gross</label>
              <input
                type="number"
                min={0}
                max={200}
                step="0.5"
                value={addPercent}
                onChange={(e) => {
                  setAddPercent(e.target.value);
                  const p = personById.get(addPersonId);
                  if (p) {
                    setAddAmountInr(
                      String(
                        paiseToInr(
                          Math.round((p.monthlyGross * 12 * Number(e.target.value || 0)) / 100),
                        ),
                      ),
                    );
                  }
                }}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Target Amount (₹)</label>
              <input
                type="number"
                min={0}
                value={addAmountInr}
                onChange={(e) => setAddAmountInr(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Trigger / Deliverable</label>
            <input
              type="text"
              value={addTrigger}
              onChange={(e) => setAddTrigger(e.target.value)}
              placeholder="Deliverable sign-off condition"
              className={`w-full px-3 py-1.5 rounded ${t.input}`}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-4 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
            >
              Save Incentive
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(approveTarget)}
        title="Approve Incentive to Payroll Bonus?"
        message={
          approveTarget
            ? `This marks "${approveTarget.milestoneLabel}" approved for ${personById.get(approveTarget.person)?.name ?? ''} and adds ${formatINR(approveTarget.targetAmount)} as an approved Bonus in ${formatMonthMMMYYYY(approveTarget.payMonth)}.`
            : ''
        }
        confirmLabel="Approve & Add to Payroll"
        onCancel={() => setApproveTarget(null)}
        onConfirm={() => void handleApproveToPayroll()}
      />

      <ConfirmDialog
        open={Boolean(pendingDiscard)}
        title="Discard Unsaved Changes?"
        message="You have unsaved edits to this milestone incentive."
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
