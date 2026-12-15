import { useMemo, useState } from 'react';
import { ConfirmDialog } from './ConfirmDialog';
import { Modal } from './Modal';
import { ReadOnlyField } from './ReadOnlyField';
import { useTheme } from './ThemeContext';
import { calculateHardwareCartSummary } from '../calculations/finance';
import { studioDb } from '../db/studioDb';
import type {
  Expense,
  HardwareCartCategory,
  HardwareCartItem,
  HardwareCartStatus,
  StudioSettings,
} from '../types/models';
import { exportCsvFile } from '../utils/csv';
import {
  formatDateDDMMMYYYY,
  formatINR,
  formatINRCompact,
  inrToPaise,
  paiseToInr,
} from '../utils/format';
import { useBeforeUnloadWarning } from '../utils/useUnsavedChanges';

interface HardwareCartPanelProps {
  items: HardwareCartItem[];
  expenses: Expense[];
  settings: StudioSettings;
  onRefresh: () => void;
}

const CATEGORIES: Array<{ value: HardwareCartCategory; label: string }> = [
  { value: 'gpu', label: 'GPU' },
  { value: 'cpu', label: 'CPU' },
  { value: 'ram', label: 'RAM' },
  { value: 'storage', label: 'Storage / SSD / HDD' },
  { value: 'monitor', label: 'Monitor' },
  { value: 'workstation', label: 'Full Workstation' },
  { value: 'nas', label: 'NAS / Backup' },
  { value: 'ups', label: 'UPS / Power' },
  { value: 'network', label: 'Networking' },
  { value: 'peripheral', label: 'Peripheral' },
  { value: 'facility', label: 'Office / Fit-Out' },
  { value: 'other', label: 'Other' },
];

const STATUS_LABELS: Record<HardwareCartStatus, string> = {
  draft: 'Draft Estimate',
  quote_locked: 'Quote Locked',
  ordered: 'Ordered',
  received: 'Received (Logged)',
};

