import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowRight,
  Bug,
  CornerDownLeft,
  Cpu,
  HardDrive,
  LayoutDashboard,
  Moon,
  Receipt,
  Search,
  Settings2,
  Sun,
  TrendingUp,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { QuickAddKind } from './QuickAddModal';
import { useTheme } from './ThemeContext';
import type {
  Asset,
  Defect,
  Expense,
  HardwareCartItem,
  Person,
  RunningCost,
} from '../types/models';
import { NAV_SECTIONS, type SectionId, type TabId } from '../utils/navigation';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  people: Person[];
  assets: Asset[];
  hardwareCartItems: HardwareCartItem[];
  expenses: Expense[];
  defects: Defect[];
  runningCosts: RunningCost[];
  onNavigate: (tabId: TabId) => void;
  onQuickAdd: (kind: QuickAddKind) => void;
  onToggleTheme: () => void;
  dark: boolean;
}

interface PaletteItem {
  id: string;
  group: 'Navigation' | 'Quick Actions' | 'Records';
  label: string;
  sub: string;
  icon: 'nav' | 'person' | 'cart' | 'asset' | 'expense' | 'defect' | 'action' | 'theme';
  sectionId?: SectionId;
  run: () => void;
}

function getSectionIcon(sectionId?: SectionId) {
  switch (sectionId) {
    case 'home':
      return <LayoutDashboard className="w-4 h-4 shrink-0" />;
    case 'money':
      return <Wallet className="w-4 h-4 shrink-0" />;
    case 'team':
      return <Users className="w-4 h-4 shrink-0" />;
    case 'assets':
      return <HardDrive className="w-4 h-4 shrink-0" />;
    case 'insights':
      return <TrendingUp className="w-4 h-4 shrink-0" />;
    case 'system':
    default:
      return <Settings2 className="w-4 h-4 shrink-0" />;
  }
}

