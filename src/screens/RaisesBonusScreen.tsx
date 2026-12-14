import { useMemo, useState } from 'react';
import { FiveYearSalaryPlanPanel } from '../components/FiveYearSalaryPlanPanel';
import { IncentivesPanel } from '../components/IncentivesPanel';
import { Modal } from '../components/Modal';
import { RetentionPanel } from '../components/RetentionPanel';
import { useTheme } from '../components/ThemeContext';
import { calculateMeritPoolSummary, isDirectorRole } from '../calculations/payroll';
import { studioDb } from '../db/studioDb';
import type {
  Bonus,
  Incentive,
  PayrollRun,
  Payslip,
  Person,
  SalaryChange,
  Stage,
  StudioSettings,
} from '../types/models';
import { formatDateDDMMMYYYY, formatINR, formatINRCompact, formatMonthMMMYYYY, inrToPaise, paiseToInr } from '../utils/format';
import { addMonths } from '../utils/dates';
import { DEFAULT_PERFORMANCE_TIERS } from '../utils/studioPlan';

interface RaisesBonusScreenProps {
  people: Person[];
  salaryChanges: SalaryChange[];
  bonuses: Bonus[];
  incentives: Incentive[];
  payrollRuns: PayrollRun[];
  payslips: Payslip[];
  stages: Stage[];
  settings: StudioSettings;
  selectedMonth: string;
  onRefresh: () => void;
}