export function HardwareCartPanel({
  items,
  expenses,
  settings,
  onRefresh,
}: HardwareCartPanelProps) {
  const t = useTheme();
  const today = new Date().toISOString().slice(0, 10);
  const allocatedBudget =
    settings.planExtras.hardwareCartAllocatedBudget ?? inrToPaise(5821938);

  const summary = useMemo(
    () =>
      calculateHardwareCartSummary({
        items,
        allocatedBudget,
        expenses,
        todayIso: today,
      }),
    [items, allocatedBudget, expenses, today],
  );

  const [statusFilter, setStatusFilter] = useState<'all' | HardwareCartStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | HardwareCartCategory>('all');
  const [searchText, setSearchText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selected, setSelected] = useState<HardwareCartItem | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [pendingDiscard, setPendingDiscard] = useState<(() => void) | null>(null);
  const [receiveTarget, setReceiveTarget] = useState<HardwareCartItem | null>(null);
  const [error, setError] = useState('');

  // Form state (shared by Add & Edit)
  const [componentName, setComponentName] = useState('');
  const [category, setCategory] = useState<HardwareCartCategory>('gpu');
  const [vendorName, setVendorName] = useState('');
  const [productLink, setProductLink] = useState('');
  const [unitPriceInr, setUnitPriceInr] = useState('0');
  const [gstPercent, setGstPercent] = useState('18');
  const [quantity, setQuantity] = useState('1');
  const [quoteValidUntil, setQuoteValidUntil] = useState('');
  const [budgetYear, setBudgetYear] = useState('1');
  const [notes, setNotes] = useState('');

  const filteredLines = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return summary.lines.filter((l) => {
      if (statusFilter !== 'all' && l.item.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && l.item.category !== categoryFilter) return false;
      if (
        q &&
        !`${l.item.componentName} ${l.item.category} ${l.item.vendorName} ${l.item.notes}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [summary.lines, statusFilter, categoryFilter, searchText]);

  const isDirty = Boolean(
    selected &&
      isEditing &&
      (componentName.trim() !== selected.componentName ||
        category !== selected.category ||
        vendorName.trim() !== selected.vendorName ||
        productLink.trim() !== selected.productLink ||
        inrToPaise(Number(unitPriceInr || 0)) !== selected.unitPrice ||
        Number(gstPercent || 0) !== selected.gstPercent ||
        Math.max(1, Number(quantity || 1)) !== selected.quantity ||
        (quoteValidUntil || null) !== selected.quoteValidUntil ||
        Number(budgetYear || 1) !== selected.budgetYear ||
        notes !== selected.notes),
  );

  useBeforeUnloadWarning(isDirty);

  function guardUnsaved(action: () => void) {
    if (isDirty) {
      setPendingDiscard(() => action);
    } else {
      action();
    }
  }

  function populateForm(item?: HardwareCartItem) {
    setError('');
    if (!item) {
      setComponentName('');
      setCategory('gpu');
      setVendorName('');
      setProductLink('');
      setUnitPriceInr('0');
      setGstPercent('18');
      setQuantity('1');
      setQuoteValidUntil('');
      setBudgetYear('1');
      setNotes('');
      return;
    }
    setComponentName(item.componentName);
    setCategory(item.category);
    setVendorName(item.vendorName);
    setProductLink(item.productLink);
    setUnitPriceInr(String(paiseToInr(item.unitPrice)));
    setGstPercent(String(item.gstPercent));
    setQuantity(String(item.quantity));
    setQuoteValidUntil(item.quoteValidUntil ?? '');
    setBudgetYear(String(item.budgetYear));
    setNotes(item.notes);
  }

  function openItem(item: HardwareCartItem) {
    setSelected(item);
    setIsEditing(false);
    populateForm(item);
  }

  function openAdd() {
    setSelected(null);
    setIsEditing(false);
    populateForm();
    setShowAdd(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const payload = {
        componentName: componentName.trim(),
        category,
        vendorName: vendorName.trim(),
        productLink: productLink.trim(),
        unitPrice: inrToPaise(Number(unitPriceInr || 0)),
        gstPercent: Math.max(0, Math.min(50, Number(gstPercent || 0))),
        quantity: Math.max(1, Math.round(Number(quantity || 1))),
        quoteValidUntil: quoteValidUntil || null,
        budgetYear: Math.max(1, Math.min(10, Math.round(Number(budgetYear || 1)))),
        notes,
      };
      if (selected) {
        await studioDb.updateHardwareCartItem(selected.id, payload);
        setSelected(null);
        setIsEditing(false);
      } else {
        await studioDb.createHardwareCartItem({
          ...payload,
          status: 'draft',
          linkedExpenseId: null,
        });
        setShowAdd(false);
      }
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save cart item.');
    }
  }

  async function handleTransition(item: HardwareCartItem, nextStatus: HardwareCartStatus) {
    setError('');
    try {
      await studioDb.transitionHardwareCartStatus(item.id, nextStatus, today);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update item status.');
    }
  }

  function handleExportCsv() {
    exportCsvFile(
      'hardware-procurement-cart.csv',
      [
        'Component',
        'Category',
        'Vendor',
        'Link',
        'Unit Price Ex-GST (INR)',
        'Qty',
        'GST %',
        'Subtotal Ex-GST (INR)',
        'GST Amount (INR)',
        'Total Cash Out (INR)',
        'Quote Valid Until',
        'Status',
      ],
      filteredLines.map((l) => [
        l.item.componentName,
        l.item.category,
        l.item.vendorName,
        l.item.productLink,
        paiseToInr(l.item.unitPrice),
        l.item.quantity,
        l.item.gstPercent,
        paiseToInr(l.lineSubtotalExGst),
        paiseToInr(l.lineGst),
        paiseToInr(l.lineTotalCashOut),
        l.item.quoteValidUntil ?? '',
        STATUS_LABELS[l.item.status],
      ]),
    );
  }

  const formSubtotal = inrToPaise(Number(unitPriceInr || 0)) * Math.max(1, Number(quantity || 1));
  const formGst = Math.round((formSubtotal * Math.max(0, Number(gstPercent || 0))) / 100);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className={t.card}>
          <p className={`text-xs uppercase tracking-wider ${t.muted}`}>
            Hardware Bucket (Ex-GST)
          </p>
          <p className="text-xl font-semibold font-mono mt-1">
            {formatINRCompact(summary.allocatedBudget)}
          </p>
          <p className={`text-[11px] mt-0.5 ${t.muted}`}>
            Draft cart preview: {formatINRCompact(summary.draftSubtotalExGst)}
          </p>
        </div>
        <div className={t.card}>
          <p className={`text-xs uppercase tracking-wider ${t.muted}`}>
            Committed (Locked / Ordered)
          </p>
          <p className="text-xl font-semibold font-mono mt-1">
            {formatINRCompact(summary.committedExGst)}
          </p>
          <p className={`text-[11px] mt-0.5 ${t.muted}`}>
            Actual spent: {formatINRCompact(summary.actualHardwareExGst)}
          </p>
        </div>
        <div className={t.card}>
          <p className={`text-xs uppercase tracking-wider ${t.muted}`}>
            Cart GST (Recoverable ITC)
          </p>
          <p className="text-xl font-semibold font-mono mt-1">
            {formatINR(summary.totalGstRecoverable)}
          </p>
          <p className={`text-[11px] mt-0.5 ${t.muted}`}>
            Routed to GST Input Credit (excluded from burn)
          </p>
        </div>
        <div className={t.card}>
          <p className={`text-xs uppercase tracking-wider ${t.muted}`}>
            Remaining Hardware Budget
          </p>
          <p className="text-xl font-semibold font-mono mt-1">
            {formatINRCompact(summary.remainingHardwareBudget)}
          </p>
          <p className={`text-[11px] mt-0.5 ${summary.isOverBudget ? 'font-semibold underline' : t.muted}`}>
            {summary.isOverBudget ? 'WARNING: Over Hardware bucket budget' : 'Within allocated cap'}
          </p>
        </div>
      </div>

      {(summary.isOverBudget || summary.expiredCount > 0) && (
        <div className={`border rounded p-3 ${t.surfaceMuted} text-xs space-y-1`}>
          {summary.isOverBudget && (
            <p className="font-semibold underline">
              Over-Budget Warning: Locked/ordered items and paid hardware expenses exceed the allocated Hardware bucket by{' '}
              {formatINR(Math.abs(summary.remainingHardwareBudget))}.
            </p>
          )}
          {summary.expiredCount > 0 && (
            <p className="font-medium">
              Quote Expiry Notice: {summary.expiredCount} item(s) have a quote expiry date before{' '}
              {formatDateDDMMMYYYY(today)}. Re-verify pricing before ordering.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search brand, model, spec..."
            className={`px-2.5 py-1 text-xs rounded w-56 ${t.input}`}
          />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | HardwareCartCategory)}
            className={`px-2 py-1 text-xs rounded ${t.input}`}
          >
            <option value="all">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <div className="flex flex-wrap gap-1">
            {(
              [
                ['all', 'All'],
                ['draft', 'Draft'],
                ['quote_locked', 'Locked'],
                ['ordered', 'Ordered'],
                ['received', 'Received'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStatusFilter(val)}
                className={`px-2 py-1 text-xs rounded cursor-pointer ${
                  statusFilter === val ? t.tabActive : t.tabInactive
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={async () => {
              await studioDb.syncBaselineHardwareCart(false);
              onRefresh();
            }}
            className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
          >
            Sync 52 Manifest Parts
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={openAdd}
            className={`px-3 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
          >
            + Add to Cart
          </button>
        </div>
      </div>

      {error && <div className={`p-3 border rounded ${t.surface} text-xs underline`}>{error}</div>}

      <div className={`border rounded ${t.surface} overflow-x-auto`}>
        <table className="w-full text-xs">
          <thead>
            <tr className={t.tableHeader}>
              <th className="py-2.5 px-3 text-left">Component & Vendor</th>
              <th className="py-2.5 px-3 text-right">Unit Ex-GST</th>
              <th className="py-2.5 px-3 text-right">Qty</th>
              <th className="py-2.5 px-3 text-right">Subtotal Ex-GST</th>
              <th className="py-2.5 px-3 text-right">GST</th>
              <th className="py-2.5 px-3 text-right">Cash Out</th>
              <th className="py-2.5 px-3 text-left">Quote Valid</th>
              <th className="py-2.5 px-3 text-left">Status</th>
              <th className="py-2.5 px-3 text-right">Workflow</th>
            </tr>
          </thead>
          <tbody>
            {filteredLines.map(({ item, lineSubtotalExGst, lineGst, lineTotalCashOut, isExpired }) => (
              <tr
                key={item.id}
                onClick={() => openItem(item)}
                className={`border-b ${t.border} last:border-b-0 cursor-pointer hover:opacity-85`}
              >
                <td className="py-2.5 px-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium">{item.componentName}</p>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void navigator.clipboard?.writeText(item.componentName);
                        setCopiedId(item.id);
                        setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1500);
                      }}
                      className={`px-1.5 py-0.5 text-[10px] rounded shrink-0 ${t.btnSecondary} cursor-pointer`}
                      title="Copy exact part name to search online"
                    >
                      {copiedId === item.id ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <p className={`text-[11px] ${t.muted}`}>
                    {item.category.toUpperCase()} · {item.vendorName || 'Vendor TBD'}
                    {item.productLink ? (
                      <>
                        {' · '}
                        <a
                          href={item.productLink}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="underline font-medium"
                        >
                          Open Link
                        </a>
                      </>
                    ) : (
                      ' · No link yet'
                    )}
                  </p>
                </td>
                <td className="py-2.5 px-3 text-right font-mono">{formatINR(item.unitPrice)}</td>
                <td className="py-2.5 px-3 text-right font-mono">{item.quantity}</td>
                <td className="py-2.5 px-3 text-right font-mono font-semibold">
                  {formatINR(lineSubtotalExGst)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono">
                  {formatINR(lineGst)} <span className={t.muted}>({item.gstPercent}%)</span>
                </td>
                <td className="py-2.5 px-3 text-right font-mono">{formatINR(lineTotalCashOut)}</td>
                <td className="py-2.5 px-3 whitespace-nowrap">
                  {item.quoteValidUntil ? formatDateDDMMMYYYY(item.quoteValidUntil) : '—'}
                  {isExpired && (
                    <span className={`ml-1.5 px-1.5 py-0.5 text-[10px] rounded ${t.badgeStrong}`}>
                      Expired
                    </span>
                  )}
                </td>
                <td className="py-2.5 px-3">
                  <span className={`px-2 py-0.5 rounded ${t.badge}`}>
                    {STATUS_LABELS[item.status]}
                  </span>
                </td>
                <td
                  className="py-2.5 px-3 text-right whitespace-nowrap space-x-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  {item.status === 'draft' && (
                    <button
                      type="button"
                      onClick={() => void handleTransition(item, 'quote_locked')}
                      className={`px-2 py-1 rounded ${t.btnPrimary} cursor-pointer`}
                    >
                      Lock Quote
                    </button>
                  )}
                  {item.status === 'quote_locked' && (
                    <button
                      type="button"
                      onClick={() => void handleTransition(item, 'ordered')}
                      className={`px-2 py-1 rounded ${t.btnPrimary} cursor-pointer`}
                    >
                      Mark Ordered
                    </button>
                  )}
                  {(item.status === 'quote_locked' || item.status === 'ordered') && (
                    <button
                      type="button"
                      onClick={() => setReceiveTarget(item)}
                      className={`px-2 py-1 rounded ${t.btnSecondary} cursor-pointer`}
                    >
                      Mark Received
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      openItem(item);
                      setIsEditing(true);
                    }}
                    className={`px-2 py-1 rounded ${t.btnSecondary} cursor-pointer`}
                  >
                    Fill Price/Link
                  </button>
                  <button
                    type="button"
                    onClick={() => openItem(item)}
                    className={`px-2 py-1 rounded ${t.btnSecondary} cursor-pointer`}
                  >
                    View
                  </button>
                </td>
              </tr>
            ))}
            {filteredLines.length === 0 && (
              <tr>
                <td colSpan={9} className={`py-8 text-center ${t.muted}`}>
                  No hardware cart items in this status. Click &ldquo;+ Add to Cart&rdquo; to plan a purchase.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Add / View / Edit Modal */}
      <Modal
        open={Boolean(selected) || showAdd}
        title={selected ? selected.componentName : 'Add Item to Hardware Cart'}
        subtitle={
          selected
            ? isEditing
              ? 'Editing procurement line item'
              : 'Read-only line item details'
            : 'Draft items preview cost without reducing your Committed Hardware budget'
        }
        onClose={() =>
          guardUnsaved(() => {
            setSelected(null);
            setShowAdd(false);
            setIsEditing(false);
          })
        }
        maxWidth="max-w-2xl"
      >
        {selected && !isEditing ? (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between">
              <span className={`px-2 py-0.5 text-xs rounded ${t.badge}`}>
                {STATUS_LABELS[selected.status]}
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
              <ReadOnlyField label="Category" value={selected.category} />
              <ReadOnlyField label="Vendor" value={selected.vendorName || '—'} />
              <ReadOnlyField
                label="Unit Price (Ex-GST)"
                value={formatINR(selected.unitPrice)}
                mono
              />
              <ReadOnlyField label="Quantity" value={String(selected.quantity)} mono />
              <ReadOnlyField
                label="Line Subtotal (Ex-GST)"
                value={formatINR(selected.unitPrice * selected.quantity)}
                mono
              />
              <ReadOnlyField
                label={`GST (${selected.gstPercent}%)`}
                value={formatINR(
                  Math.round((selected.unitPrice * selected.quantity * selected.gstPercent) / 100),
                )}
                mono
              />
              <ReadOnlyField
                label="Quote Valid Until"
                value={selected.quoteValidUntil ? formatDateDDMMMYYYY(selected.quoteValidUntil) : '—'}
              />
              <ReadOnlyField
                label="Product / Quote URL"
                value={selected.productLink || '—'}
              />
              <ReadOnlyField label="Notes" value={selected.notes} span={2} />
            </dl>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-3 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Component Name</label>
                <input
                  type="text"
                  value={componentName}
                  onChange={(e) => setComponentName(e.target.value)}
                  placeholder="RTX 5060 Ti 16GB OC"
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as HardwareCartCategory)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Unit Price Ex-GST (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={unitPriceInr}
                  onChange={(e) => setUnitPriceInr(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium mb-1">Quantity</label>
                  <input
                    type="number"
                    min={1}
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className={`w-full px-3 py-1.5 rounded ${t.input}`}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">GST %</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step="0.5"
                    value={gstPercent}
                    onChange={(e) => setGstPercent(e.target.value)}
                    className={`w-full px-3 py-1.5 rounded ${t.input}`}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Vendor</label>
                <input
                  type="text"
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="MDComputers / Vedant / Local"
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Quote Valid Until</label>
                <input
                  type="date"
                  value={quoteValidUntil}
                  onChange={(e) => setQuoteValidUntil(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Product / Quote Link</label>
                <input
                  type="url"
                  value={productLink}
                  onChange={(e) => setProductLink(e.target.value)}
                  placeholder="https://..."
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              />
            </div>

            <div className={`p-3 border rounded ${t.surfaceMuted} text-xs flex flex-wrap justify-between gap-2`}>
              <span>Subtotal Ex-GST: <strong className="font-mono">{formatINR(formSubtotal)}</strong></span>
              <span>Recoverable GST: <strong className="font-mono">{formatINR(formGst)}</strong></span>
              <span>Cash Out Total: <strong className="font-mono">{formatINR(formSubtotal + formGst)}</strong></span>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() =>
                  guardUnsaved(() => {
                    if (selected) {
                      openItem(selected);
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
        open={Boolean(receiveTarget)}
        title="Mark Received & Record Expense?"
        message={
          receiveTarget
            ? `Marking "${receiveTarget.componentName}" (x${receiveTarget.quantity}) as received will log a paid Hardware & Peripherals expense in Money → Ledger and route GST to Recoverable Input Credit.`
            : ''
        }
        confirmLabel="Mark Received & Log Expense"
        onCancel={() => setReceiveTarget(null)}
        onConfirm={() => {
          const item = receiveTarget;
          setReceiveTarget(null);
          if (item) void handleTransition(item, 'received');
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDiscard)}
        title="Discard Unsaved Changes?"
        message="You have unsaved changes to this cart item."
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
