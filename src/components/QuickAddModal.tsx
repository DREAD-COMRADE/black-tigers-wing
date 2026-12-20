import { useState } from 'react';
import { studioDb } from '../db/studioDb';
import type { Asset, DefectSeverity, IncomeType, Person, Stage } from '../types/models';
import { inrToPaise } from '../utils/format';
import { readFileAsAttachment } from '../utils/csv';
import { notify } from '../utils/feedback';
import { Modal } from './Modal';
import { useTheme } from './ThemeContext';

export type QuickAddKind = 'expense' | 'income' | 'defect' | null;

interface QuickAddModalProps {
  kind: QuickAddKind;
  onClose: () => void;
  onSaved: () => void;
  categories: string[];
  stages: Stage[];
  assets: Asset[];
  people: Person[];
}

export function QuickAddModal({
  kind,
  onClose,
  onSaved,
  categories,
  stages,
  assets,
  people,
}: QuickAddModalProps) {
  const t = useTheme();
  const today = new Date().toISOString().slice(0, 10);

  const [date, setDate] = useState(today);
  const [amountInr, setAmountInr] = useState('');
  const [gstInr, setGstInr] = useState('0');
  const [category, setCategory] = useState(categories[0] ?? 'Other');
  const [vendor, setVendor] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [markPaid, setMarkPaid] = useState(true);
  const [stageId, setStageId] = useState<string>('');
  const [notes, setNotes] = useState('');

  const [incomeSource, setIncomeSource] = useState('');
  const [incomeType, setIncomeType] = useState<IncomeType>('investment');

  const [defectAsset, setDefectAsset] = useState(assets[0]?.id ?? '');
  const [defectReporter, setDefectReporter] = useState(people[0]?.name ?? 'Game Director');
  const [defectTitle, setDefectTitle] = useState('');
  const [defectSeverity, setDefectSeverity] = useState<DefectSeverity>('medium');
  const [warrantyClaim, setWarrantyClaim] = useState(false);

  const [files, setFiles] = useState<FileList | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!kind) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const attachments = files
        ? await Promise.all(Array.from(files).map((f) => readFileAsAttachment(f)))
        : [];

      if (kind === 'expense') {
        const amt = Number(amountInr);
        const gst = Number(gstInr || 0);
        if (!vendor.trim() || !Number.isFinite(amt) || amt <= 0) {
          throw new Error('Please enter a vendor and a positive amount.');
        }
        await studioDb.createExpense({
          date,
          amount: inrToPaise(amt),
          GST: inrToPaise(gst),
          category,
          vendor: vendor.trim(),
          paymentMethod,
          invoiceNo: invoiceNo.trim(),
          paidDate: markPaid ? date : null,
          stage: stageId || null,
          notes,
          attachments,
        });
      } else if (kind === 'income') {
        const amt = Number(amountInr);
        if (!incomeSource.trim() || !Number.isFinite(amt) || amt <= 0) {
          throw new Error('Please enter an income source and a positive amount.');
        }
        await studioDb.createIncome({
          date,
          amount: inrToPaise(amt),
          source: incomeSource.trim(),
          type: incomeType,
          stage: stageId || null,
          notes,
          attachments,
        });
      } else if (kind === 'defect') {
        if (!defectAsset || !defectTitle.trim()) {
          throw new Error('Please select an asset and enter a defect title.');
        }
        await studioDb.createDefect({
          asset: defectAsset,
          reportedDate: date,
          reportedBy: defectReporter,
          title: defectTitle.trim(),
          description: notes,
          severity: defectSeverity,
          photos: attachments,
          warrantyClaim,
          vendor: vendor.trim(),
          repairCost: inrToPaise(Number(amountInr || 0)),
          downtimeDays: 0,
          status: 'open',
          closedDate: null,
          notes,
          attachments,
        });
      }

      if (kind === 'expense') {
        notify.success('Expense logged', `${vendor.trim()} (${category})`);
      } else if (kind === 'income') {
        notify.success('Income logged', incomeSource.trim());
      } else if (kind === 'defect') {
        notify.success('Defect reported', defectTitle.trim());
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save entry.');
    } finally {
      setSaving(false);
    }
  }

  const title =
    kind === 'expense'
      ? 'Quick Add Expense'
      : kind === 'income'
        ? 'Quick Add Income'
        : 'Report Hardware Defect';

  return (
    <Modal open={Boolean(kind)} title={title} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3 text-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1">Date</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={`w-full px-3 py-1.5 rounded ${t.input}`}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">
              {kind === 'defect' ? 'Estimated Repair Cost (₹)' : 'Amount (₹)'}
            </label>
            <input
              type="number"
              step="0.01"
              value={amountInr}
              onChange={(e) => setAmountInr(e.target.value)}
              placeholder="0"
              className={`w-full px-3 py-1.5 rounded ${t.input}`}
              required={kind !== 'defect'}
            />
          </div>
        </div>

        {kind === 'expense' && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">GST (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={gstInr}
                  onChange={(e) => setGstInr(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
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
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Vendor</label>
                <input
                  type="text"
                  value={vendor}
                  onChange={(e) => setVendor(e.target.value)}
                  placeholder="Vendor name"
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Invoice No</label>
                <input
                  type="text"
                  value={invoiceNo}
                  onChange={(e) => setInvoiceNo(e.target.value)}
                  placeholder="Optional"
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Payment Method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                >
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="UPI">UPI</option>
                  <option value="Card">Card</option>
                  <option value="Cash">Cash</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Stage</label>
                <select
                  value={stageId}
                  onChange={(e) => setStageId(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                >
                  <option value="">Unassigned</option>
                  {stages.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={markPaid}
                onChange={(e) => setMarkPaid(e.target.checked)}
              />
              Already paid on this date (deducts from Cash in Hand)
            </label>
          </>
        )}

        {kind === 'income' && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Source</label>
                <input
                  type="text"
                  value={incomeSource}
                  onChange={(e) => setIncomeSource(e.target.value)}
                  placeholder="Investor / Publisher / Director"
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Type</label>
                <select
                  value={incomeType}
                  onChange={(e) => setIncomeType(e.target.value as IncomeType)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                >
                  <option value="investment">Investment</option>
                  <option value="loan">Loan</option>
                  <option value="own money">Own Money</option>
                  <option value="grant">Grant</option>
                  <option value="sales">Sales</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Funding Stage</label>
              <select
                value={stageId}
                onChange={(e) => setStageId(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              >
                <option value="">None</option>
                {stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}

        {kind === 'defect' && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Asset</label>
                <select
                  value={defectAsset}
                  onChange={(e) => setDefectAsset(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                >
                  {assets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.tag} — {a.model}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Severity</label>
                <select
                  value={defectSeverity}
                  onChange={(e) => setDefectSeverity(e.target.value as DefectSeverity)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="blocker">Blocker</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Issue Title</label>
                <input
                  type="text"
                  value={defectTitle}
                  onChange={(e) => setDefectTitle(e.target.value)}
                  placeholder="Short summary of fault"
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Reported By</label>
                <select
                  value={defectReporter}
                  onChange={(e) => setDefectReporter(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                >
                  {people.map((p) => (
                    <option key={p.id} value={p.name}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={warrantyClaim}
                onChange={(e) => setWarrantyClaim(e.target.checked)}
              />
              Covered under warranty claim
            </label>
          </>
        )}

        <div>
          <label className="block text-xs font-medium mb-1">Notes / Description</label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            className={`w-full px-3 py-1.5 rounded ${t.input}`}
          />
        </div>

        <div>
          <label className="block text-xs font-medium mb-1">
            {kind === 'defect' ? 'Photos / Attachments' : 'Bill / Receipt Attachment'}
          </label>
          <input
            type="file"
            multiple
            onChange={(e) => setFiles(e.target.files)}
            className={`w-full text-xs ${t.muted}`}
          />
        </div>

        {error && <p className="text-xs font-medium underline">{error}</p>}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className={`px-4 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer disabled:opacity-50`}
          >
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
