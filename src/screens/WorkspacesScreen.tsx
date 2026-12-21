import { useCallback, useEffect, useMemo, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useTheme } from '../components/ThemeContext';
import {
  StudioDatabase,
  buildAiExportPayload,
  createDraft,
  diffDraft,
  getLastPushBackup,
  importAiIntoDraft,
  pushDraft,
  studioDb,
  undoLastPush,
  type DraftChange,
} from '../db/studioDb';
import {
  LEAN_DB,
  MAIN_DB,
  PUSH_TABLES,
  activeDbName,
  isLeanWorkspace,
  listDrafts,
  saveDrafts,
  switchTo,
  type Draft,
} from '../db/workspaces';
import { getActiveVaultProfile, setActiveVaultProfile } from '../vault/runtimeVault';
import type { PushBackupRecord } from '../types/models';
import { downloadTextFile } from '../utils/csv';
import { formatDateDDMMMYYYY, formatINR, formatMonthMMMYYYY } from '../utils/format';

const SECTION_LABELS: Record<(typeof PUSH_TABLES)[number], string> = {
  people: 'Team Members',
  salaryChanges: 'Salary Changes',
  bonuses: 'Bonuses',
  incentives: 'Milestone Incentives',
  advances: 'Advances',
  incomes: 'Income',
  expenses: 'Expenses',
  runningCosts: 'Running Costs',
  assets: 'Hardware & Assets',
  priceQuotes: 'Price Quotes',
  hardwareCartItems: 'Hardware Procurement Cart',
  defects: 'Defects',
  stages: 'Funding Stages',
};

const MONEY_FIELDS = new Set([
  'monthlyGross',
  'tdsMonthly',
  'oldGross',
  'newGross',
  'amount',
  'monthlyRecovery',
  'balance',
  'GST',
  'unitPrice',
  'price',
  'repairCost',
]);

const FIELD_LABELS: Record<string, string> = {
  employeeCode: 'Employee ID',
  name: 'Name',
  role: 'Role',
  department: 'Department',
  joinDate: 'Join Date',
  exitDate: 'Exit Date',
  status: 'Status',
  monthlyGross: 'Monthly Gross',
  basicPercent: 'Basic %',
  tdsMonthly: 'Monthly TDS',
  bankRefLast4: 'Bank Ref (Last 4)',
  pcAsset: 'Assigned PC',
  person: 'Person',
  oldGross: 'Previous Gross',
  newGross: 'New Gross',
  effectiveDate: 'Effective Date',
  reason: 'Reason',
  decidedOn: 'Decided On',
  nextReviewDate: 'Next Review Date',
  amount: 'Amount',
  trigger: 'Trigger',
  payMonth: 'Pay Month',
  date: 'Date',
  monthlyRecovery: 'Monthly Recovery',
  balance: 'Balance',
  source: 'Source',
  type: 'Type',
  stage: 'Stage',
  GST: 'GST',
  category: 'Category',
  vendor: 'Vendor',
  paymentMethod: 'Payment Method',
  invoiceNo: 'Invoice No',
  paidDate: 'Paid Date',
  frequency: 'Frequency',
  dueDay: 'Due Day',
  startDate: 'Start Date',
  endDate: 'End Date',
  autoRenew: 'Auto-Renew',
  annualIncreasePercent: 'Yearly Increase %',
  tag: 'Tag',
  make: 'Make',
  model: 'Model',
  specs: 'Specs',
  quantity: 'Quantity',
  unitPrice: 'Unit Price',
  serialNo: 'Serial No',
  buyDate: 'Buy Date',
  warrantyEnd: 'Warranty End',
  assignedTo: 'Assigned To',
  item: 'Item',
  shop: 'Shop',
  price: 'Price',
  link: 'Link',
  dateChecked: 'Date Checked',
  inStock: 'In Stock',
  validUntil: 'Valid Until',
  asset: 'Asset',
  reportedDate: 'Reported Date',
  reportedBy: 'Reported By',
  title: 'Title',
  description: 'Description',
  severity: 'Severity',
  warrantyClaim: 'Warranty Claim',
  repairCost: 'Repair Cost',
  downtimeDays: 'Downtime (Days)',
  closedDate: 'Closed Date',
  gate: 'Milestone Gate',
  notes: 'Notes',
  archived: 'Archived',
};

interface WorkspacesScreenProps {
  onRefresh?: () => void;
}