export function RaisesBonusScreen({
  people,
  salaryChanges,
  bonuses,
  incentives,
  payrollRuns,
  payslips,
  stages,
  settings,
  selectedMonth,
  onRefresh,
}: RaisesBonusScreenProps) {
  const t = useTheme();
  const [tab, setTab] = useState<'raises' | 'bonuses' | 'retention' | 'incentives' | 'five_year'>('raises');
  const [filter, setFilter] = useState<'all' | 'got_raise' | 'no_raise' | 'review_due'>('all');

  const [proposeFor, setProposeFor] = useState<Person | null>(null);
  const [selectedTier, setSelectedTier] = useState('custom');
  const [raisePctInput, setRaisePctInput] = useState('0');
  const [newGrossInr, setNewGrossInr] = useState('');
  const [effectiveDate, setEffectiveDate] = useState(`${addMonths(selectedMonth, 1)}-01`);
  const [nextReviewDate, setNextReviewDate] = useState('');
  const [reason, setReason] = useState('');

  const [editingMeritCap, setEditingMeritCap] = useState(false);
  const [meritCapInput, setMeritCapInput] = useState(
    String(settings.planExtras.meritPoolPercent ?? 9),
  );

  const [showBonusModal, setShowBonusModal] = useState(false);
  const [bonusPersonId, setBonusPersonId] = useState(people[0]?.id ?? '');
  const [bonusAmountInr, setBonusAmountInr] = useState('');
  const [bonusTrigger, setBonusTrigger] = useState('');
  const [bonusMonth, setBonusMonth] = useState(selectedMonth);
  const [error, setError] = useState('');

  const personById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const tiers = settings.planExtras.performanceTiers ?? DEFAULT_PERFORMANCE_TIERS;

  const meritPool = useMemo(
    () =>
      calculateMeritPoolSummary({
        people,
        salaryChanges,
        bonuses,
        meritPoolPercent: settings.planExtras.meritPoolPercent ?? 9,
      }),
    [people, salaryChanges, bonuses, settings.planExtras.meritPoolPercent],
  );

  const monthsRemainingToProjectEnd = useMemo(() => {
    const endDates = stages
      .map((s) => s.endDate)
      .filter((d): d is string => Boolean(d))
      .sort();
    if (endDates.length === 0) return 12;
    const lastEnd = endDates[endDates.length - 1]!;
    const [ey, em] = lastEnd.slice(0, 7).split('-').map(Number);
    const [cy, cm] = selectedMonth.split('-').map(Number);
    if (!ey || !em || !cy || !cm) return 12;
    return Math.max(1, (ey - cy) * 12 + (em - cm));
  }, [stages, selectedMonth]);

  const rows = useMemo(() => {
    const today = `${selectedMonth}-28`;
    return people
      .filter((p) => !p.archived && p.status !== 'exited')
      .map((p) => {
        const approved = salaryChanges
          .filter((sc) => sc.person === p.id && sc.status === 'approved')
          .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
        const last = approved[0] ?? null;
        const proposed = salaryChanges.find(
          (sc) => sc.person === p.id && sc.status === 'proposed',
        );
        const refDate = last ? last.effectiveDate : p.joinDate;
        const [ry, rm] = refDate.slice(0, 7).split('-').map(Number);
        const [cy, cm] = selectedMonth.split('-').map(Number);
        const monthsSince =
          ry && rm && cy && cm ? Math.max(0, (cy - ry) * 12 + (cm - rm)) : 0;
        const pct =
          last && last.oldGross > 0
            ? Number((((last.newGross - last.oldGross) / last.oldGross) * 100).toFixed(1))
            : null;
        const nextReview = last?.nextReviewDate ?? null;
        const reviewDue = Boolean(nextReview && nextReview <= today) || (!last && monthsSince >= 12);
        return {
          person: p,
          last,
          proposed: proposed ?? null,
          pct,
          monthsSince,
          nextReview,
          reviewDue,
        };
      })
      .filter((r) => {
        if (filter === 'got_raise') return r.last !== null;
        if (filter === 'no_raise') return r.last === null;
        if (filter === 'review_due') return r.reviewDue;
        return true;
      });
  }, [people, salaryChanges, selectedMonth, filter]);

  async function handleProposeRaise(e: React.FormEvent) {
    e.preventDefault();
    if (!proposeFor) return;
    setError('');
    try {
      const nextGross = inrToPaise(Number(newGrossInr));
      if (!reason.trim() || nextGross <= 0) {
        throw new Error('Please enter a valid proposed gross and reason.');
      }
      await studioDb.proposeSalaryChange({
        person: proposeFor.id,
        oldGross: proposeFor.monthlyGross,
        newGross: nextGross,
        effectiveDate,
        reason: reason.trim(),
        nextReviewDate: nextReviewDate || null,
        performanceTier: selectedTier !== 'custom' ? selectedTier : undefined,
        percentChange: Number(raisePctInput || 0),
      });
      setProposeFor(null);
      setReason('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to propose raise.');
    }
  }

  async function handleSaveMeritCap(e: React.FormEvent) {
    e.preventDefault();
    await studioDb.updateSettings({
      planExtras: {
        ...settings.planExtras,
        meritPoolPercent: Math.max(0, Math.min(100, Number(meritCapInput || 0))),
      },
    });
    setEditingMeritCap(false);
    onRefresh();
  }

  async function handleDecision(id: string, decision: 'approved' | 'rejected') {
    await studioDb.decideSalaryChange(id, decision, `${selectedMonth}-15`);
    onRefresh();
  }

  async function handleAddBonus(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const amt = inrToPaise(Number(bonusAmountInr));
      if (!bonusPersonId || amt <= 0 || !bonusTrigger.trim()) {
        throw new Error('Please fill person, amount, and trigger.');
      }
      await studioDb.createBonus({
        person: bonusPersonId,
        amount: amt,
        trigger: bonusTrigger.trim(),
        payMonth: bonusMonth,
        status: 'planned',
      });
      setShowBonusModal(false);
      setBonusAmountInr('');
      setBonusTrigger('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add bonus.');
    }
  }

  const proposedDeltaPaise = proposeFor
    ? inrToPaise(Number(newGrossInr || 0)) - proposeFor.monthlyGross
    : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab('raises')}
            className={`px-3 py-1.5 text-xs rounded cursor-pointer ${
              tab === 'raises' ? t.tabActive : t.tabInactive
            }`}
          >
            Salary Raises & Reviews
          </button>
          <button
            type="button"
            onClick={() => setTab('bonuses')}
            className={`px-3 py-1.5 text-xs rounded cursor-pointer ${
              tab === 'bonuses' ? t.tabActive : t.tabInactive
            }`}
          >
            Bonuses ({bonuses.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('retention')}
            className={`px-3 py-1.5 text-xs rounded cursor-pointer ${
              tab === 'retention' ? t.tabActive : t.tabInactive
            }`}
          >
            Retention (12m Cut)
          </button>
          <button
            type="button"
            onClick={() => setTab('incentives')}
            className={`px-3 py-1.5 text-xs rounded cursor-pointer ${
              tab === 'incentives' ? t.tabActive : t.tabInactive
            }`}
          >
            Incentive Tracker ({incentives.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('five_year')}
            className={`px-3 py-1.5 text-xs rounded cursor-pointer ${
              tab === 'five_year' ? t.tabActive : t.tabInactive
            }`}
          >
            5-Year Salary & CTC
          </button>
        </div>

        {tab === 'raises' && (
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', 'All'],
                ['got_raise', 'Got a Raise'],
                ['no_raise', 'No Raise'],
                ['review_due', 'Review Due'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setFilter(val)}
                className={`px-2.5 py-1 text-xs rounded cursor-pointer ${
                  filter === val ? t.tabActive : t.tabInactive
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {tab === 'bonuses' && (
          <button
            type="button"
            onClick={() => setShowBonusModal(true)}
            className={`px-3 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
          >
            + Add Bonus
          </button>
        )}
      </div>

      {tab === 'raises' && (
        <div className="space-y-4">
          {/* Merit Pool Guardrail Banner */}
          <div className={`border rounded p-4 ${t.surface} space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold">
                  Non-Director Merit Pool Guardrail ({meritPool.meritPoolPercent}% Cap)
                </h4>
                <p className={`text-xs ${t.muted}`}>
                  Covers {meritPool.nonDirectorCount} non-director roles (Annual Base:{' '}
                  <span className="font-mono">{formatINRCompact(meritPool.nonDirectorAnnualBase)}</span>).
                  Approved raises + non-retention bonuses count against the pool once approved.
                </p>
              </div>
              {!editingMeritCap ? (
                <button
                  type="button"
                  onClick={() => {
                    setMeritCapInput(String(meritPool.meritPoolPercent));
                    setEditingMeritCap(true);
                  }}
                  className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
                >
                  Edit Cap %
                </button>
              ) : (
                <form onSubmit={handleSaveMeritCap} className="flex items-center gap-2 text-xs">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    value={meritCapInput}
                    onChange={(e) => setMeritCapInput(e.target.value)}
                    className={`w-20 px-2 py-1 rounded ${t.input}`}
                  />
                  <button
                    type="button"
                    onClick={() => setEditingMeritCap(false)}
                    className={`px-2.5 py-1 rounded ${t.btnSecondary} cursor-pointer`}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className={`px-2.5 py-1 rounded ${t.btnPrimary} cursor-pointer`}
                  >
                    Save
                  </button>
                </form>
              )}
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className={`p-3 rounded border ${t.surfaceMuted}`}>
                <p className={t.muted}>Annual Merit Cap ({meritPool.meritPoolPercent}%)</p>
                <p className="font-mono font-semibold text-sm mt-0.5">
                  {formatINR(meritPool.meritPoolCap)}
                </p>
              </div>
              <div className={`p-3 rounded border ${t.surfaceMuted}`}>
                <p className={t.muted}>Approved Used</p>
                <p className="font-mono font-semibold text-sm mt-0.5">
                  {formatINR(meritPool.approvedUsed)}
                </p>
              </div>
              <div className={`p-3 rounded border ${t.surfaceMuted}`}>
                <p className={t.muted}>Pending Impact (Proposed)</p>
                <p className="font-mono font-semibold text-sm mt-0.5">
                  {formatINR(meritPool.pendingProposedImpact)}
                </p>
              </div>
              <div className={`p-3 rounded border ${t.surfaceMuted}`}>
                <p className={t.muted}>Remaining Merit Pool</p>
                <p className="font-mono font-semibold text-sm mt-0.5">
                  {formatINR(meritPool.meritPoolRemaining)}
                </p>
              </div>
            </div>

            {(meritPool.isOverCap || meritPool.wouldExceedWithPending) && (
              <p className="text-xs font-semibold underline">
                {meritPool.isOverCap
                  ? `Merit Pool Exceeded: Approved compensation increases exceed the ${meritPool.meritPoolPercent}% cap by ${formatINR(Math.abs(meritPool.meritPoolRemaining))}.`
                  : `Guardrail Warning: Approving all proposed items would exceed remaining merit pool by ${formatINR(Math.abs(meritPool.projectedRemainingAfterPending))}.`}
              </p>
            )}
          </div>

          <div className={`border rounded ${t.surface} overflow-x-auto`}>
          <table className="w-full text-xs">
            <thead>
              <tr className={t.tableHeader}>
                <th className="py-2.5 px-3 text-left">Name</th>
                <th className="py-2.5 px-3 text-right">Current Pay</th>
                <th className="py-2.5 px-3 text-left">Last Raise</th>
                <th className="py-2.5 px-3 text-right">%</th>
                <th className="py-2.5 px-3 text-right">Months Since</th>
                <th className="py-2.5 px-3 text-left">Next Review</th>
                <th className="py-2.5 px-3 text-left">Proposal & Impact</th>
                <th className="py-2.5 px-3 text-right">Decision</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const delta = r.proposed ? r.proposed.newGross - r.proposed.oldGross : 0;
                return (
                  <tr key={r.person.id} className={`border-b ${t.border} last:border-b-0`}>
                    <td className="py-2.5 px-3">
                      <p className="font-medium">{r.person.name}</p>
                      <p className={t.muted}>{r.person.role}</p>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      {formatINR(r.person.monthlyGross)}
                    </td>
                    <td className="py-2.5 px-3">
                      {r.last ? formatDateDDMMMYYYY(r.last.effectiveDate) : 'None'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      {r.pct !== null ? `${r.pct}%` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">{r.monthsSince}</td>
                    <td className="py-2.5 px-3">
                      {r.nextReview ? formatDateDDMMMYYYY(r.nextReview) : '—'}
                      {r.reviewDue && (
                        <span className={`ml-1.5 px-1.5 py-0.5 text-[10px] rounded ${t.badgeStrong}`}>
                          Due
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      {r.proposed ? (
                        <div>
                          <p className="font-medium">
                            {formatINR(r.proposed.newGross)} from{' '}
                            {formatDateDDMMMYYYY(r.proposed.effectiveDate)}
                          </p>
                          <p className={t.muted}>
                            +{formatINR(delta)}/mo · +{formatINR(delta * 12)}/yr · +
                            {formatINR(delta * monthsRemainingToProjectEnd)} to project end
                          </p>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setProposeFor(r.person);
                            setSelectedTier('custom');
                            setRaisePctInput('0');
                            setNewGrossInr(String(paiseToInr(r.person.monthlyGross)));
                            setEffectiveDate(`${addMonths(selectedMonth, 1)}-01`);
                            setReason('');
                            setError('');
                          }}
                          className={`px-2 py-1 rounded ${t.btnSecondary} cursor-pointer`}
                        >
                          Propose Raise
                        </button>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1">
                      {r.proposed ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleDecision(r.proposed!.id, 'approved')}
                            className={`px-2 py-1 rounded ${t.btnPrimary} cursor-pointer`}
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDecision(r.proposed!.id, 'rejected')}
                            className={`px-2 py-1 rounded ${t.btnSecondary} cursor-pointer`}
                          >
                            Reject
                          </button>
                        </>
                      ) : (
                        <span className={t.muted}>Manual only</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {tab === 'bonuses' && (
        <div className={`border rounded ${t.surface} overflow-x-auto`}>
          <table className="w-full text-xs">
            <thead>
              <tr className={t.tableHeader}>
                <th className="py-2.5 px-3 text-left">Person</th>
                <th className="py-2.5 px-3 text-left">Pay Month</th>
                <th className="py-2.5 px-3 text-left">Trigger</th>
                <th className="py-2.5 px-3 text-right">Amount</th>
                <th className="py-2.5 px-3 text-left">Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {bonuses.map((b) => (
                <tr key={b.id} className={`border-b ${t.border} last:border-b-0`}>
                  <td className="py-2.5 px-3 font-medium">
                    {personById.get(b.person)?.name ?? b.person}
                  </td>
                  <td className="py-2.5 px-3">{formatMonthMMMYYYY(b.payMonth)}</td>
                  <td className="py-2.5 px-3">{b.trigger}</td>
                  <td className="py-2.5 px-3 text-right font-mono">{formatINR(b.amount)}</td>
                  <td className="py-2.5 px-3">
                    <span className={`px-2 py-0.5 rounded ${t.badge}`}>{b.status}</span>
                  </td>
                  <td className="py-2.5 px-3 text-right space-x-1">
                    {b.status === 'planned' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await studioDb.updateBonus(b.id, { status: 'approved' });
                          onRefresh();
                        }}
                        className={`px-2 py-1 rounded ${t.btnPrimary} cursor-pointer`}
                      >
                        Approve
                      </button>
                    )}
                    {b.status !== 'paid' && b.status !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await studioDb.updateBonus(b.id, { status: 'cancelled' });
                          onRefresh();
                        }}
                        className={`px-2 py-1 rounded ${t.btnSecondary} cursor-pointer`}
                      >
                        Cancel
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {bonuses.length === 0 && (
                <tr>
                  <td colSpan={6} className={`py-8 text-center ${t.muted}`}>
                    No bonuses scheduled yet. Click &ldquo;+ Add Bonus&rdquo; in the top right to plan a milestone or festival bonus.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'retention' && (
        <RetentionPanel
          people={people}
          payslips={payslips}
          payrollRuns={payrollRuns}
          bonuses={bonuses}
          settings={settings}
          selectedMonth={selectedMonth}
          onRefresh={onRefresh}
        />
      )}

      {tab === 'incentives' && (
        <IncentivesPanel
          people={people}
          incentives={incentives}
          stages={stages}
          selectedMonth={selectedMonth}
          onRefresh={onRefresh}
        />
      )}

      {tab === 'five_year' && (
        <FiveYearSalaryPlanPanel
          people={people}
          settings={settings}
          onRefresh={onRefresh}
        />
      )}

      {/* Propose Raise Modal with Cost Impact Preview */}
      <Modal
        open={Boolean(proposeFor)}
        title={`Propose Salary Change — ${proposeFor?.name ?? ''}`}
        subtitle="Raises are never applied automatically until explicitly approved."
        onClose={() => setProposeFor(null)}
      >
        <form onSubmit={handleProposeRaise} className="space-y-3 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Performance Tier</label>
              <select
                value={selectedTier}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedTier(id);
                  const tier = tiers.find((x) => x.id === id);
                  if (tier && proposeFor) {
                    setRaisePctInput(String(tier.percentRaise));
                    const nextGross = Math.round(
                      proposeFor.monthlyGross * (1 + tier.percentRaise / 100),
                    );
                    setNewGrossInr(String(paiseToInr(nextGross)));
                    if (!reason.trim()) {
                      setReason(tier.label);
                    }
                  }
                }}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              >
                <option value="custom">Custom % / Flat Gross</option>
                {tiers.map((tier) => (
                  <option key={tier.id} value={tier.id}>
                    {tier.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Raise Percentage (%)</label>
              <input
                type="number"
                step="0.5"
                value={raisePctInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setRaisePctInput(val);
                  setSelectedTier('custom');
                  if (proposeFor) {
                    const pct = Number(val || 0);
                    const nextGross = Math.round(proposeFor.monthlyGross * (1 + pct / 100));
                    setNewGrossInr(String(paiseToInr(nextGross)));
                  }
                }}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Proposed Monthly Gross (₹)</label>
              <input
                type="number"
                value={newGrossInr}
                onChange={(e) => {
                  const val = e.target.value;
                  setNewGrossInr(val);
                  setSelectedTier('custom');
                  if (proposeFor && proposeFor.monthlyGross > 0) {
                    const pct =
                      ((inrToPaise(Number(val || 0)) - proposeFor.monthlyGross) /
                        proposeFor.monthlyGross) *
                      100;
                    setRaisePctInput(pct.toFixed(1));
                  }
                }}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Effective Date</label>
              <input
                type="date"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Next Review Date</label>
              <input
                type="date"
                value={nextReviewDate}
                onChange={(e) => setNextReviewDate(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Reason</label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Annual review / milestone"
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
          </div>

          <div className={`p-3 border rounded ${t.surfaceMuted} text-xs space-y-1`}>
            <p className="font-semibold">Cost Impact Preview (Before Approval)</p>
            <p>Extra per month: {formatINR(proposedDeltaPaise)}</p>
            <p>Extra per year (12 mo): {formatINR(proposedDeltaPaise * 12)}</p>
            <p>
              Extra to project end ({monthsRemainingToProjectEnd} mo):{' '}
              {formatINR(proposedDeltaPaise * monthsRemainingToProjectEnd)}
            </p>
            {proposeFor && !isDirectorRole(proposeFor) && (
              <p className={meritPool.meritPoolRemaining - proposedDeltaPaise * 12 < 0 ? 'font-semibold underline' : ''}>
                Remaining Merit Pool after approval:{' '}
                {formatINR(meritPool.meritPoolRemaining - proposedDeltaPaise * 12)}
              </p>
            )}
          </div>

          {error && <p className="text-xs font-medium underline">{error}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setProposeFor(null)}
              className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-4 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
            >
              Submit Proposal
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Bonus Modal */}
      <Modal
        open={showBonusModal}
        title="Schedule Bonus"
        onClose={() => setShowBonusModal(false)}
      >
        <form onSubmit={handleAddBonus} className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-medium mb-1">Person</label>
            <select
              value={bonusPersonId}
              onChange={(e) => setBonusPersonId(e.target.value)}
              className={`w-full px-3 py-1.5 rounded ${t.input}`}
            >
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Amount (₹)</label>
              <input
                type="number"
                value={bonusAmountInr}
                onChange={(e) => setBonusAmountInr(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Pay Month</label>
              <input
                type="month"
                value={bonusMonth}
                onChange={(e) => setBonusMonth(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Trigger</label>
            <input
              type="text"
              value={bonusTrigger}
              onChange={(e) => setBonusTrigger(e.target.value)}
              placeholder="Milestone / Festival / Ship"
              className={`w-full px-3 py-1.5 rounded ${t.input}`}
              required
            />
          </div>
          {error && <p className="text-xs font-medium underline">{error}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowBonusModal(false)}
              className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-4 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
            >
              Save Bonus
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
