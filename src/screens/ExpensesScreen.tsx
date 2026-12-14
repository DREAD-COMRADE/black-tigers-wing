import { useMemo, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DataTable, type ColumnDef, type FilterDef } from '../components/DataTable';
import { Modal } from '../components/Modal';
import { ReadOnlyField } from '../components/ReadOnlyField';
import { useTheme } from '../components/ThemeContext';
import { studioDb } from '../db/studioDb';
import type { Expense, StudioSettings } from '../types/models';
import { formatDateDDMMMYYYY, formatINR, formatMonthMMMYYYY, inrToPaise, paiseToInr } from '../utils/format';
import { useBeforeUnloadWarning } from '../utils/useUnsavedChanges';

interface ExpensesScreenProps {
  expenses: Expense[];
  settings: StudioSettings;
  selectedMonth: string;
  onQuickAddExpense: () => void;
  onRefresh: () => void;
}

export function ExpensesScreen({
  expenses,
  settings,
  selectedMonth,
  onQuickAddExpense,
  onRefresh,
}: ExpensesScreenProps) {
  const t = useTheme();
  const [tab, setTab] = useState<'list' | 'budgets'>('list');
  const [selectedExpense, setSelectedExpense] = useState<Expense | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [reversing, setReversing] = useState<Expense | null>(null);
  const [revReason, setRevReason] = useState('');
  const [error, setError] = useState('');
  const [pendingDiscard, setPendingDiscard] = useState<(() => void) | null>(null);
  const [confirmReverseSubmit, setConfirmReverseSubmit] = useState(false);

  // Edit unpaid fields
  const [vendor, setVendor] = useState('');
  const [amountInr, setAmountInr] = useState('');
  const [gstInr, setGstInr] = useState('0');
  const [category, setCategory] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [paidDate, setPaidDate] = useState('');

  const isDirty = Boolean(
    isEditing &&
      selectedExpense &&
      (vendor.trim() !== selectedExpense.vendor ||
        inrToPaise(Number(amountInr || 0)) !== selectedExpense.amount ||
        inrToPaise(Number(gstInr || 0)) !== selectedExpense.GST ||
        category !== selectedExpense.category ||
        invoiceNo.trim() !== selectedExpense.invoiceNo ||
        (paidDate || null) !== selectedExpense.paidDate),
  );

  useBeforeUnloadWarning(isDirty);

  function guardUnsaved(action: () => void) {
    if (isDirty) {
      setPendingDiscard(() => action);
    } else {
      action();
    }
  }

  function openExpense(exp: Expense) {
    setError('');
    setSelectedExpense(exp);
    setIsEditing(false);
    setVendor(exp.vendor);
    setAmountInr(String(paiseToInr(exp.amount)));
    setGstInr(String(paiseToInr(exp.GST)));
    setCategory(exp.category);
    setInvoiceNo(exp.invoiceNo);
    setPaidDate(exp.paidDate ?? '');
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedExpense) return;
    setError('');
    try {
      await studioDb.updateExpense(selectedExpense.id, {
        vendor: vendor.trim(),
        amount: inrToPaise(Number(amountInr || 0)),
        GST: inrToPaise(Number(gstInr || 0)),
        category,
        invoiceNo: invoiceNo.trim(),
        paidDate: paidDate || null,
      });
      setIsEditing(false);
      setSelectedExpense(null);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update expense.');
    }
  }

  function handleReverseRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!reversing) return;
    if (!revReason.trim()) {
      setError('Please enter a reason before reversing this paid expense.');
      return;
    }
    setError('');
    setConfirmReverseSubmit(true);
  }

  async function executeReverse() {
    if (!reversing) return;
    setConfirmReverseSubmit(false);
    setError('');
    try {
      await studioDb.reverseExpense(
        reversing.id,
        revReason,
        new Date().toISOString().slice(0, 10),
      );
      setReversing(null);
      setSelectedExpense(null);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reverse expense.');
    }
  }

  const budgetRows = useMemo(() => {
    const spentMap = new Map<string, number>();
    for (const e of expenses) {
      if (!e.archived && e.date.slice(0, 7) === selectedMonth) {
        spentMap.set(e.category, (spentMap.get(e.category) ?? 0) + e.amount + e.GST);
      }
    }
    return settings.categories.map((cat) => {
      const budget = settings.categoryBudgets[cat] ?? 0;
      const spent = spentMap.get(cat) ?? 0;
      const pct = budget > 0 ? Math.round((spent / budget) * 100) : 0;
      return { cat, budget, spent, pct };
    });
  }, [expenses, settings, selectedMonth]);

  const columns: ColumnDef<Expense>[] = [
    {
      key: 'date',
      header: 'Date',
      sortValue: (r) => r.date,
      csvValue: (r) => r.date,
      render: (r) => <span className="whitespace-nowrap">{formatDateDDMMMYYYY(r.date)}</span>,
    },
    {
      key: 'vendor',
      header: 'Vendor / Invoice',
      sortValue: (r) => r.vendor,
      csvValue: (r) => r.vendor,
      render: (r) => (
        <div>
          <p className="font-medium">{r.vendor}</p>
          <p className={`text-xs ${t.muted}`}>
            {r.invoiceNo || 'No invoice'} · {r.paymentMethod}
            {r.attachments.length > 0 ? ` · ${r.attachments.length} file(s)` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      sortValue: (r) => r.category,
      csvValue: (r) => r.category,
      render: (r) => <span className={`px-2 py-0.5 text-xs rounded ${t.badge}`}>{r.category}</span>,
    },
    {
      key: 'total',
      header: 'Total (incl GST)',
      align: 'right',
      sortValue: (r) => r.amount + r.GST,
      csvValue: (r) => paiseToInr(r.amount + r.GST),
      render: (r) => (
        <div className="text-right font-mono">
          <p>{formatINR(r.amount + r.GST)}</p>
          {r.GST !== 0 && <p className={`text-[11px] ${t.muted}`}>GST {formatINR(r.GST)}</p>}
        </div>
      ),
    },
    {
      key: 'paid',
      header: 'Status',
      sortValue: (r) => r.paidDate ?? 'unpaid',
      csvValue: (r) => r.paidDate ?? 'Unpaid',
      render: (r) => (
        <span className={`px-2 py-0.5 text-xs rounded ${r.paidDate ? t.badgeStrong : t.badge}`}>
          {r.paidDate ? `Paid ${formatDateDDMMMYYYY(r.paidDate)}` : 'Unpaid'}
        </span>
      ),
    },
  ];

  const filters: FilterDef<Expense>[] = [
    {
      id: 'category',
      label: 'Category',
      options: settings.categories.map((c) => ({ value: c, label: c })),
      match: (r, val) => r.category === val,
    },
    {
      id: 'paid',
      label: 'Status',
      options: [
        { value: 'paid', label: 'Paid' },
        { value: 'unpaid', label: 'Unpaid' },
      ],
      match: (r, val) => (val === 'paid' ? r.paidDate !== null : r.paidDate === null),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setTab('list')}
          className={`px-3 py-1.5 text-xs rounded cursor-pointer ${
            tab === 'list' ? t.tabActive : t.tabInactive
          }`}
        >
          Expenses ({expenses.filter((e) => !e.archived).length})
        </button>
        <button
          type="button"
          onClick={() => setTab('budgets')}
          className={`px-3 py-1.5 text-xs rounded cursor-pointer ${
            tab === 'budgets' ? t.tabActive : t.tabInactive
          }`}
        >
          Category Budgets ({formatMonthMMMYYYY(selectedMonth)})
        </button>
      </div>

      {tab === 'list' ? (
        <DataTable
          title="Expenses"
          rows={expenses}
          columns={columns}
          searchPlaceholder="Search vendor, invoice, notes..."
          searchText={(r) => `${r.vendor} ${r.invoiceNo} ${r.category} ${r.notes}`}
          filters={filters}
          onAdd={onQuickAddExpense}
          addLabel="+ Add Expense"
          onEdit={openExpense}
          onRowClick={openExpense}
          actionLabel="View"
          archiveLabel={(r) => (r.paidDate ? 'Reverse' : r.archived ? 'Restore' : 'Archive')}
          onArchiveToggle={async (r) => {
            if (r.paidDate !== null) {
              setReversing(r);
              setRevReason('');
              return;
            }
            await studioDb.updateExpense(r.id, { archived: !r.archived });
            onRefresh();
          }}
          noRecordsMessage='No expenses recorded yet. Click "+ Add Expense" to log your first studio bill or receipt.'
          csvFilename="studio-expenses.csv"
        />
      ) : (
        <div className={`${t.card} space-y-3`}>
          <h3 className="text-sm font-semibold">
            Category Budgets — {formatMonthMMMYYYY(selectedMonth)}
          </h3>
          {budgetRows.map((b) => (
            <div key={b.cat} className="space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="font-medium">
                  {b.cat}
                  {b.pct >= 80 && (
                    <span className={`ml-2 px-1.5 py-0.5 text-[10px] rounded ${t.badgeStrong}`}>
                      {b.pct}% used
                    </span>
                  )}
                </span>
                <span className="font-mono">
                  {formatINR(b.spent)} / {b.budget > 0 ? formatINR(b.budget) : 'No budget set'}
                </span>
              </div>
              <div className={`h-2 rounded overflow-hidden ${t.surfaceMuted}`}>
                <div
                  className={t.dark ? 'h-full bg-zinc-200' : 'h-full bg-zinc-900'}
                  style={{ width: `${Math.min(100, b.pct)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* View / Edit Expense Modal */}
      <Modal
        open={Boolean(selectedExpense)}
        title={selectedExpense ? `Expense — ${selectedExpense.vendor}` : ''}
        subtitle={
          selectedExpense?.paidDate
            ? `Paid on ${formatDateDDMMMYYYY(selectedExpense.paidDate)} · Locked`
            : isEditing
              ? 'Editing unpaid expense'
              : 'Read-only view'
        }
        onClose={() =>
          guardUnsaved(() => {
            setSelectedExpense(null);
            setIsEditing(false);
          })
        }
      >
        {selectedExpense && !isEditing && (
          <div className="space-y-4 text-sm">
            {selectedExpense.paidDate ? (
              <div className={`p-3 border rounded ${t.surfaceMuted} flex flex-wrap items-center justify-between gap-2 text-xs`}>
                <span>
                  Locked: Paid on {formatDateDDMMMYYYY(selectedExpense.paidDate)}. Paid expenses
                  cannot be edited or deleted.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setReversing(selectedExpense);
                    setRevReason('');
                  }}
                  className={`px-3 py-1 rounded ${t.btnSecondary} cursor-pointer`}
                >
                  Reverse
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between">
                <p className={`text-xs ${t.muted}`}>Read-only view. Click Edit to modify.</p>
                <button
                  type="button"
                  onClick={() => setIsEditing(true)}
                  className={`px-3 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
                >
                  Edit
                </button>
              </div>
            )}

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
              <ReadOnlyField label="Date" value={formatDateDDMMMYYYY(selectedExpense.date)} />
              <ReadOnlyField label="Vendor" value={selectedExpense.vendor} />
              <ReadOnlyField label="Category" value={selectedExpense.category} />
              <ReadOnlyField label="Invoice No" value={selectedExpense.invoiceNo} mono />
              <ReadOnlyField label="Payment Method" value={selectedExpense.paymentMethod} />
              <ReadOnlyField
                label="Status"
                value={
                  selectedExpense.paidDate
                    ? `Paid (${formatDateDDMMMYYYY(selectedExpense.paidDate)})`
                    : 'Unpaid'
                }
              />
              <ReadOnlyField label="Base Amount" value={formatINR(selectedExpense.amount)} mono />
              <ReadOnlyField label="GST" value={formatINR(selectedExpense.GST)} mono />
              <ReadOnlyField
                label="Total (incl. GST)"
                value={formatINR(selectedExpense.amount + selectedExpense.GST)}
                mono
                span={2}
              />
              <ReadOnlyField label="Notes" value={selectedExpense.notes} span={2} />
            </dl>
          </div>
        )}

        {selectedExpense && isEditing && (
          <form onSubmit={handleSaveEdit} className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Vendor</label>
                <input
                  type="text"
                  value={vendor}
                  onChange={(e) => setVendor(e.target.value)}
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
                  {settings.categories.map((c) => (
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
                <label className="block text-xs font-medium mb-1">GST (₹)</label>
                <input
                  type="number"
                  value={gstInr}
                  onChange={(e) => setGstInr(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Invoice No</label>
                <input
                  type="text"
                  value={invoiceNo}
                  onChange={(e) => setInvoiceNo(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Mark Paid Date (optional)</label>
                <input
                  type="date"
                  value={paidDate}
                  onChange={(e) => setPaidDate(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
            </div>
            {error && <p className="text-xs font-medium underline">{error}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() =>
                  guardUnsaved(() => {
                    openExpense(selectedExpense);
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

      {/* Reverse Paid Expense Modal */}
      <Modal
        open={Boolean(reversing)}
        title="Reverse Paid Expense"
        subtitle="Paid records cannot be edited or deleted. A negative reversal entry will be created."
        onClose={() => setReversing(null)}
      >
        <form onSubmit={handleReverseRequest} className="space-y-3 text-sm">
          <p className="text-xs">
            Vendor: <strong>{reversing?.vendor}</strong> · Total:{' '}
            <strong>{reversing ? formatINR(reversing.amount + reversing.GST) : ''}</strong>
          </p>
          <div>
            <label className="block text-xs font-medium mb-1">Reversal Reason (Required)</label>
            <input
              type="text"
              value={revReason}
              onChange={(e) => setRevReason(e.target.value)}
              placeholder="Duplicate entry / refund / wrong amount"
              className={`w-full px-3 py-1.5 rounded ${t.input}`}
              required
            />
          </div>
          {error && <p className="text-xs font-medium underline">{error}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReversing(null)}
              className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-4 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
            >
              Create Reversal
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmReverseSubmit}
        title="Confirm Expense Reversal?"
        message={`This will add an offsetting reversal entry for ${reversing?.vendor ?? ''} (${revReason}) and cannot be undone.`}
        confirmLabel="Confirm Reversal"
        onCancel={() => setConfirmReverseSubmit(false)}
        onConfirm={() => void executeReverse()}
      />

      <ConfirmDialog
        open={Boolean(pendingDiscard)}
        title="Discard Unsaved Changes?"
        message="You have unsaved changes to this expense. Leaving now will discard them."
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