export function WorkspacesScreen({ onRefresh }: WorkspacesScreenProps) {
  const t = useTheme();
  const [drafts, setDrafts] = useState<Draft[]>(listDrafts());
  const [name, setName] = useState('');
  const [hideSalaries, setHideSalaries] = useState(true);
  const [review, setReview] = useState<{ draft: Draft; changes: DraftChange[] } | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [lastPush, setLastPush] = useState<PushBackupRecord | null>(null);
  const [lookups, setLookups] = useState<{
    people: Map<string, string>;
    assets: Map<string, string>;
    stages: Map<string, string>;
  }>({ people: new Map(), assets: new Map(), stages: new Map() });

  const [confirmDiscard, setConfirmDiscard] = useState<Draft | null>(null);
  const [confirmPush, setConfirmPush] = useState(false);
  const [confirmUndo, setConfirmUndo] = useState(false);
  const [confirmResetLean, setConfirmResetLean] = useState(false);

  const active = activeDbName();
  const isLean = isLeanWorkspace(active);

  async function handleResetLeanPlan() {
    setConfirmResetLean(false);
    const prevProfile = getActiveVaultProfile();
    await run(async () => {
      setActiveVaultProfile('lean');
      const leanGateway = new StudioDatabase(LEAN_DB);
      await leanGateway.resetToBaseline(true);
      if (isLean) {
        onRefresh?.();
        await loadMeta();
      } else {
        setActiveVaultProfile(prevProfile);
      }
      setMessage('Lean Plan workspace reset to encrypted Lean baseline. Main was not touched.');
    });
  }

  const loadMeta = useCallback(async () => {
    const [backup, people, assets, stages] = await Promise.all([
      getLastPushBackup(),
      studioDb.listPeople(true),
      studioDb.listAssets(true),
      studioDb.listStages(),
    ]);
    setLastPush(backup);
    setLookups({
      people: new Map(people.map((p) => [p.id, p.name])),
      assets: new Map(assets.map((a) => [a.id, `${a.tag} (${a.model})`])),
      stages: new Map(stages.map((s) => [s.id, s.name])),
    });
  }, []);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const run = (job: () => Promise<void>) => {
    setErrorMsg('');
    setMessage('');
    void job().catch((e) => setErrorMsg(e instanceof Error ? e.message : String(e)));
  };

  function formatFriendlyValue(field: string, value: unknown): string {
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'number' && MONEY_FIELDS.has(field)) {
      return formatINR(value);
    }
    if (field === 'basicPercent' || field === 'annualIncreasePercent') {
      return `${value}%`;
    }
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (typeof value === 'string') {
      if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return formatDateDDMMMYYYY(value);
      if (/^\d{4}-\d{2}$/.test(value)) return formatMonthMMMYYYY(value);
      if (field === 'person' || field === 'assignedTo') {
        return lookups.people.get(value) ?? value;
      }
      if (field === 'asset' || field === 'pcAsset') {
        return lookups.assets.get(value) ?? value;
      }
      if (field === 'stage') {
        return lookups.stages.get(value) ?? value;
      }
      return value;
    }
    if (typeof value === 'object') {
      return Object.entries(value as Record<string, unknown>)
        .filter(([, v]) => v !== '' && v !== null && v !== undefined)
        .map(([k, v]) => `${k}: ${String(v)}`)
        .join(', ') || '—';
    }
    return String(value);
  }

  function recordTitle(c: DraftChange): string {
    return (
      c.record.name ??
      c.record.title ??
      c.record.vendor ??
      (c.record.tag ? `${c.record.tag} — ${c.record.model ?? ''}` : null) ??
      (c.record.person ? lookups.people.get(c.record.person) : null) ??
      c.record.item ??
      c.record.id
    );
  }

  function changedFields(c: DraftChange): Array<{ label: string; text: string }> {
    const keys = Object.keys(c.record).filter(
      (k) =>
        !['id', 'created', 'updated', 'attachments', 'photos'].includes(k) &&
        JSON.stringify(c.record[k]) !== JSON.stringify(c.before?.[k]),
    );
    return keys.map((k) => {
      const label = FIELD_LABELS[k] ?? k;
      const nextText = formatFriendlyValue(k, c.record[k]);
      const prevText = c.before ? formatFriendlyValue(k, c.before[k]) : '';
      return {
        label,
        text: c.before ? `${prevText} → ${nextText}` : nextText,
      };
    });
  }

  const groupedChanges = useMemo(() => {
    if (!review) return [];
    const groups = new Map<(typeof PUSH_TABLES)[number], DraftChange[]>();
    for (const c of review.changes) {
      const list = groups.get(c.table) ?? [];
      list.push(c);
      groups.set(c.table, list);
    }
    return Array.from(groups.entries());
  }, [review]);

  async function handleExportForAi() {
    const snap = await studioDb.createReadOnlySnapshot();
    const payload = buildAiExportPayload(snap, { hideSalaries });
    downloadTextFile(
      'draft-for-ai.json',
      JSON.stringify(payload, null, 2),
      'application/json',
    );
    setMessage(
      hideSalaries
        ? 'Exported AI draft file with bank digits removed and salaries hidden.'
        : 'Exported AI draft file with bank digits removed.',
    );
  }

  async function handleImportAi(file: File) {
    const text = await file.text();
    const res = await importAiIntoDraft(active, text);
    const warnNote = res.warnings.length > 0 ? ` (${res.warnings.join(' ')})` : '';
    setMessage(`Imported ${res.importedCounts} record(s) into this draft.${warnNote}`);
    onRefresh?.();
    await loadMeta();
  }

  async function handleConfirmedPush() {
    setConfirmPush(false);
    if (!review) return;
    await run(async () => {
      const selected = review.changes.filter((c) => picked.has(c.key) && !c.blocked);
      const count = await pushDraft(selected, review.draft.name, review.draft.id);
      setMessage(
        `Pushed ${count} verified change(s) to Main. An automatic backup of Main was saved (use Undo Last Push if needed).`,
      );
      setReview(null);
      setPicked(new Set());
      await loadMeta();
      onRefresh?.();
    });
  }

  async function handleConfirmedUndo() {
    setConfirmUndo(false);
    await run(async () => {
      const res = await undoLastPush();
      setMessage(
        `Restored Main to its state before "${res.draftName}" (${formatDateDDMMMYYYY(res.restoredFrom)}).`,
      );
      await loadMeta();
      onRefresh?.();
    });
  }

  return (
    <div className="space-y-4 text-sm">
      {/* Built-in Scenario Workspaces */}
      <div className={`${t.card} space-y-3`}>
        <div className="space-y-1">
          <h3 className="text-sm font-semibold">Built-in Scenario Workspaces</h3>
          <p className={`text-xs ${t.muted}`}>
            Switch cleanly between your Main plan and the isolated Lean Plan. Switching updates team, payroll, hardware manifest, running costs, and the 5-year model from the encrypted vault with zero reload.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className={`border rounded-xl p-3.5 ${t.surfaceMuted} flex flex-col justify-between gap-3`}>
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">Main Studio Plan</p>
                {active === MAIN_DB && (
                  <span className={`px-2 py-0.5 text-[10px] ${t.badgeSuccess}`}>Active</span>
                )}
              </div>
              <p className={`text-xs ${t.muted}`}>
                Primary studio baseline database. Protected from automatic pushes by scenario workspaces.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {active !== MAIN_DB && (
                <button
                  type="button"
                  onClick={() => switchTo(MAIN_DB)}
                  className={`px-3 py-1.5 text-xs ${t.btnPrimary} cursor-pointer`}
                >
                  Open Main
                </button>
              )}
            </div>
          </div>

          <div className={`border rounded-xl p-3.5 ${t.surfaceMuted} flex flex-col justify-between gap-3`}>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold">Lean Plan (2nd Workspace)</p>
                <div className="flex items-center gap-1.5">
                  <span className={`px-2 py-0.5 text-[10px] ${t.badge}`}>Isolated · Never pushes to Main</span>
                  {isLean && (
                    <span className={`px-2 py-0.5 text-[10px] ${t.badgeSuccess}`}>Active</span>
                  )}
                </div>
              </div>
              <p className={`text-xs ${t.muted}`}>
                Separate IndexedDB database &amp; encrypted Lean vault profile (expanded roster, leaner seats, adjusted allowances &amp; policies).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!isLean && (
                <button
                  type="button"
                  onClick={() => switchTo(LEAN_DB)}
                  className={`px-3 py-1.5 text-xs ${t.btnPrimary} cursor-pointer`}
                >
                  Open Lean Plan
                </button>
              )}
              <button
                type="button"
                onClick={() => setConfirmResetLean(true)}
                className={`px-3 py-1.5 text-xs ${t.btnSecondary} cursor-pointer`}
              >
                Reset Lean Plan
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className={`${t.card} space-y-3`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold">Safe Draft Workspaces for AI</h3>
            <p className={`text-xs ${t.muted}`}>
              1. Create a draft copy of Main. 2. Open it and export for AI (or edit safely). 3. Import AI values back into the draft. 4. Review changes by section and push only what you verify.
            </p>
          </div>
          {lastPush && (
            <button
              type="button"
              onClick={() => setConfirmUndo(true)}
              className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer shrink-0`}
            >
              Undo Last Push ({formatDateDDMMMYYYY(lastPush.pushedAt)})
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            className={`px-3 py-1.5 text-xs rounded w-56 ${t.input}`}
            placeholder="New draft name (e.g. Q1 Hardware)"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button
            type="button"
            className={`px-3 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer disabled:opacity-40`}
            disabled={!name.trim()}
            onClick={() =>
              run(async () => {
                await createDraft(name.trim());
                setName('');
                setDrafts(listDrafts());
                setMessage('Created new draft workspace from Main.');
              })
            }
          >
            Create Draft from Main
          </button>

          {active !== MAIN_DB && (
            <>
              <button
                type="button"
                className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
                onClick={() => switchTo(MAIN_DB)}
              >
                Back to Main
              </button>
              <button
                type="button"
                className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
                onClick={() => run(handleExportForAi)}
              >
                Export for AI
              </button>
              <label className={`flex items-center gap-1.5 text-xs ${t.muted} cursor-pointer`}>
                <input
                  type="checkbox"
                  checked={hideSalaries}
                  onChange={(e) => setHideSalaries(e.target.checked)}
                />
                Hide salaries in AI export
              </label>
              <label className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}>
                Import AI File
                <input
                  type="file"
                  accept=".json,application/json"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void run(() => handleImportAi(f));
                  }}
                />
              </label>
            </>
          )}
        </div>
      </div>

      {message && (
        <div role="status" className={`p-3 border rounded ${t.surfaceMuted} text-xs font-medium`}>
          {message}
        </div>
      )}
      {errorMsg && (
        <div
          role="alert"
          className={`p-3 border rounded ${t.surface} text-xs font-medium whitespace-pre-line underline`}
        >
          {errorMsg}
        </div>
      )}

      {drafts.length === 0 ? (
        <div className={`${t.card} py-10 text-center space-y-1.5`}>
          <p className="text-sm font-medium">No draft workspaces yet</p>
          <p className={`text-xs ${t.muted}`}>
            Enter a name above and click &ldquo;Create Draft from Main&rdquo; to copy your studio data into an isolated workspace.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {drafts.map((d) => (
            <div
              key={d.id}
              className={`flex flex-wrap items-center gap-2 border rounded p-3 ${t.surface}`}
            >
              <div className="mr-auto">
                <p className="text-sm font-semibold">
                  {d.name}
                  {d.id === active && (
                    <span className={`ml-2 px-2 py-0.5 text-[11px] rounded ${t.badgeStrong}`}>
                      Open now
                    </span>
                  )}
                </p>
                <p className={`text-xs ${t.muted}`}>
                  Created {formatDateDDMMMYYYY(d.created)}
                </p>
              </div>
              {d.id !== active && (
                <button
                  type="button"
                  className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
                  onClick={() => switchTo(d.id)}
                >
                  Open
                </button>
              )}
              <button
                type="button"
                className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
                onClick={() =>
                  run(async () => {
                    const changes = await diffDraft(d);
                    setReview({ draft: d, changes });
                    setPicked(new Set());
                    if (changes.length === 0) {
                      setMessage(`"${d.name}" currently matches Main with 0 changes.`);
                    }
                  })
                }
              >
                Review Changes
              </button>
              <button
                type="button"
                className={`px-3 py-1.5 text-xs rounded ${t.btnDanger} cursor-pointer`}
                onClick={() => {
                  if (d.id === active) {
                    setErrorMsg('Switch back to Main before discarding the open draft.');
                    return;
                  }
                  setConfirmDiscard(d);
                }}
              >
                Discard
              </button>
            </div>
          ))}
        </div>
      )}

      {review && (
        <div className={`${t.card} space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">
                Review &ldquo;{review.draft.name}&rdquo;: {review.changes.length} change(s)
              </h3>
              <p className={`text-xs ${t.muted}`}>
                Nothing is selected by default. Deletions are never pushed.
              </p>
            </div>
            <button
              type="button"
              className={`px-4 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer disabled:opacity-40`}
              disabled={picked.size === 0}
              onClick={() => setConfirmPush(true)}
            >
              Push {picked.size} Verified Change(s) to Main
            </button>
          </div>

          {groupedChanges.map(([table, list]) => {
            const selectable = list.filter((c) => !c.blocked);
            const allSelected =
              selectable.length > 0 && selectable.every((c) => picked.has(c.key));
            return (
              <div key={table} className={`border rounded p-3 ${t.surfaceMuted} space-y-2`}>
                <div className="flex items-center justify-between border-b pb-2 border-current/10">
                  <span className="text-xs font-semibold">
                    {SECTION_LABELS[table]} ({list.length})
                  </span>
                  {selectable.length > 0 && (
                    <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={() => {
                          const next = new Set(picked);
                          if (allSelected) {
                            selectable.forEach((c) => next.delete(c.key));
                          } else {
                            selectable.forEach((c) => next.add(c.key));
                          }
                          setPicked(next);
                        }}
                      />
                      Select all
                    </label>
                  )}
                </div>

                <div className="space-y-2">
                  {list.map((c) => (
                    <label
                      key={c.key}
                      className={`flex gap-2.5 border rounded p-2.5 ${t.surface} cursor-pointer`}
                    >
                      <input
                        type="checkbox"
                        disabled={Boolean(c.blocked)}
                        checked={picked.has(c.key)}
                        onChange={() => {
                          const next = new Set(picked);
                          if (next.has(c.key)) next.delete(c.key);
                          else next.add(c.key);
                          setPicked(next);
                        }}
                      />
                      <div className="min-w-0 flex-1 space-y-1 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`px-1.5 py-0.5 text-[10px] rounded ${t.badge}`}>
                            {c.before ? 'Edited' : 'New'}
                          </span>
                          <span className="font-semibold">{recordTitle(c)}</span>
                          {c.blocked && (
                            <span className="underline">Blocked: {c.blocked}</span>
                          )}
                        </div>
                        <div className="space-y-0.5">
                          {changedFields(c).map((f) => (
                            <p key={f.label} className={t.muted}>
                              <span className="font-medium">{f.label}:</span> {f.text}
                            </p>
                          ))}
                        </div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={confirmPush}
        title="Push Verified Changes to Main?"
        message={`This will apply ${picked.size} verified change(s) to Main. An automatic backup of Main will be taken first so you can undo this push if needed.`}
        confirmLabel="Push to Main"
        onCancel={() => setConfirmPush(false)}
        onConfirm={() => void handleConfirmedPush()}
      />

      <ConfirmDialog
        open={confirmResetLean}
        title="Reset Lean Plan Workspace?"
        message="This resets the isolated Lean Plan database back to its encrypted Lean Plan baseline. Your Main studio database is never touched."
        confirmLabel="Reset Lean Plan"
        cancelLabel="Cancel"
        onCancel={() => setConfirmResetLean(false)}
        onConfirm={() => void handleResetLeanPlan()}
      />

      <ConfirmDialog
        open={confirmUndo}
        title="Undo Last Push to Main?"
        message={`This restores Main to the automatic backup saved before pushing "${lastPush?.draftName ?? ''}". Any official ID numbers already issued are never reused.`}
        confirmLabel="Undo Last Push"
        onCancel={() => setConfirmUndo(false)}
        onConfirm={() => void handleConfirmedUndo()}
      />

      <ConfirmDialog
        open={Boolean(confirmDiscard)}
        title={`Discard Draft "${confirmDiscard?.name ?? ''}"?`}
        message="Discarding permanently deletes this draft copy. Main will not be affected."
        confirmLabel="Discard Draft"
        onCancel={() => setConfirmDiscard(null)}
        onConfirm={() => {
          const target = confirmDiscard;
          setConfirmDiscard(null);
          if (!target) return;
          saveDrafts(drafts.filter((x) => x.id !== target.id));
          indexedDB.deleteDatabase(target.id);
          setDrafts(listDrafts());
          if (review?.draft.id === target.id) setReview(null);
          setMessage(`Discarded draft "${target.name}".`);
        }}
      />
    </div>
  );
}
