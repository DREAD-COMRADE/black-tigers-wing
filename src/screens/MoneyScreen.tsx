import { useMemo, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useTheme } from '../components/ThemeContext';
import { studioDb } from '../db/studioDb';
import type { Expense, Income, Payslip, Person, Stage } from '../types/models';
import { buildMoneyLedger, type LedgerEntry } from '../utils/analytics';
import { exportCsvFile } from '../utils/csv';
import { notify } from '../utils/feedback';
import { formatDateDDMMMYYYY, formatINR, paiseToInr } from '../utils/format';

interface MoneyScreenProps {
  incomes: Income[];
  expenses: Expense[];
  payslips: Payslip[];
  people: Person[];
  stages: Stage[];
  onQuickAdd: (kind: 'income' | 'expense') => void;
  onRefresh: () => void;
}

export function MoneyScreen({
  incomes,
  expenses,
  payslips,
  people,
  stages,
  onQuickAdd,
  onRefresh,
}: MoneyScreenProps) {
  const t = useTheme();
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [kindFilter, setKindFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  async function handleConfirmResetLedger() {
    await studioDb.clearLedger(true);
    setShowResetConfirm(false);
    notify.success('Ledger reset to ₹0', 'All transactions cleared');
    onRefresh();
  }

  const stageById = useMemo(() => new Map(stages.map((s) => [s.id, s.name])), [stages]);

  const ledger = useMemo(
    () => buildMoneyLedger({ incomes, expenses, payslips, people }),
    [incomes, expenses, payslips, people],
  );

  const categories = useMemo(
    () => Array.from(new Set(ledger.map((l) => l.category))),
    [ledger],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ledger.filter((row: LedgerEntry) => {
      if (fromDate && row.date < fromDate) return false;
      if (toDate && row.date > toDate) return false;
      if (kindFilter !== 'all' && row.kind !== kindFilter) return false;
      if (categoryFilter !== 'all' && row.category !== categoryFilter) return false;
      if (stageFilter !== 'all' && (row.stage ?? '') !== stageFilter) return false;
      if (
        q &&
        !`${row.description} ${row.party} ${row.category}`.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [ledger, fromDate, toDate, kindFilter, categoryFilter, stageFilter, search]);

  const totalIn = filtered.reduce((s, r) => s + r.inflow, 0);
  const totalOut = filtered.reduce((s, r) => s + r.outflow, 0);

  function handleExportCsv() {
    exportCsvFile(
      'studio-money-ledger.csv',
      ['Date', 'Kind', 'Category', 'Description', 'Stage', 'Status', 'Inflow', 'Outflow', 'Running Balance'],
      filtered.map((r) => [
        r.date,
        r.kind,
        r.category,
        r.description,
        r.stage ? stageById.get(r.stage) ?? r.stage : '',
        r.paid ? 'Paid' : 'Unpaid',
        paiseToInr(r.inflow),
        paiseToInr(r.outflow),
        paiseToInr(r.runningBalance),
      ]),
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className={t.card}>
          <p className={`text-xs uppercase tracking-wider ${t.muted}`}>Filtered Inflow</p>
          <p className={`text-xl font-semibold font-mono mt-1 ${totalIn > 0 ? t.textSuccess : ''}`}>
            {formatINR(totalIn)}
          </p>
        </div>
        <div className={t.card}>
          <p className={`text-xs uppercase tracking-wider ${t.muted}`}>Filtered Outflow</p>
          <p className={`text-xl font-semibold font-mono mt-1 ${totalOut > 0 ? t.textDanger : ''}`}>
            {formatINR(totalOut)}
          </p>
        </div>
        <div className={t.card}>
          <p className={`text-xs uppercase tracking-wider ${t.muted}`}>Latest Running Balance</p>
          <p
            className={`text-xl font-semibold font-mono mt-1 ${
              (ledger[ledger.length - 1]?.runningBalance ?? 0) < 0 ? t.textDanger : t.textBrand
            }`}
          >
            {formatINR(ledger[ledger.length - 1]?.runningBalance ?? 0)}
          </p>
        </div>
      </div>

      <div className={`border rounded ${t.surface}`}>
        <div className={`p-3.5 border-b ${t.border} flex flex-wrap items-center justify-between gap-2`}>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ledger..."
              className={`px-2.5 py-1.5 text-xs rounded w-44 ${t.input}`}
            />
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              aria-label="From date"
              className={`px-2 py-1.5 text-xs rounded ${t.input}`}
            />
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              aria-label="To date"
              className={`px-2 py-1.5 text-xs rounded ${t.input}`}
            />
            <select
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value)}
              className={`px-2 py-1.5 text-xs rounded ${t.input}`}
            >
              <option value="all">Type: All</option>
              <option value="income">Income</option>
              <option value="expense">Expense</option>
              <option value="payroll">Payroll</option>
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className={`px-2 py-1.5 text-xs rounded ${t.input}`}
            >
              <option value="all">Category: All</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              className={`px-2 py-1.5 text-xs rounded ${t.input}`}
            >
              <option value="all">Stage: All</option>
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            {ledger.length > 0 && (
              <button
                type="button"
                onClick={() => setShowResetConfirm(true)}
                className={`px-2.5 py-1.5 text-xs rounded ${t.btnDanger} cursor-pointer`}
              >
                Reset Ledger
              </button>
            )}
            <button
              type="button"
              onClick={handleExportCsv}
              className={`px-2.5 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => onQuickAdd('income')}
              className={`px-3 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
            >
              + Income
            </button>
            <button
              type="button"
              onClick={() => onQuickAdd('expense')}
              className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
            >
              + Expense
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
          <thead>
            <tr className={t.tableHeader}>
              <th className="py-2.5 px-3 text-left">Date</th>
              <th className="py-2.5 px-3 text-left">Type</th>
              <th className="py-2.5 px-3 text-left">Category</th>
              <th className="py-2.5 px-3 text-left">Description</th>
              <th className="py-2.5 px-3 text-left">Stage</th>
              <th className="py-2.5 px-3 text-left">Status</th>
              <th className="py-2.5 px-3 text-right">In</th>
              <th className="py-2.5 px-3 text-right">Out</th>
              <th className="py-2.5 px-3 text-right">Running Balance</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={9} className={`py-8 text-center ${t.muted}`}>
                  {ledger.length === 0
                    ? 'No money entries yet. Click "+ Income" above to record funding or sales, or "+ Expense" to log a studio bill.'
                    : 'No ledger entries match your search or date filters.'}
                </td>
              </tr>
            ) : (
                filtered.map((row) => (
                  <tr key={row.id} className={`border-b ${t.border} last:border-b-0`}>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {formatDateDDMMMYYYY(row.date)}
                    </td>
                    <td className="py-2.5 px-3 uppercase">{row.kind}</td>
                    <td className="py-2.5 px-3">{row.category}</td>
                    <td className="py-2.5 px-3">{row.description}</td>
                    <td className="py-2.5 px-3">
                      {row.stage ? stageById.get(row.stage) ?? row.stage : '—'}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={`px-1.5 py-0.5 ${row.paid ? t.badgeSuccess : t.badgeWarning}`}>
                        {row.paid ? 'Paid' : 'Pending'}
                      </span>
                    </td>
                    <td className={`py-2.5 px-3 text-right font-mono ${row.inflow > 0 ? t.textSuccess : ''}`}>
                      {row.inflow > 0 ? formatINR(row.inflow) : '—'}
                    </td>
                    <td className={`py-2.5 px-3 text-right font-mono ${row.outflow > 0 ? t.textDanger : ''}`}>
                      {row.outflow > 0 ? formatINR(row.outflow) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold">
                      {formatINR(row.runningBalance)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmDialog
        open={showResetConfirm}
        title="Reset Ledger to ₹0?"
        message="This clears all recorded income, expenses, payroll runs, payslips, and advances so the ledger starts fresh at ₹0. Your team, salaries, hardware cart links, running costs, and funding plan are kept intact."
        confirmLabel="Reset Ledger"
        cancelLabel="Cancel"
        onCancel={() => setShowResetConfirm(false)}
        onConfirm={() => void handleConfirmResetLedger()}
      />
    </div>
  );
}
