import { useMemo, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DataTable, type ColumnDef, type FilterDef } from '../components/DataTable';
import { HardwareCartPanel } from '../components/HardwareCartPanel';
import { Modal } from '../components/Modal';
import { ReadOnlyField } from '../components/ReadOnlyField';
import { useTheme } from '../components/ThemeContext';
import { studioDb } from '../db/studioDb';
import type {
  Asset,
  AssetStatus,
  Expense,
  HardwareCartItem,
  Person,
  PriceQuote,
  StudioSettings,
} from '../types/models';
import { daysBetweenIso } from '../utils/dates';
import {
  formatDateDDMMMYYYY,
  formatINR,
  formatINRCompact,
  inrToPaise,
  paiseToInr,
} from '../utils/format';
import { useBeforeUnloadWarning } from '../utils/useUnsavedChanges';

interface HardwareScreenProps {
  assets: Asset[];
  priceQuotes: PriceQuote[];
  hardwareCartItems: HardwareCartItem[];
  expenses: Expense[];
  people: Person[];
  settings: StudioSettings;
  onRefresh: () => void;
}

type HardwareView = 'by_item' | 'by_person' | 'by_price' | 'quotes' | 'cart';

export function HardwareScreen({
  assets,
  priceQuotes,
  hardwareCartItems,
  expenses,
  people,
  settings,
  onRefresh,
}: HardwareScreenProps) {
  const t = useTheme();
  const [view, setView] = useState<HardwareView>('cart');
  const [editing, setEditing] = useState<Asset | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [showAssetModal, setShowAssetModal] = useState(false);
  const [pendingDiscard, setPendingDiscard] = useState<(() => void) | null>(null);

  // Asset edit/create form
  const [tag, setTag] = useState('');
  const [type, setType] = useState('workstation');
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [qty, setQty] = useState('1');
  const [unitPriceInr, setUnitPriceInr] = useState('0');
  const [status, setStatus] = useState<AssetStatus>('planned');
  const [assignedTo, setAssignedTo] = useState('');
  const [vendor, setVendor] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [serialNo, setSerialNo] = useState('');
  const [buyDate, setBuyDate] = useState('');
  const [warrantyEnd, setWarrantyEnd] = useState('');
  const [cpu, setCpu] = useState('');
  const [gpu, setGpu] = useState('');
  const [ram, setRam] = useState('');
  const [storage, setStorage] = useState('');
  const [board, setBoard] = useState('');
  const [psu, setPsu] = useState('');
  const [caseName, setCaseName] = useState('');
  const [cooler, setCooler] = useState('');
  const [screen, setScreen] = useState('');

  // Quote modal
  const [showQuoteModal, setShowQuoteModal] = useState(false);
  const [qItem, setQItem] = useState('');
  const [qShop, setQShop] = useState('');
  const [qPriceInr, setQPriceInr] = useState('');
  const [qLink, setQLink] = useState('');
  const [qInStock, setQInStock] = useState(true);

  const personById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const today = new Date().toISOString().slice(0, 10);

  const activeAssets = useMemo(() => assets.filter((a) => !a.archived), [assets]);

  const totals = useMemo(() => {
    const qtySum = activeAssets.reduce((s, a) => s + a.quantity, 0);
    const plannedSum = activeAssets
      .filter((a) => a.status === 'planned')
      .reduce((s, a) => s + a.unitPrice * a.quantity, 0);
    const purchasedSum = activeAssets
      .filter((a) => a.status !== 'planned')
      .reduce((s, a) => s + a.unitPrice * a.quantity, 0);
    const expiringSoon = activeAssets.filter(
      (a) =>
        a.warrantyEnd &&
        daysBetweenIso(today, a.warrantyEnd) >= 0 &&
        daysBetweenIso(today, a.warrantyEnd) <= 60,
    ).length;
    const sharedBase = activeAssets
      .filter((a) => a.seatTier === 'Shared')
      .reduce((s, a) => s + a.unitPrice * a.quantity, 0);
    const sharedWithContingency = Math.round(
      sharedBase * (1 + settings.sharedHardwareContingencyPercent / 100),
    );
    return {
      qtySum,
      plannedSum,
      purchasedSum,
      expiringSoon,
      sharedWithContingency,
    };
  }, [activeAssets, today, settings.sharedHardwareContingencyPercent]);

  const byPersonRows = useMemo(() => {
    return people
      .filter((p) => !p.archived)
      .map((p) => {
        const items = activeAssets.filter((a) => a.assignedTo === p.id);
        const totalValue = items.reduce((s, a) => s + a.unitPrice * a.quantity, 0);
        const purchasedValue = items
          .filter((a) => a.status !== 'planned')
          .reduce((s, a) => s + a.unitPrice * a.quantity, 0);
        return { person: p, items, totalValue, purchasedValue };
      });
  }, [people, activeAssets]);

  const quoteGroups = useMemo(() => {
    const map = new Map<string, PriceQuote[]>();
    for (const q of priceQuotes) {
      if (q.archived) continue;
      const list = map.get(q.item) ?? [];
      list.push(q);
      map.set(q.item, list);
    }
    return Array.from(map.entries()).map(([item, quotes]) => {
      const sortedByDate = [...quotes].sort((a, b) =>
        b.dateChecked.localeCompare(a.dateChecked),
      );
      const inStockQuotes = quotes.filter((q) => q.inStock);
      const cheapestInStock =
        inStockQuotes.length > 0
          ? [...inStockQuotes].sort((a, b) => a.price - b.price)[0]!
          : null;
      const latest = sortedByDate[0]!;
      const prev = sortedByDate[1] ?? null;
      const priceDelta = prev ? latest.price - prev.price : 0;
      return { item, quotes: sortedByDate, cheapestInStock, priceDelta };
    });
  }, [priceQuotes]);

  const isDirty = Boolean(
    showAssetModal &&
      isEditing &&
      editing &&
      (tag.trim() !== editing.tag ||
        type.trim() !== editing.type ||
        make.trim() !== editing.make ||
        model.trim() !== editing.model ||
        Math.max(1, Number(qty || 1)) !== editing.quantity ||
        inrToPaise(Number(unitPriceInr || 0)) !== editing.unitPrice ||
        status !== editing.status ||
        (assignedTo || null) !== editing.assignedTo ||
        vendor.trim() !== editing.vendor ||
        invoiceNo.trim() !== editing.invoiceNo ||
        serialNo.trim() !== editing.serialNo ||
        (buyDate || null) !== editing.buyDate ||
        (warrantyEnd || null) !== editing.warrantyEnd ||
        cpu !== editing.specs.cpu ||
        gpu !== editing.specs.gpu ||
        ram !== editing.specs.ram ||
        storage !== editing.specs.storage ||
        board !== editing.specs.board ||
        psu !== editing.specs.psu ||
        caseName !== editing.specs.case ||
        cooler !== editing.specs.cooler ||
        screen !== editing.specs.screen),
  );

  useBeforeUnloadWarning(isDirty);

  function guardUnsaved(action: () => void) {
    if (isDirty) {
      setPendingDiscard(() => action);
    } else {
      action();
    }
  }

  function openAddAsset() {
    setEditing(null);
    setIsEditing(true);
    setTag(`AST-${String(assets.length + 1).padStart(3, '0')}`);
    setType('workstation');
    setMake('');
    setModel('');
    setQty('1');
    setUnitPriceInr('0');
    setStatus('planned');
    setAssignedTo('');
    setVendor('');
    setInvoiceNo('');
    setSerialNo('');
    setBuyDate('');
    setWarrantyEnd('');
    setCpu('');
    setGpu('');
    setRam('');
    setStorage('');
    setBoard('');
    setPsu('');
    setCaseName('');
    setCooler('');
    setScreen('');
    setShowAssetModal(true);
  }

  function openViewAsset(a: Asset) {
    setEditing(a);
    setIsEditing(false);
    setTag(a.tag);
    setType(a.type);
    setMake(a.make);
    setModel(a.model);
    setQty(String(a.quantity));
    setUnitPriceInr(String(paiseToInr(a.unitPrice)));
    setStatus(a.status);
    setAssignedTo(a.assignedTo ?? '');
    setVendor(a.vendor);
    setInvoiceNo(a.invoiceNo);
    setSerialNo(a.serialNo);
    setBuyDate(a.buyDate ?? '');
    setWarrantyEnd(a.warrantyEnd ?? '');
    setCpu(a.specs.cpu);
    setGpu(a.specs.gpu);
    setRam(a.specs.ram);
    setStorage(a.specs.storage);
    setBoard(a.specs.board);
    setPsu(a.specs.psu);
    setCaseName(a.specs.case);
    setCooler(a.specs.cooler);
    setScreen(a.specs.screen);
    setShowAssetModal(true);
  }

  async function handleSaveAsset(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      tag: tag.trim(),
      type: type.trim(),
      make: make.trim(),
      model: model.trim(),
      quantity: Math.max(1, Number(qty || 1)),
      unitPrice: inrToPaise(Number(unitPriceInr || 0)),
      status,
      assignedTo: assignedTo || null,
      vendor: vendor.trim(),
      invoiceNo: invoiceNo.trim(),
      serialNo: serialNo.trim(),
      buyDate: buyDate || null,
      warrantyEnd: warrantyEnd || null,
      specs: {
        cpu,
        gpu,
        ram,
        storage,
        board,
        psu,
        case: caseName,
        cooler,
        screen,
      },
    };
    if (editing) {
      await studioDb.updateAsset(editing.id, payload);
    } else {
      await studioDb.createAsset(payload);
    }
    setShowAssetModal(false);
    setIsEditing(false);
    onRefresh();
  }

  async function handleAddQuote(e: React.FormEvent) {
    e.preventDefault();
    await studioDb.createPriceQuote({
      item: qItem.trim(),
      shop: qShop.trim(),
      price: inrToPaise(Number(qPriceInr || 0)),
      link: qLink.trim(),
      dateChecked: today,
      inStock: qInStock,
      validUntil: null,
    });
    setShowQuoteModal(false);
    setQItem('');
    setQShop('');
    setQPriceInr('');
    setQLink('');
    onRefresh();
  }

  const columns: ColumnDef<Asset>[] = [
    {
      key: 'tag',
      header: 'Tag / Item',
      sortValue: (r) => r.tag,
      csvValue: (r) => r.tag,
      render: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold">{r.tag}</p>
          <p className="text-xs font-medium">{r.model}</p>
          {r.specs.cpu && (
            <p className={`text-[11px] ${t.muted}`}>
              {r.specs.cpu} · {r.specs.gpu} · {r.specs.ram}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      sortValue: (r) => r.type,
      csvValue: (r) => r.type,
      render: (r) => <span className={`px-2 py-0.5 text-xs rounded ${t.badge}`}>{r.type}</span>,
    },
    {
      key: 'assigned',
      header: 'Assigned To',
      sortValue: (r) => (r.assignedTo ? personById.get(r.assignedTo)?.name ?? '' : 'Shared'),
      csvValue: (r) => (r.assignedTo ? personById.get(r.assignedTo)?.name ?? '' : 'Shared'),
      render: (r) => (
        <span className="text-xs">
          {r.assignedTo ? personById.get(r.assignedTo)?.name ?? r.assignedTo : 'Shared Studio'}
        </span>
      ),
    },
    {
      key: 'qty',
      header: 'Qty',
      align: 'right',
      sortValue: (r) => r.quantity,
      csvValue: (r) => r.quantity,
      render: (r) => <span className="font-mono">{r.quantity}</span>,
    },
    {
      key: 'total',
      header: 'Total Price',
      align: 'right',
      sortValue: (r) => r.unitPrice * r.quantity,
      csvValue: (r) => paiseToInr(r.unitPrice * r.quantity),
      render: (r) => (
        <span className="font-mono">{formatINR(r.unitPrice * r.quantity)}</span>
      ),
    },
    {
      key: 'warranty',
      header: 'Warranty',
      sortValue: (r) => r.warrantyEnd ?? '',
      csvValue: (r) => r.warrantyEnd ?? '',
      render: (r) => (
        <span className={`text-xs ${t.muted}`}>
          {r.warrantyEnd ? formatDateDDMMMYYYY(r.warrantyEnd) : '—'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (r) => r.status,
      csvValue: (r) => r.status,
      render: (r) => (
        <span
          className={`px-2 py-0.5 text-xs ${
            r.status === 'in use'
              ? t.badgeSuccess
              : r.status === 'repair' || r.status === 'retired'
                ? t.badgeDanger
                : r.status === 'ordered' || r.status === 'spare'
                  ? t.badgeInfo
                  : t.badgeWarning
          }`}
        >
          {r.status}
        </span>
      ),
    },
  ];

  const filters: FilterDef<Asset>[] = [
    {
      id: 'status',
      label: 'Status',
      options: [
        { value: 'planned', label: 'Planned' },
        { value: 'ordered', label: 'Ordered' },
        { value: 'in use', label: 'In Use' },
        { value: 'spare', label: 'Spare' },
        { value: 'repair', label: 'Repair' },
        { value: 'retired', label: 'Retired' },
      ],
      match: (r, val) => r.status === val,
    },
    {
      id: 'tier',
      label: 'Tier',
      options: [
        { value: 'Standard', label: 'Standard Seat' },
        { value: '3D', label: '3D Seat' },
        { value: 'Shared', label: 'Shared Studio' },
      ],
      match: (r, val) => r.seatTier === val,
    },
  ];

  const sortedByPrice = useMemo(
    () => [...activeAssets].sort((a, b) => b.unitPrice * b.quantity - a.unitPrice * a.quantity),
    [activeAssets],
  );

  return (
    <div className="space-y-4">
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className={`p-3.5 border rounded ${t.surface}`}>
          <p className={`text-xs ${t.muted}`}>Total Units</p>
          <p className="text-xl font-semibold font-mono mt-0.5">{totals.qtySum}</p>
        </div>
        <div className={`p-3.5 border rounded ${t.surface}`}>
          <p className={`text-xs ${t.muted}`}>Planned Value</p>
          <p className="text-xl font-semibold font-mono mt-0.5">{formatINRCompact(totals.plannedSum)}</p>
        </div>
        <div className={`p-3.5 border rounded ${t.surface}`}>
          <p className={`text-xs ${t.muted}`}>Purchased / Paid Value</p>
          <p className="text-xl font-semibold font-mono mt-0.5">{formatINRCompact(totals.purchasedSum)}</p>
        </div>
        <div className={`p-3.5 border rounded ${t.surface}`}>
          <p className={`text-xs ${t.muted}`}>13-Seat Plan Budget (+8%)</p>
          <p className="text-xl font-semibold font-mono mt-0.5">
            {formatINRCompact(settings.hardwareSeatPlanBudget)}
          </p>
        </div>
        <div className={`p-3.5 border rounded ${t.surface}`}>
          <p className={`text-xs ${t.muted}`}>Shared Budget (+10%)</p>
          <p className="text-xl font-semibold font-mono mt-0.5">
            {formatINRCompact(totals.sharedWithContingency)}
          </p>
          <p className={`text-[11px] ${t.muted}`}>{totals.expiringSoon} warranty ≤60d</p>
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['cart', `Procurement Cart (${hardwareCartItems.filter((c) => !c.archived).length})`],
            ['by_item', 'By Item'],
            ['by_person', 'By Person'],
            ['by_price', 'By Price'],
            ['quotes', 'Quote Comparison'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setView(k)}
            className={`px-3 py-1.5 text-xs rounded cursor-pointer ${
              view === k ? t.tabActive : t.tabInactive
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {(view === 'by_item' || view === 'by_price') && (
        <DataTable
          title={view === 'by_price' ? 'Hardware Ranked by Total Price' : 'All Hardware & Studio Assets'}
          rows={view === 'by_price' ? sortedByPrice : assets}
          columns={columns}
          searchPlaceholder="Search tag, model, CPU, GPU, vendor..."
          searchText={(r) =>
            `${r.tag} ${r.model} ${r.type} ${r.vendor} ${r.specs.cpu} ${r.specs.gpu}`
          }
          filters={filters}
          onAdd={openAddAsset}
          addLabel="+ Add Asset"
          onEdit={openViewAsset}
          onRowClick={openViewAsset}
          actionLabel="View"
          onArchiveToggle={async (r) => {
            await studioDb.updateAsset(r.id, { archived: !r.archived });
            onRefresh();
          }}
          csvFilename="studio-hardware.csv"
        />
      )}

      {view === 'by_person' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {byPersonRows.map(({ person, items, totalValue, purchasedValue }) => (
            <div key={person.id} className={`border rounded p-4 ${t.surface} space-y-2`}>
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-sm font-semibold">{person.name}</p>
                  <p className={`text-xs ${t.muted}`}>{person.role}</p>
                </div>
                <div className="text-right font-mono text-xs">
                  <p className="font-semibold">{formatINR(totalValue)}</p>
                  <p className={t.muted}>Paid: {formatINR(purchasedValue)}</p>
                </div>
              </div>
              <div className="space-y-1 pt-2 border-t border-current/10 text-xs">
                {items.map((a) => (
                  <div key={a.id} className="flex items-center justify-between">
                    <span>
                      <span className="font-mono">{a.tag}</span> · {a.model}
                    </span>
                    <span className="font-mono">
                      {formatINR(a.unitPrice * a.quantity)} ({a.status})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {view === 'quotes' && (
        <div className={`border rounded ${t.surface}`}>
          <div className={`p-3.5 border-b ${t.border} flex items-center justify-between`}>
            <h3 className="text-sm font-semibold">Quote Comparison</h3>
            <button
              type="button"
              onClick={() => setShowQuoteModal(true)}
              className={`px-3 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
            >
              + Add Price Quote
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className={t.tableHeader}>
                  <th className="py-2.5 px-3 text-left">Item</th>
                  <th className="py-2.5 px-3 text-left">Cheapest In Stock</th>
                  <th className="py-2.5 px-3 text-right">Price</th>
                  <th className="py-2.5 px-3 text-right">Change Since Last</th>
                  <th className="py-2.5 px-3 text-left">Latest Check</th>
                </tr>
              </thead>
              <tbody>
                {quoteGroups.map((g) => (
                  <tr key={g.item} className={`border-b ${t.border} last:border-b-0`}>
                    <td className="py-2.5 px-3 font-medium">
                      {g.item}
                      <span className={`block text-[11px] ${t.muted}`}>
                        {g.quotes.length} quote(s)
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      {g.cheapestInStock
                        ? `${g.cheapestInStock.shop} (${g.cheapestInStock.notes})`
                        : 'Out of stock'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      {g.cheapestInStock ? formatINR(g.cheapestInStock.price) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      {g.priceDelta !== 0 ? formatINR(g.priceDelta) : 'No change'}
                    </td>
                    <td className="py-2.5 px-3">
                      {formatDateDDMMMYYYY(g.quotes[0]?.dateChecked)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {view === 'cart' && (
        <HardwareCartPanel
          items={hardwareCartItems}
          expenses={expenses}
          settings={settings}
          onRefresh={onRefresh}
        />
      )}

      {/* View / Edit / Add Asset Modal */}
      <Modal
        open={showAssetModal}
        title={editing ? `${editing.tag} — ${editing.model}` : 'Add Asset'}
        subtitle={
          editing ? (isEditing ? 'Editing hardware asset' : 'Read-only view') : 'New studio asset'
        }
        onClose={() =>
          guardUnsaved(() => {
            setShowAssetModal(false);
            setIsEditing(false);
          })
        }
        maxWidth="max-w-3xl"
      >
        {editing && !isEditing ? (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between">
              <p className={`text-xs ${t.muted}`}>Read-only view. Click Edit to change details or specs.</p>
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className={`px-3 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
              >
                Edit
              </button>
            </div>
            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-1">
              <ReadOnlyField label="Tag" value={editing.tag} mono />
              <ReadOnlyField label="Type" value={editing.type} />
              <ReadOnlyField label="Status" value={editing.status} />
              <ReadOnlyField label="Make" value={editing.make} />
              <ReadOnlyField label="Model" value={editing.model} />
              <ReadOnlyField
                label="Assigned To"
                value={
                  editing.assignedTo
                    ? personById.get(editing.assignedTo)?.name ?? editing.assignedTo
                    : 'Shared Studio'
                }
              />
              <ReadOnlyField label="Quantity" value={editing.quantity} mono />
              <ReadOnlyField label="Unit Price" value={formatINR(editing.unitPrice)} mono />
              <ReadOnlyField
                label="Total Value"
                value={formatINR(editing.unitPrice * editing.quantity)}
                mono
              />
              <ReadOnlyField label="Serial No" value={editing.serialNo} mono />
              <ReadOnlyField label="Vendor" value={editing.vendor} />
              <ReadOnlyField label="Invoice No" value={editing.invoiceNo} mono />
              <ReadOnlyField label="Buy Date" value={formatDateDDMMMYYYY(editing.buyDate)} />
              <ReadOnlyField label="Warranty End" value={formatDateDDMMMYYYY(editing.warrantyEnd)} />
            </dl>
            {(editing.specs.cpu || editing.specs.gpu || editing.specs.screen) && (
              <div className={`p-3 border rounded ${t.surfaceMuted}`}>
                <p className="text-xs font-semibold mb-2">Specs</p>
                <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-1">
                  <ReadOnlyField label="CPU" value={editing.specs.cpu} />
                  <ReadOnlyField label="GPU" value={editing.specs.gpu} />
                  <ReadOnlyField label="RAM" value={editing.specs.ram} />
                  <ReadOnlyField label="Storage" value={editing.specs.storage} />
                  <ReadOnlyField label="Board" value={editing.specs.board} />
                  <ReadOnlyField label="PSU" value={editing.specs.psu} />
                  <ReadOnlyField label="Case" value={editing.specs.case} />
                  <ReadOnlyField label="Cooler" value={editing.specs.cooler} />
                  <ReadOnlyField label="Screen" value={editing.specs.screen} />
                </dl>
              </div>
            )}
          </div>
        ) : (
        <form onSubmit={handleSaveAsset} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">Tag</label>
              <input
                type="text"
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                className={`w-full px-2.5 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Type</label>
              <input
                type="text"
                value={type}
                onChange={(e) => setType(e.target.value)}
                className={`w-full px-2.5 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AssetStatus)}
                className={`w-full px-2.5 py-1.5 rounded ${t.input}`}
              >
                <option value="planned">Planned</option>
                <option value="ordered">Ordered</option>
                <option value="in use">In Use</option>
                <option value="spare">Spare</option>
                <option value="repair">Repair</option>
                <option value="retired">Retired</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Make</label>
              <input
                type="text"
                value={make}
                onChange={(e) => setMake(e.target.value)}
                className={`w-full px-2.5 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Model</label>
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className={`w-full px-2.5 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Assigned To</label>
              <select
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                className={`w-full px-2.5 py-1.5 rounded ${t.input}`}
              >
                <option value="">Shared Studio</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Quantity</label>
              <input
                type="number"
                min={1}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className={`w-full px-2.5 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Unit Price (₹)</label>
              <input
                type="number"
                value={unitPriceInr}
                onChange={(e) => setUnitPriceInr(e.target.value)}
                className={`w-full px-2.5 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Serial No</label>
              <input
                type="text"
                value={serialNo}
                onChange={(e) => setSerialNo(e.target.value)}
                className={`w-full px-2.5 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Vendor</label>
              <input
                type="text"
                value={vendor}
                onChange={(e) => setVendor(e.target.value)}
                className={`w-full px-2.5 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Invoice No</label>
              <input
                type="text"
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                className={`w-full px-2.5 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Buy Date</label>
              <input
                type="date"
                value={buyDate}
                onChange={(e) => setBuyDate(e.target.value)}
                className={`w-full px-2.5 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Warranty End</label>
              <input
                type="date"
                value={warrantyEnd}
                onChange={(e) => setWarrantyEnd(e.target.value)}
                className={`w-full px-2.5 py-1.5 rounded ${t.input}`}
              />
            </div>
          </div>

          <div className={`p-3 border rounded ${t.surfaceMuted}`}>
            <p className="font-semibold mb-2">Specs</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input placeholder="CPU" value={cpu} onChange={(e) => setCpu(e.target.value)} className={`px-2 py-1 rounded ${t.input}`} />
              <input placeholder="GPU" value={gpu} onChange={(e) => setGpu(e.target.value)} className={`px-2 py-1 rounded ${t.input}`} />
              <input placeholder="RAM" value={ram} onChange={(e) => setRam(e.target.value)} className={`px-2 py-1 rounded ${t.input}`} />
              <input placeholder="Storage" value={storage} onChange={(e) => setStorage(e.target.value)} className={`px-2 py-1 rounded ${t.input}`} />
              <input placeholder="Board" value={board} onChange={(e) => setBoard(e.target.value)} className={`px-2 py-1 rounded ${t.input}`} />
              <input placeholder="PSU" value={psu} onChange={(e) => setPsu(e.target.value)} className={`px-2 py-1 rounded ${t.input}`} />
              <input placeholder="Case" value={caseName} onChange={(e) => setCaseName(e.target.value)} className={`px-2 py-1 rounded ${t.input}`} />
              <input placeholder="Cooler" value={cooler} onChange={(e) => setCooler(e.target.value)} className={`px-2 py-1 rounded ${t.input}`} />
              <input placeholder="Screen" value={screen} onChange={(e) => setScreen(e.target.value)} className={`px-2 py-1 rounded ${t.input}`} />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() =>
                guardUnsaved(() => {
                  if (editing) {
                    openViewAsset(editing);
                  } else {
                    setShowAssetModal(false);
                  }
                })
              }
              className={`px-3 py-1.5 rounded ${t.btnSecondary} cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-4 py-1.5 rounded ${t.btnPrimary} cursor-pointer`}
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
        message="You have unsaved edits to this asset. Leaving now will discard them."
        confirmLabel="Discard Changes"
        cancelLabel="Keep Editing"
        onCancel={() => setPendingDiscard(null)}
        onConfirm={() => {
          const fn = pendingDiscard;
          setPendingDiscard(null);
          fn?.();
        }}
      />

      {/* Add Price Quote Modal */}
      <Modal
        open={showQuoteModal}
        title="Add Price Quote"
        onClose={() => setShowQuoteModal(false)}
      >
        <form onSubmit={handleAddQuote} className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-medium mb-1">Item Name</label>
            <input
              type="text"
              value={qItem}
              onChange={(e) => setQItem(e.target.value)}
              placeholder="e.g. Ryzen 5 9600X"
              className={`w-full px-3 py-1.5 rounded ${t.input}`}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Shop / Vendor</label>
              <input
                type="text"
                value={qShop}
                onChange={(e) => setQShop(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Price (₹)</label>
              <input
                type="number"
                value={qPriceInr}
                onChange={(e) => setQPriceInr(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Link (optional)</label>
            <input
              type="text"
              value={qLink}
              onChange={(e) => setQLink(e.target.value)}
              className={`w-full px-3 py-1.5 rounded ${t.input}`}
            />
          </div>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={qInStock}
              onChange={(e) => setQInStock(e.target.checked)}
            />
            In stock
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowQuoteModal(false)}
              className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-4 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
            >
              Save Quote
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
