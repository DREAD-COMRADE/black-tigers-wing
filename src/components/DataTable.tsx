import { type ReactNode, useMemo, useState } from 'react';
import { ConfirmDialog } from './ConfirmDialog';
import { useTheme } from './ThemeContext';
import { exportCsvFile } from '../utils/csv';

export interface ColumnDef<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  sortValue?: (row: T) => string | number;
  csvValue?: (row: T) => string | number;
  render: (row: T) => ReactNode;
}

export interface FilterDef<T> {
  id: string;
  label: string;
  options: Array<{ value: string; label: string }>;
  match: (row: T, selected: string) => boolean;
}

interface DataTableProps<T extends { id: string; archived?: boolean }> {
  title?: string;
  rows: T[];
  columns: ColumnDef<T>[];
  searchPlaceholder?: string;
  searchText: (row: T) => string;
  filters?: FilterDef<T>[];
  onAdd?: () => void;
  addLabel?: string;
  onEdit?: (row: T) => void;
  actionLabel?: string;
  onArchiveToggle?: (row: T) => void;
  archiveLabel?: (row: T) => string;
  onRowClick?: (row: T) => void;
  csvFilename?: string;
  extraActions?: ReactNode;
  emptyMessage?: string;
  noRecordsMessage?: string;
}

export function DataTable<T extends { id: string; archived?: boolean }>({
  title,
  rows,
  columns,
  searchPlaceholder = 'Search...',
  searchText,
  filters = [],
  onAdd,
  addLabel = '+ Add',
  onEdit,
  actionLabel = 'View',
  onArchiveToggle,
  archiveLabel,
  onRowClick,
  csvFilename,
  extraActions,
  emptyMessage = 'No records match your search or filters.',
  noRecordsMessage,
}: DataTableProps<T>) {
  const t = useTheme();
  const [query, setQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [filterValues, setFilterValues] = useState<Record<string, string>>({});
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [pendingArchiveRow, setPendingArchiveRow] = useState<T | null>(null);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rows.filter((row) => {
      if (!showArchived && row.archived) return false;
      if (q && !searchText(row).toLowerCase().includes(q)) return false;
      for (const f of filters) {
        const selected = filterValues[f.id] ?? 'all';
        if (selected !== 'all' && !f.match(row, selected)) return false;
      }
      return true;
    });

    if (!sortKey) return list;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortValue) return list;
    const getVal = col.sortValue;
    return [...list].sort((a, b) => {
      const va = getVal(a);
      const vb = getVal(b);
      let cmp = 0;
      if (typeof va === 'number' && typeof vb === 'number') {
        cmp = va - vb;
      } else {
        cmp = String(va).localeCompare(String(vb));
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [rows, showArchived, query, searchText, filters, filterValues, sortKey, sortDir, columns]);

  function toggleSort(key: string) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  }

  function handleExportCsv() {
    if (!csvFilename) return;
    const exportCols = columns.filter((c) => c.csvValue || c.sortValue);
    const headers = exportCols.map((c) => c.header);
    const dataRows = filteredRows.map((row) =>
      exportCols.map((c) => (c.csvValue ? c.csvValue(row) : c.sortValue ? c.sortValue(row) : '')),
    );
    exportCsvFile(csvFilename, headers, dataRows);
  }

  return (
    <div className={`border rounded ${t.surface}`}>
      <div className={`p-3.5 border-b ${t.border} flex flex-wrap items-center gap-2 justify-between`}>
        <div className="flex flex-wrap items-center gap-2">
          {title && <h3 className="text-sm font-semibold mr-2">{title}</h3>}
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            className={`px-2.5 py-1.5 text-xs rounded w-48 sm:w-60 ${t.input}`}
          />
          {filters.map((f) => (
            <select
              key={f.id}
              value={filterValues[f.id] ?? 'all'}
              onChange={(e) =>
                setFilterValues((prev) => ({ ...prev, [f.id]: e.target.value }))
              }
              aria-label={f.label}
              className={`px-2.5 py-1.5 text-xs rounded ${t.input}`}
            >
              <option value="all">{f.label}: All</option>
              {f.options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          ))}
          {onArchiveToggle && (
            <label className={`flex items-center gap-1.5 text-xs ${t.muted} cursor-pointer ml-1`}>
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
              />
              Show archived
            </label>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {extraActions}
          {csvFilename && (
            <button
              type="button"
              onClick={handleExportCsv}
              className={`px-2.5 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
            >
              Export CSV
            </button>
          )}
          {onAdd && (
            <button
              type="button"
              onClick={onAdd}
              className={`px-3 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
            >
              {addLabel}
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className={t.tableHeader}>
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`py-2.5 px-3 font-medium whitespace-nowrap ${
                    col.align === 'right' ? 'text-right' : 'text-left'
                  }`}
                >
                  {col.sortValue ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      className="inline-flex items-center gap-1 hover:underline cursor-pointer"
                    >
                      <span>{col.header}</span>
                      {sortKey === col.key && (
                        <span>{sortDir === 'asc' ? '↑' : '↓'}</span>
                      )}
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              ))}
              {(onEdit || onArchiveToggle) && (
                <th className="py-2.5 px-3 text-right font-medium">Actions</th>
              )}
            </tr>
          </thead>
          <tbody>
            {filteredRows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + (onEdit || onArchiveToggle ? 1 : 0)}
                  className={`py-8 px-4 text-center text-xs ${t.muted}`}
                >
                  {rows.filter((r) => showArchived || !r.archived).length === 0 && noRecordsMessage
                    ? noRecordsMessage
                    : emptyMessage}
                </td>
              </tr>
            ) : (
              filteredRows.map((row) => (
                <tr
                  key={row.id}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`border-b ${t.border} last:border-b-0 ${
                    onRowClick ? 'cursor-pointer hover:opacity-85' : ''
                  } ${row.archived ? 'opacity-50' : ''}`}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`py-2.5 px-3 ${
                        col.align === 'right' ? 'text-right' : 'text-left'
                      }`}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                  {(onEdit || onArchiveToggle) && (
                    <td
                      className="py-2.5 px-3 text-right whitespace-nowrap space-x-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {onEdit && (
                        <button
                          type="button"
                          onClick={() => onEdit(row)}
                          className={`px-2 py-1 text-xs rounded ${t.btnSecondary} cursor-pointer`}
                        >
                          {actionLabel}
                        </button>
                      )}
                      {onArchiveToggle && (
                        <button
                          type="button"
                          onClick={() => setPendingArchiveRow(row)}
                          className={`px-2 py-1 text-xs rounded ${t.btnSecondary} cursor-pointer`}
                        >
                          {archiveLabel ? archiveLabel(row) : row.archived ? 'Restore' : 'Archive'}
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={Boolean(pendingArchiveRow)}
        title={pendingArchiveRow?.archived ? 'Restore Record?' : 'Archive Record?'}
        message={
          pendingArchiveRow?.archived
            ? 'This record will become active in studio lists and totals again.'
            : 'Archived records are hidden from active views and totals, but remain in history and can be restored anytime.'
        }
        confirmLabel={pendingArchiveRow?.archived ? 'Restore' : 'Archive'}
        onCancel={() => setPendingArchiveRow(null)}
        onConfirm={() => {
          if (pendingArchiveRow && onArchiveToggle) {
            onArchiveToggle(pendingArchiveRow);
          }
          setPendingArchiveRow(null);
        }}
      />
    </div>
  );
}
