import { useMemo, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DataTable, type ColumnDef } from '../components/DataTable';
import { Modal } from '../components/Modal';
import { ReadOnlyField } from '../components/ReadOnlyField';
import { useTheme } from '../components/ThemeContext';
import { calculateMonthlyRunningCostTotal } from '../calculations/finance';
import { studioDb } from '../db/studioDb';
import type { Expense, RunningCost, RunningCostFrequency } from '../types/models';
import { formatDateDDMMMYYYY, formatINR, formatMonthMMMYYYY, inrToPaise, paiseToInr } from '../utils/format';
import { useBeforeUnloadWarning } from '../utils/useUnsavedChanges';

interface RunningCostsScreenProps {
  runningCosts: RunningCost[];
  expenses: Expense[];
  selectedMonth: string;
  categories: string[];
  onRefresh: () => void;
}

export function RunningCostsScreen({
  runningCosts,
  expenses,
  selectedMonth,
  categories,
  onRefresh,
}: RunningCostsScreenProps) {
  const t = useTheme();
  const [view, setView] = useState<'schedule' | 'calendar'>('schedule');
  const [editing, setEditing] = useState<RunningCost | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [historyItem, setHistoryItem] = useState<RunningCost | null>(null);
  const [newPriceInr, setNewPriceInr] = useState('');
  const [priceReason, setPriceReason] = useState('');
  const [pendingDiscard, setPendingDiscard] = useState<(() => void) | null>(null);

  // Form fields
  const [name, setName] = useState('');
  const [category, setCategory] = useState(categories[0] ?? 'Rent & Facility');
  const [amountInr, setAmountInr] = useState('');
  const [frequency, setFrequency] = useState<RunningCostFrequency>('monthly');
  const [dueDay, setDueDay] = useState('5');
  const [vendor, setVendor] = useState('');
  const [autoRenew, setAutoRenew] = useState(true);
  const [increasePct, setIncreasePct] = useState('4');

  const isDirty = Boolean(
    showAdd &&
      isEditing &&
      editing &&
      (name.trim() !== editing.name ||
        category !== editing.category ||
        inrToPaise(Number(amountInr || 0)) !== editing.amount ||
        frequency !== editing.frequency ||
        Number(dueDay || 5) !== editing.dueDay ||
        vendor.trim() !== editing.vendor ||
        autoRenew !== editing.autoRenew ||
        Number(increasePct || 0) !== editing.annualIncreasePercent),
  );

  useBeforeUnloadWarning(isDirty);

  function guardUnsaved(action: () => void) {
    if (isDirty) {
      setPendingDiscard(() => action);
    } else {
      action();
    }
  }

  const monthlyTotal = useMemo(
    () => calculateMonthlyRunningCostTotal(runningCosts),
    [runningCosts],
  );

  const paidThisMonthIds = useMemo(
    () =>
      new Set(
        expenses
          .filter(
            (e) =>
              !e.archived &&
              e.runningCostId &&
              e.date.slice(0, 7) === selectedMonth &&
              e.paidDate !== null,
          )
          .map((e) => e.runningCostId!),
      ),
    [expenses, selectedMonth],
  );

  function openAdd() {
    setEditing(null);
    setIsEditing(true);
    setName('');
    setCategory(categories[0] ?? 'Rent & Facility');
    setAmountInr('');
    setFrequency('monthly');
    setDueDay('5');
    setVendor('');
    setAutoRenew(true);
    setIncreasePct('4');
    setShowAdd(true);
  }

  function openView(rc: RunningCost) {
    setEditing(rc);
    setIsEditing(false);
    setName(rc.name);
    setCategory(rc.category);
    setAmountInr(String(paiseToInr(rc.amount)));
    setFrequency(rc.frequency);
    setDueDay(String(rc.dueDay));
    setVendor(rc.vendor);
    setAutoRenew(rc.autoRenew);
    setIncreasePct(String(rc.annualIncreasePercent));
    setShowAdd(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const amt = inrToPaise(Number(amountInr || 0));
    if (editing) {
      await studioDb.updateRunningCost(editing.id, {
        name: name.trim(),
        category,
        amount: amt,
        frequency,
        dueDay: Number(dueDay),
        vendor: vendor.trim(),
        autoRenew,
        annualIncreasePercent: Number(increasePct || 0),
      });
    } else {
      const today = new Date().toISOString().slice(0, 10);
      await studioDb.createRunningCost({
        name: name.trim(),
        category,
        amount: amt,
        frequency,
        dueDay: Number(dueDay),
        startDate: today,
        endDate: null,
        vendor: vendor.trim(),
        autoRenew,
        annualIncreasePercent: Number(increasePct || 0),
        priceHistory: [{ date: today, amount: amt, reason: 'Initial schedule' }],
      });
    }
    setShowAdd(false);
    setIsEditing(false);
    onRefresh();
  }

  async function handleMarkPaid(rc: RunningCost) {
    const dueStr = `${selectedMonth}-${String(Math.min(28, rc.dueDay)).padStart(2, '0')}`;
    await studioDb.createExpense({
      date: dueStr,
      amount: rc.amount,
      GST: 0,
      category: rc.category,
      vendor: rc.vendor || rc.name,
      paymentMethod: 'Bank Transfer',
      invoiceNo: `RC-${selectedMonth}-${rc.dueDay}`,
      paidDate: dueStr,
      runningCostId: rc.id,
      notes: `Marked paid from Running Cost: ${rc.name}`,
    });
    onRefresh();
  }

  async function handleUpdatePrice(e: React.FormEvent) {
    e.preventDefault();
    if (!historyItem) return;
    const nextAmt = inrToPaise(Number(newPriceInr));
    const today = new Date().toISOString().slice(0, 10);
    await studioDb.updateRunningCost(historyItem.id, {
      amount: nextAmt,
      priceHistory: [
        ...historyItem.priceHistory,
        { date: today, amount: nextAmt, reason: priceReason.trim() || 'Price update' },
      ],
    });
    setHistoryItem(null);
    setNewPriceInr('');
    setPriceReason('');
    onRefresh();
  }

  const columns: ColumnDef<RunningCost>[] = [
    {
      key: 'name',
      header: 'Item',
      sortValue: (r) => r.name,
      csvValue: (r) => r.name,
      render: (r) => (
        <div>
          <p className="font-medium">{r.name}</p>
          <p className={`text-xs ${t.muted}`}>{r.vendor} · {r.category}</p>
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Monthly / Cycle',
      align: 'right',
      sortValue: (r) => r.amount,
      csvValue: (r) => paiseToInr(r.amount),
      render: (r) => (
        <span className="font-mono">
          {formatINR(r.amount)} / {r.frequency}
        </span>
      ),
    },
    {
      key: 'yearly',
      header: 'Yearly (Yr 1)',
      align: 'right',
      sortValue: (r) =>
        r.frequency === 'monthly'
          ? r.amount * 12
          : r.frequency === 'quarterly'
            ? r.amount * 4
            : r.amount,
      csvValue: (r) =>
        paiseToInr(
          r.frequency === 'monthly'
            ? r.amount * 12
            : r.frequency === 'quarterly'
              ? r.amount * 4
              : r.amount,
        ),
      render: (r) => (
        <span className="font-mono">
          {formatINR(
            r.frequency === 'monthly'
              ? r.amount * 12
              : r.frequency === 'quarterly'
                ? r.amount * 4
                : r.amount,
          )}
        </span>
      ),
    },
    {
      key: 'inc',
      header: 'Yearly +%',
      align: 'right',
      sortValue: (r) => r.annualIncreasePercent,
      csvValue: (r) => r.annualIncreasePercent,
      render: (r) => <span className="font-mono">{r.annualIncreasePercent}%</span>,
    },
    {
      key: 'due',
      header: 'Due Day',
      sortValue: (r) => r.dueDay,
      csvValue: (r) => r.dueDay,
      render: (r) => <span>Day {r.dueDay}</span>,
    },
    {
      key: 'pay',
      header: formatMonthMMMYYYY(selectedMonth),
      render: (r) => {
        const isPaid = paidThisMonthIds.has(r.id);
        return (
          <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
            {isPaid ? (
              <span className={`px-2 py-0.5 text-xs rounded ${t.badgeStrong}`}>Paid</span>
            ) : (
              <button
                type="button"
                onClick={() => handleMarkPaid(r)}
                className={`px-2 py-1 text-xs rounded ${t.btnSecondary} cursor-pointer`}
              >
                Mark Paid
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setHistoryItem(r);
                setNewPriceInr(String(paiseToInr(r.amount)));
              }}
              className={`px-2 py-1 text-xs rounded ${t.btnSecondary} cursor-pointer`}
            >
              History
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setView('schedule')}
            className={`px-3 py-1.5 text-xs rounded cursor-pointer ${
              view === 'schedule' ? t.tabActive : t.tabInactive
            }`}
          >
            Monthly & Yearly View
          </button>
          <button
            type="button"
            onClick={() => setView('calendar')}
            className={`px-3 py-1.5 text-xs rounded cursor-pointer ${
              view === 'calendar' ? t.tabActive : t.tabInactive
            }`}
          >
            Due Calendar ({formatMonthMMMYYYY(selectedMonth)})
          </button>
        </div>

        <div className={`text-xs ${t.muted}`}>
          Monthly Equivalent: <span className="font-mono font-semibold">{formatINR(monthlyTotal)}</span> ·
          Annualized: <span className="font-mono font-semibold">{formatINR(monthlyTotal * 12)}</span>
        </div>
      </div>

      {view === 'schedule' ? (
        <DataTable
          title="Running Costs"
          rows={runningCosts}
          columns={columns}
          searchPlaceholder="Search running cost, vendor..."
          searchText={(r) => `${r.name} ${r.category} ${r.vendor}`}
          onAdd={openAdd}
          addLabel="+ Add Running Cost"
          onEdit={openView}
          onRowClick={openView}
          actionLabel="View"
          onArchiveToggle={async (r) => {
            await studioDb.updateRunningCost(r.id, { archived: !r.archived });
            onRefresh();
          }}
          csvFilename="studio-running-costs.csv"
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {[...runningCosts]
            .filter((r) => !r.archived)
            .sort((a, b) => a.dueDay - b.dueDay)
            .map((rc) => {
              const paid = paidThisMonthIds.has(rc.id);
              return (
                <div key={rc.id} className={`p-4 border rounded ${t.surface} flex flex-col justify-between gap-2`}>
                  <div className="flex items-start justify-between">
                    <div>
                      <p className={`text-xs font-mono ${t.muted}`}>
                        {formatDateDDMMMYYYY(`${selectedMonth}-${String(rc.dueDay).padStart(2, '0')}`)}
                      </p>
                      <p className="text-sm font-semibold">{rc.name}</p>
                      <p className={`text-xs ${t.muted}`}>{rc.vendor}</p>
                    </div>
                    <p className="font-mono text-sm font-semibold">{formatINR(rc.amount)}</p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-current/10">
                    <span className={`text-xs ${t.muted}`}>{rc.autoRenew ? 'Auto-renew' : 'Manual'}</span>
                    {paid ? (
                      <span className={`px-2 py-0.5 text-xs rounded ${t.badgeStrong}`}>Paid</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleMarkPaid(rc)}
                        className={`px-2.5 py-1 text-xs rounded ${t.btnSecondary} cursor-pointer`}
                      >
                        Mark Paid
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
        </div>
      )}

      {/* View / Edit / Add Running Cost Modal */}
      <Modal
        open={showAdd}
        title={editing ? editing.name : 'Add Running Cost'}
        subtitle={
          editing ? (isEditing ? 'Editing running cost' : 'Read-only view') : 'Create schedule'
        }
        onClose={() =>
          guardUnsaved(() => {
            setShowAdd(false);
            setIsEditing(false);
          })
        }
      >
        {editing && !isEditing ? (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between">
              <p className={`text-xs ${t.muted}`}>Read-only view. Click Edit to change this schedule.</p>
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className={`px-3 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
              >
                Edit
              </button>
            </div>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
              <ReadOnlyField label="Name" value={editing.name} />
              <ReadOnlyField label="Category" value={editing.category} />
              <ReadOnlyField label="Amount" value={formatINR(editing.amount)} mono />
              <ReadOnlyField label="Frequency" value={editing.frequency} />
              <ReadOnlyField label="Due Day" value={`Day ${editing.dueDay}`} />
              <ReadOnlyField
                label="Yearly Increase"
                value={`${editing.annualIncreasePercent}%`}
                mono
              />
              <ReadOnlyField label="Vendor" value={editing.vendor} />
              <ReadOnlyField label="Auto-Renew" value={editing.autoRenew ? 'Yes' : 'No'} />
            </dl>
          </div>
        ) : (
        <form onSubmit={handleSave} className="space-y-3 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Amount (₹)</label>
              <input
                type="number"
                value={amountInr}
                onChange={(e) => setAmountInr(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Frequency</label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as RunningCostFrequency)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              >
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Due Day (1-31)</label>
              <input
                type="number"
                min={1}
                max={31}
                value={dueDay}
                onChange={(e) => setDueDay(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Yearly Increase %</label>
              <input
                type="number"
                step="0.5"
                value={increasePct}
                onChange={(e) => setIncreasePct(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Vendor</label>
              <input
                type="text"
                value={vendor}
                onChange={(e) => setVendor(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={autoRenew}
              onChange={(e) => setAutoRenew(e.target.checked)}
            />
            Auto-renew enabled
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() =>
                guardUnsaved(() => {
                  if (editing) {
                    openView(editing);
                  } else {
                    setShowAdd(false);
                  }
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
        message="You have unsaved changes to this running cost. Leaving now will discard them."
        confirmLabel="Discard Changes"
        cancelLabel="Keep Editing"
        onCancel={() => setPendingDiscard(null)}
        onConfirm={() => {
          const fn = pendingDiscard;
          setPendingDiscard(null);
          fn?.();
        }}
      />

      {/* Price History Modal */}
      <Modal
        open={Boolean(historyItem)}
        title={`Price History — ${historyItem?.name ?? ''}`}
        onClose={() => setHistoryItem(null)}
      >
        {historyItem && (
          <div className="space-y-4 text-xs">
            <form onSubmit={handleUpdatePrice} className={`p-3 border rounded ${t.surfaceMuted} grid grid-cols-1 sm:grid-cols-3 gap-2 items-end`}>
              <div>
                <label className="block mb-1">New Amount (₹)</label>
                <input
                  type="number"
                  value={newPriceInr}
                  onChange={(e) => setNewPriceInr(e.target.value)}
                  className={`w-full px-2 py-1.5 rounded ${t.input}`}
                  required
                />
              </div>
              <div>
                <label className="block mb-1">Reason</label>
                <input
                  type="text"
                  value={priceReason}
                  onChange={(e) => setPriceReason(e.target.value)}
                  placeholder="Annual escalation / renewal"
                  className={`w-full px-2 py-1.5 rounded ${t.input}`}
                  required
                />
              </div>
              <button
                type="submit"
                className={`px-3 py-1.5 rounded ${t.btnPrimary} cursor-pointer`}
              >
                Record New Price
              </button>
            </form>

            <table className="w-full">
              <thead>
                <tr className={`border-b ${t.border} ${t.muted} text-left`}>
                  <th className="py-2">Date</th>
                  <th className="py-2 text-right">Amount</th>
                  <th className="py-2 pl-3">Reason</th>
                </tr>
              </thead>
              <tbody>
                {historyItem.priceHistory.map((h, i) => (
                  <tr key={i} className={`border-b ${t.border}`}>
                    <td className="py-2">{formatDateDDMMMYYYY(h.date)}</td>
                    <td className="py-2 text-right font-mono">{formatINR(h.amount)}</td>
                    <td className="py-2 pl-3">{h.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </div>
  );
}
