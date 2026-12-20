import { useMemo, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DataTable, type ColumnDef, type FilterDef } from '../components/DataTable';
import { Modal } from '../components/Modal';
import { ReadOnlyField } from '../components/ReadOnlyField';
import { useTheme } from '../components/ThemeContext';
import { studioDb } from '../db/studioDb';
import type { Asset, Defect, DefectSeverity, DefectStatus } from '../types/models';
import { formatDateDDMMMYYYY, formatINR, inrToPaise, paiseToInr } from '../utils/format';
import { useBeforeUnloadWarning } from '../utils/useUnsavedChanges';

interface DefectsScreenProps {
  defects: Defect[];
  assets: Asset[];
  onQuickAddDefect: () => void;
  onRefresh: () => void;
}

const STATUSES: DefectStatus[] = ['open', 'sent', 'fixed', 'replaced', 'closed'];

export function DefectsScreen({
  defects,
  assets,
  onQuickAddDefect,
  onRefresh,
}: DefectsScreenProps) {
  const t = useTheme();
  const [view, setView] = useState<'board' | 'table'>('board');
  const [selectedDefect, setSelectedDefect] = useState<Defect | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [status, setStatus] = useState<DefectStatus>('open');
  const [severity, setSeverity] = useState<DefectSeverity>('medium');
  const [repairCostInr, setRepairCostInr] = useState('0');
  const [downtimeDays, setDowntimeDays] = useState('0');
  const [vendor, setVendor] = useState('');
  const [closedDate, setClosedDate] = useState('');
  const [pendingDiscard, setPendingDiscard] = useState<(() => void) | null>(null);

  const assetById = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);

  const defectCountByAsset = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of defects) {
      if (d.archived) continue;
      map.set(d.asset, (map.get(d.asset) ?? 0) + 1);
    }
    return map;
  }, [defects]);

  const activeDefects = useMemo(() => defects.filter((d) => !d.archived), [defects]);
  const totalRepairCost = activeDefects.reduce((s, d) => s + d.repairCost, 0);
  const totalDowntime = activeDefects.reduce((s, d) => s + d.downtimeDays, 0);
  const flaggedAssets = Array.from(defectCountByAsset.entries()).filter(
    ([, count]) => count >= 2,
  );

  const isDirty = Boolean(
    isEditing &&
      selectedDefect &&
      (status !== selectedDefect.status ||
        severity !== selectedDefect.severity ||
        inrToPaise(Number(repairCostInr || 0)) !== selectedDefect.repairCost ||
        Number(downtimeDays || 0) !== selectedDefect.downtimeDays ||
        vendor.trim() !== selectedDefect.vendor ||
        (closedDate || null) !== selectedDefect.closedDate),
  );

  useBeforeUnloadWarning(isDirty);

  function guardUnsaved(action: () => void) {
    if (isDirty) {
      setPendingDiscard(() => action);
    } else {
      action();
    }
  }

  function openDefect(d: Defect) {
    setSelectedDefect(d);
    setIsEditing(false);
    setStatus(d.status);
    setSeverity(d.severity);
    setRepairCostInr(String(paiseToInr(d.repairCost)));
    setDowntimeDays(String(d.downtimeDays));
    setVendor(d.vendor);
    setClosedDate(d.closedDate ?? '');
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDefect) return;
    await studioDb.updateDefect(selectedDefect.id, {
      status,
      severity,
      repairCost: inrToPaise(Number(repairCostInr || 0)),
      downtimeDays: Number(downtimeDays || 0),
      vendor: vendor.trim(),
      closedDate:
        closedDate ||
        (status === 'closed' || status === 'fixed' || status === 'replaced'
          ? new Date().toISOString().slice(0, 10)
          : null),
    });
    setIsEditing(false);
    setSelectedDefect(null);
    onRefresh();
  }

  const columns: ColumnDef<Defect>[] = [
    {
      key: 'date',
      header: 'Reported',
      sortValue: (r) => r.reportedDate,
      csvValue: (r) => r.reportedDate,
      render: (r) => <span className="whitespace-nowrap">{formatDateDDMMMYYYY(r.reportedDate)}</span>,
    },
    {
      key: 'asset',
      header: 'Asset',
      sortValue: (r) => assetById.get(r.asset)?.tag ?? r.asset,
      csvValue: (r) => assetById.get(r.asset)?.tag ?? r.asset,
      render: (r) => {
        const asset = assetById.get(r.asset);
        const count = defectCountByAsset.get(r.asset) ?? 0;
        return (
          <div>
            <span className="font-mono text-xs">{asset?.tag ?? r.asset}</span>
            {count >= 2 && (
              <span className={`ml-1.5 px-1.5 py-0.5 text-[10px] rounded ${t.badgeStrong}`}>
                {count}x Repeat Defect
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'title',
      header: 'Issue',
      sortValue: (r) => r.title,
      csvValue: (r) => r.title,
      render: (r) => (
        <div>
          <p className="font-medium">{r.title}</p>
          <p className={`text-xs ${t.muted}`}>By {r.reportedBy}</p>
        </div>
      ),
    },
    {
      key: 'severity',
      header: 'Severity',
      sortValue: (r) => r.severity,
      csvValue: (r) => r.severity,
      render: (r) => (
        <span
          className={`px-2 py-0.5 text-xs ${
            r.severity === 'blocker' || r.severity === 'high'
              ? t.badgeDanger
              : r.severity === 'medium'
                ? t.badgeWarning
                : t.badgeInfo
          }`}
        >
          {r.severity}
        </span>
      ),
    },
    {
      key: 'cost',
      header: 'Repair Cost',
      align: 'right',
      sortValue: (r) => r.repairCost,
      csvValue: (r) => paiseToInr(r.repairCost),
      render: (r) => <span className="font-mono">{formatINR(r.repairCost)}</span>,
    },
    {
      key: 'downtime',
      header: 'Downtime',
      align: 'right',
      sortValue: (r) => r.downtimeDays,
      csvValue: (r) => r.downtimeDays,
      render: (r) => <span className="font-mono">{r.downtimeDays}d</span>,
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (r) => r.status,
      csvValue: (r) => r.status,
      render: (r) => (
        <span
          className={`px-2 py-0.5 text-xs ${
            r.status === 'fixed' || r.status === 'closed' || r.status === 'replaced'
              ? t.badgeSuccess
              : r.status === 'open'
                ? t.badgeDanger
                : t.badgeWarning
          }`}
        >
          {r.status}
        </span>
      ),
    },
  ];

  const filters: FilterDef<Defect>[] = [
    {
      id: 'status',
      label: 'Status',
      options: STATUSES.map((s) => ({ value: s, label: s })),
      match: (r, v) => r.status === v,
    },
    {
      id: 'severity',
      label: 'Severity',
      options: [
        { value: 'low', label: 'Low' },
        { value: 'medium', label: 'Medium' },
        { value: 'high', label: 'High' },
        { value: 'blocker', label: 'Blocker' },
      ],
      match: (r, v) => r.severity === v,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className={`p-3.5 border rounded ${t.surface}`}>
          <p className={`text-xs ${t.muted}`}>Total Defects</p>
          <p className="text-xl font-semibold font-mono mt-0.5">{activeDefects.length}</p>
        </div>
        <div className={`p-3.5 border rounded ${t.surface}`}>
          <p className={`text-xs ${t.muted}`}>Repair Cost Total</p>
          <p className="text-xl font-semibold font-mono mt-0.5">{formatINR(totalRepairCost)}</p>
        </div>
        <div className={`p-3.5 border rounded ${t.surface}`}>
          <p className={`text-xs ${t.muted}`}>Downtime Total</p>
          <p className="text-xl font-semibold font-mono mt-0.5">{totalDowntime} days</p>
        </div>
        <div className={`p-3.5 border rounded ${t.surface}`}>
          <p className={`text-xs ${t.muted}`}>Assets w/ 2+ Defects</p>
          <p className="text-xl font-semibold font-mono mt-0.5">{flaggedAssets.length}</p>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setView('board')}
            className={`px-3 py-1.5 text-xs rounded cursor-pointer ${
              view === 'board' ? t.tabActive : t.tabInactive
            }`}
          >
            Board by Status
          </button>
          <button
            type="button"
            onClick={() => setView('table')}
            className={`px-3 py-1.5 text-xs rounded cursor-pointer ${
              view === 'table' ? t.tabActive : t.tabInactive
            }`}
          >
            History Table
          </button>
        </div>
        <button
          type="button"
          onClick={onQuickAddDefect}
          className={`px-3 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
        >
          + Report Defect
        </button>
      </div>

      {view === 'board' ? (
        activeDefects.length === 0 ? (
          <div className={`${t.card} py-10 text-center space-y-2`}>
            <p className="text-sm font-medium">No hardware defects reported yet</p>
            <p className={`text-xs ${t.muted}`}>
              Click &ldquo;+ Report Defect&rdquo; in the top right when any PC, monitor, or studio equipment fails.
            </p>
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          {STATUSES.map((st) => {
            const list = activeDefects.filter((d) => d.status === st);
            return (
              <div key={st} className={`border rounded p-3 ${t.surface} space-y-2`}>
                <div className={`flex items-center justify-between pb-2 border-b ${t.border}`}>
                  <span className="text-xs font-semibold uppercase tracking-wider">{st}</span>
                  <span className={`px-1.5 py-0.5 text-[11px] rounded ${t.badge}`}>{list.length}</span>
                </div>
                <div className="space-y-2">
                  {list.map((d) => {
                    const asset = assetById.get(d.asset);
                    const repeat = (defectCountByAsset.get(d.asset) ?? 0) >= 2;
                    return (
                      <div
                        key={d.id}
                        onClick={() => openDefect(d)}
                        className={`p-2.5 border rounded ${t.surfaceMuted} cursor-pointer hover:opacity-85 space-y-1`}
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-mono font-semibold">{asset?.tag ?? d.asset}</span>
                          <span className={`px-1.5 py-0.5 rounded ${t.badge}`}>{d.severity}</span>
                        </div>
                        <p className="text-xs font-medium">{d.title}</p>
                        {repeat && (
                          <span className={`inline-block px-1.5 py-0.5 text-[10px] rounded ${t.badgeStrong}`}>
                            2+ Defects Flag
                          </span>
                        )}
                        <p className={`text-[11px] ${t.muted}`}>
                          {formatINR(d.repairCost)} · {d.downtimeDays}d downtime
                        </p>
                      </div>
                    );
                  })}
                  {list.length === 0 && (
                    <p className={`text-xs ${t.muted} py-4 text-center`}>Empty</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        )
      ) : (
        <DataTable
          title="Defect History"
          rows={defects}
          columns={columns}
          searchPlaceholder="Search defect, asset, reporter..."
          searchText={(r) => `${r.title} ${r.reportedBy} ${assetById.get(r.asset)?.tag ?? ''}`}
          filters={filters}
          onAdd={onQuickAddDefect}
          addLabel="+ Report Defect"
          onEdit={openDefect}
          onRowClick={openDefect}
          actionLabel="View"
          onArchiveToggle={async (r) => {
            await studioDb.updateDefect(r.id, { archived: !r.archived });
            onRefresh();
          }}
          noRecordsMessage='No defects recorded yet. Click "+ Report Defect" to log your first hardware issue.'
          csvFilename="studio-defects.csv"
        />
      )}

      <Modal
        open={Boolean(selectedDefect)}
        title={selectedDefect ? `Defect — ${selectedDefect.title}` : ''}
        subtitle={isEditing ? 'Editing defect record' : 'Read-only view'}
        onClose={() =>
          guardUnsaved(() => {
            setSelectedDefect(null);
            setIsEditing(false);
          })
        }
      >
        {selectedDefect && !isEditing && (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between">
              <p className={`text-xs ${t.muted}`}>Read-only view. Click Edit to update status or repair details.</p>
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
                label="Asset"
                value={assetById.get(selectedDefect.asset)?.tag ?? selectedDefect.asset}
                mono
              />
              <ReadOnlyField
                label="Reported Date"
                value={formatDateDDMMMYYYY(selectedDefect.reportedDate)}
              />
              <ReadOnlyField label="Reported By" value={selectedDefect.reportedBy} />
              <ReadOnlyField label="Severity" value={selectedDefect.severity} />
              <ReadOnlyField label="Status" value={selectedDefect.status} />
              <ReadOnlyField
                label="Warranty Claim"
                value={selectedDefect.warrantyClaim ? 'Yes' : 'No'}
              />
              <ReadOnlyField label="Repair Vendor" value={selectedDefect.vendor} />
              <ReadOnlyField
                label="Repair Cost"
                value={formatINR(selectedDefect.repairCost)}
                mono
              />
              <ReadOnlyField
                label="Downtime"
                value={`${selectedDefect.downtimeDays} day(s)`}
                mono
              />
              <ReadOnlyField
                label="Closed Date"
                value={formatDateDDMMMYYYY(selectedDefect.closedDate)}
              />
              <ReadOnlyField
                label="Description / Notes"
                value={selectedDefect.description || selectedDefect.notes}
                span={2}
              />
            </dl>
            {selectedDefect.photos.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-medium">Photos / Attachments</p>
                <div className="flex flex-wrap gap-2">
                  {selectedDefect.photos.map((ph) =>
                    ph.mimeType.startsWith('image/') && ph.dataUrl ? (
                      <img
                        key={ph.id}
                        src={ph.dataUrl}
                        alt={ph.name}
                        className="h-16 w-16 object-cover rounded border border-current/20"
                      />
                    ) : (
                      <span key={ph.id} className={`px-2 py-1 text-xs rounded ${t.badge}`}>
                        {ph.name}
                      </span>
                    ),
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {selectedDefect && isEditing && (
          <form onSubmit={handleSave} className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as DefectStatus)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                >
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Severity</label>
                <select
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value as DefectSeverity)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="blocker">Blocker</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Repair Cost (₹)</label>
                <input
                  type="number"
                  value={repairCostInr}
                  onChange={(e) => setRepairCostInr(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Downtime (Days)</label>
                <input
                  type="number"
                  step="0.5"
                  value={downtimeDays}
                  onChange={(e) => setDowntimeDays(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Repair Vendor</label>
                <input
                  type="text"
                  value={vendor}
                  onChange={(e) => setVendor(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Closed Date</label>
                <input
                  type="date"
                  value={closedDate}
                  onChange={(e) => setClosedDate(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => guardUnsaved(() => openDefect(selectedDefect))}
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
        message="You have unsaved changes to this defect. Leaving now will discard them."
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