export function CommandPalette({
  open,
  onClose,
  people,
  assets,
  hardwareCartItems,
  expenses,
  defects,
  runningCosts,
  onNavigate,
  onQuickAdd,
  onToggleTheme,
  dark,
}: CommandPaletteProps) {
  const t = useTheme();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const id = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 10);
    return () => window.clearTimeout(id);
  }, [open]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list: PaletteItem[] = [];

    // Navigation items
    for (const sec of NAV_SECTIONS) {
      for (const tab of sec.tabs) {
        const hay = `${sec.label} ${tab.label} ${tab.id}`.toLowerCase();
        if (!q || hay.includes(q)) {
          list.push({
            id: `nav:${sec.id}:${tab.id}`,
            group: 'Navigation',
            label: tab.label,
            sub: `${sec.label} section`,
            icon: 'nav',
            sectionId: sec.id,
            run: () => {
              onNavigate(tab.id);
              onClose();
            },
          });
        }
      }
    }

    // Quick actions
    const actions: Array<{
      id: string;
      label: string;
      sub: string;
      keywords: string;
      icon: PaletteItem['icon'];
      run: () => void;
    }> = [
      {
        id: 'act:expense',
        label: 'Log Expense',
        sub: 'Quick add vendor invoice or bill',
        keywords: 'add expense invoice bill payment gst',
        icon: 'action',
        run: () => {
          onClose();
          onQuickAdd('expense');
        },
      },
      {
        id: 'act:income',
        label: 'Log Income',
        sub: 'Quick add tranche or milestone payment',
        keywords: 'add income cash tranche funding',
        icon: 'expense',
        run: () => {
          onClose();
          onQuickAdd('income');
        },
      },
      {
        id: 'act:defect',
        label: 'Report Defect / Issue',
        sub: 'Quick add workstation or studio defect',
        keywords: 'add defect bug issue broken repair',
        icon: 'defect',
        run: () => {
          onClose();
          onQuickAdd('defect');
        },
      },
      {
        id: 'act:theme',
        label: dark ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        sub: 'Toggle monochrome studio appearance',
        keywords: 'theme dark light monochrome appearance color',
        icon: 'theme',
        run: () => {
          onToggleTheme();
          onClose();
        },
      },
    ];

    for (const act of actions) {
      if (!q || `${act.label} ${act.sub} ${act.keywords}`.toLowerCase().includes(q)) {
        list.push({
          id: act.id,
          group: 'Quick Actions',
          label: act.label,
          sub: act.sub,
          icon: act.icon,
          run: act.run,
        });
      }
    }

    // Live record matches (prioritize when searching)
    if (q) {
      for (const p of people) {
        if (`${p.name} ${p.role} ${p.employeeCode} ${p.department}`.toLowerCase().includes(q)) {
          list.push({
            id: `person:${p.id}`,
            group: 'Records',
            label: p.name,
            sub: `${p.employeeCode} · ${p.role} (${p.department})`,
            icon: 'person',
            run: () => {
              onNavigate('people');
              onClose();
            },
          });
        }
      }

      for (const hc of hardwareCartItems) {
        if (
          `${hc.componentName} ${hc.vendorName} ${hc.category} ${hc.notes}`
            .toLowerCase()
            .includes(q)
        ) {
          list.push({
            id: `cart:${hc.id}`,
            group: 'Records',
            label: hc.componentName,
            sub: `Hardware Cart · ${hc.vendorName || hc.category} · Qty ${hc.quantity}`,
            icon: 'cart',
            run: () => {
              onNavigate('hardware');
              onClose();
            },
          });
        }
      }

      for (const a of assets) {
        if (`${a.tag} ${a.model} ${a.specs.cpu} ${a.specs.gpu}`.toLowerCase().includes(q)) {
          list.push({
            id: `asset:${a.id}`,
            group: 'Records',
            label: `${a.tag} (${a.model})`,
            sub: `Hardware Asset · ${a.status}`,
            icon: 'asset',
            run: () => {
              onNavigate('hardware');
              onClose();
            },
          });
        }
      }

      for (const e of expenses) {
        if (`${e.vendor} ${e.invoiceNo} ${e.category}`.toLowerCase().includes(q)) {
          list.push({
            id: `exp:${e.id}`,
            group: 'Records',
            label: e.vendor,
            sub: `Expense · ${e.category}${e.invoiceNo ? ` · ${e.invoiceNo}` : ''}`,
            icon: 'expense',
            run: () => {
              onNavigate('expenses');
              onClose();
            },
          });
        }
      }

      for (const rc of runningCosts) {
        if (`${rc.name} ${rc.vendor} ${rc.category}`.toLowerCase().includes(q)) {
          list.push({
            id: `rc:${rc.id}`,
            group: 'Records',
            label: rc.name,
            sub: `Running Cost · ${rc.vendor || rc.category}`,
            icon: 'expense',
            run: () => {
              onNavigate('running-costs');
              onClose();
            },
          });
        }
      }

      for (const d of defects) {
        if (`${d.title} ${d.reportedBy} ${d.severity}`.toLowerCase().includes(q)) {
          list.push({
            id: `def:${d.id}`,
            group: 'Records',
            label: d.title,
            sub: `Defect · ${d.status} · ${d.severity}`,
            icon: 'defect',
            run: () => {
              onNavigate('defects');
              onClose();
            },
          });
        }
      }
    }

    return list.slice(0, 24);
  }, [
    query,
    people,
    hardwareCartItems,
    assets,
    expenses,
    runningCosts,
    defects,
    dark,
    onNavigate,
    onQuickAdd,
    onToggleTheme,
    onClose,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((idx) => (items.length === 0 ? 0 : (idx + 1) % items.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((idx) =>
          items.length === 0 ? 0 : (idx - 1 + items.length) % items.length,
        );
      } else if (e.key === 'Enter') {
        const current = items[activeIndex];
        if (current) {
          e.preventDefault();
          current.run();
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, items, activeIndex, onClose]);

  if (!open) return null;

  const groups: Array<PaletteItem['group']> = ['Quick Actions', 'Records', 'Navigation'];

  function renderItemIcon(item: PaletteItem) {
    switch (item.icon) {
      case 'nav':
        return getSectionIcon(item.sectionId);
      case 'person':
        return <User className="w-4 h-4 shrink-0" />;
      case 'cart':
        return <Cpu className="w-4 h-4 shrink-0" />;
      case 'asset':
        return <HardDrive className="w-4 h-4 shrink-0" />;
      case 'expense':
        return <ArrowDownLeft className="w-4 h-4 shrink-0" />;
      case 'defect':
        return <Bug className="w-4 h-4 shrink-0" />;
      case 'theme':
        return dark ? <Sun className="w-4 h-4 shrink-0" /> : <Moon className="w-4 h-4 shrink-0" />;
      case 'action':
      default:
        return <Receipt className="w-4 h-4 shrink-0" />;
    }
  }

  let flatCursor = -1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/70 backdrop-blur-xs animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full max-w-xl rounded-xl border ${t.surface} shadow-2xl overflow-hidden animate-modal-in`}
      >
        <div className={`flex items-center gap-2.5 px-3.5 py-3 border-b ${t.border}`}>
          <Search className={`w-4 h-4 shrink-0 ${t.muted}`} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to screen, person, GPU, vendor, or run an action..."
            className={`flex-1 bg-transparent text-sm focus:outline-none ${t.text} placeholder:${t.muted}`}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear command query"
              className={`p-1 rounded-md ${t.btnSecondary} cursor-pointer`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className={`px-2 py-0.5 text-[11px] font-mono ${t.badge} cursor-pointer`}
          >
            Esc
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2 space-y-3">
          {items.length === 0 ? (
            <div className={`py-10 text-center text-xs ${t.muted}`}>
              No matching screens, actions, or studio records found.
            </div>
          ) : (
            groups.map((grp) => {
              const grpItems = items.filter((item) => item.group === grp);
              if (grpItems.length === 0) return null;
              return (
                <div key={grp} className="space-y-1">
                  <p className={`px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider ${t.muted}`}>
                    {grp}
                  </p>
                  {grpItems.map((item) => {
                    flatCursor += 1;
                    const itemIdx = flatCursor;
                    const isActive = itemIdx === activeIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(itemIdx)}
                        onClick={item.run}
                        className={`w-full text-left px-3 py-2 rounded-lg flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                          isActive
                            ? t.dark
                              ? 'bg-zinc-800 text-zinc-50'
                              : 'bg-zinc-100 text-zinc-950'
                            : t.text
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className={isActive ? t.text : t.muted}>{renderItemIcon(item)}</span>
                          <div className="min-w-0">
                            <p className="text-xs font-medium truncate">{item.label}</p>
                            <p className={`text-[11px] truncate ${t.muted}`}>{item.sub}</p>
                          </div>
                        </div>
                        <ArrowRight
                          className={`w-3.5 h-3.5 shrink-0 transition-opacity ${
                            isActive ? 'opacity-80' : 'opacity-0'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        <div
          className={`px-3.5 py-2 border-t ${t.border} ${t.surfaceMuted} flex flex-wrap items-center justify-between gap-2 text-[11px] ${t.muted}`}
        >
          <div className="flex items-center gap-3">
            <span>↑↓ Navigate</span>
            <span className="inline-flex items-center gap-1">
              <CornerDownLeft className="w-3 h-3" /> Select
            </span>
          </div>
          <span>Esc Close</span>
        </div>
      </div>
    </div>
  );
}
