import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  Bug,
  HardDrive,
  LayoutDashboard,
  Lock,
  Menu,
  Moon,
  Plus,
  Receipt,
  Search,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sun,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { Toaster } from 'sonner';
import { AccessDecisionScreen } from './components/AccessDecisionScreen';
import { CommandPalette } from './components/CommandPalette';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AdminGateCard, AdminLoginModal } from './components/PasscodeLock';
import { QuickAddModal, type QuickAddKind } from './components/QuickAddModal';
import { getThemeTokens, ThemeContext } from './components/ThemeContext';
import { DashboardSkeleton } from './components/ui/Skeleton';
import {
  DEFAULT_STUDIO_NAME,
  STUDIO_TAMIL_NAME,
} from './db/seedData';
import { studioDb } from './db/studioDb';
import {
  LEAN_DB,
  MAIN_DB,
  activeDbName,
  getWorkspaceProfileKey,
  isLeanWorkspace,
  listDrafts,
  registerWorkspaceSwitcher,
  switchTo,
} from './db/workspaces';
import {
  clearAdminSessionToken,
  parseAccessDecisionHash,
  setAdminSessionToken,
  type AccessDecisionParams,
} from './utils/accessGateway';
import {
  clearRuntimeVault,
  isVaultUnlocked,
  unlockStudioVaultFromUrl,
} from './vault/runtimeVault';
import { AllocationsScreen } from './screens/AllocationsScreen';
import { AnalyticsScreen } from './screens/AnalyticsScreen';
import { DefectsScreen } from './screens/DefectsScreen';
import { ExpensesScreen } from './screens/ExpensesScreen';
import { FundingPlanScreen } from './screens/FundingPlanScreen';
import { HardwareScreen } from './screens/HardwareScreen';
import { HomeScreen } from './screens/HomeScreen';
import { MoneyScreen } from './screens/MoneyScreen';
import { PayrollScreen } from './screens/PayrollScreen';
import { PeopleScreen } from './screens/PeopleScreen';
import { PublicAllocationsScreen } from './screens/PublicAllocationsScreen';
import { PublicScreen } from './screens/PublicScreen';
import { RaisesBonusScreen } from './screens/RaisesBonusScreen';
import { RunningCostsScreen } from './screens/RunningCostsScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { SimulatorScreen } from './screens/SimulatorScreen';
import { WorkspacesScreen } from './screens/WorkspacesScreen';
import type {
  Advance,
  Asset,
  Bonus,
  ChangeLog,
  Defect,
  Expense,
  HardwareCartItem,
  Incentive,
  Income,
  PayrollRun,
  Payslip,
  Person,
  PriceQuote,
  RunningCost,
  SalaryChange,
  Stage,
  StudioSettings,
} from './types/models';
import { daysBetweenIso } from './utils/dates';
import { notify } from './utils/feedback';
import { formatDateDDMMMYYYY } from './utils/format';
import {
  NAV_SECTIONS,
  type NavRoute,
  type SectionId,
  type TabId,
  getSection,
  loadSavedRoute,
  parseHashRoute,
  persistRoute,
  resolveTabRoute,
} from './utils/navigation';

const SECTION_SUBTITLES: Record<SectionId, string> = {
  public: 'High-level studio overview and development roadmap',
  home: 'Live cash runway, commitments, and studio pulse',
  money: 'Ledger, expenses, recurring ops, funding plan, and % allocations',
  team: 'Roster, 9-tag Art matrix, payroll, and merit pool',
  assets: 'Hardware procurement cart, studio rigs, and defect tracker',
  insights: '12-month forecast, cash charts, and what-if simulator',
  system: 'AI draft workspaces, encrypted vault, and studio rules',
};

function renderSectionIcon(id: SectionId) {
  switch (id) {
    case 'public':
      return <Shield className="w-4 h-4 shrink-0" />;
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
      return <Settings2 className="w-4 h-4 shrink-0" />;
  }
}

interface AppDataState {
  loading: boolean;
  error: string | null;
  settings: StudioSettings | null;
  people: Person[];
  salaryChanges: SalaryChange[];
  bonuses: Bonus[];
  incentives: Incentive[];
  payrollRuns: PayrollRun[];
  payslips: Payslip[];
  advances: Advance[];
  incomes: Income[];
  expenses: Expense[];
  runningCosts: RunningCost[];
  assets: Asset[];
  priceQuotes: PriceQuote[];
  hardwareCartItems: HardwareCartItem[];
  defects: Defect[];
  stages: Stage[];
  changeLogs: ChangeLog[];
}

const EMPTY_DATA_STATE: AppDataState = {
  loading: false,
  error: null,
  settings: null,
  people: [],
  salaryChanges: [],
  bonuses: [],
  incentives: [],
  payrollRuns: [],
  payslips: [],
  advances: [],
  incomes: [],
  expenses: [],
  runningCosts: [],
  assets: [],
  priceQuotes: [],
  hardwareCartItems: [],
  defects: [],
  stages: [],
  changeLogs: [],
};

export function App() {
  const [dark, setDark] = useState(true);
  const [accessDecision, setAccessDecision] = useState<AccessDecisionParams | null>(() =>
    typeof window !== 'undefined' ? parseAccessDecisionHash(window.location.hash) : null,
  );
  const [route, setRoute] = useState<NavRoute>(() => {
    if (isVaultUnlocked()) return loadSavedRoute();
    if (typeof window !== 'undefined') {
      const fromHash = parseHashRoute(window.location.hash);
      if (fromHash) return fromHash;
    }
    return { section: 'public', tab: 'public' };
  });
  const [selectedMonth, setSelectedMonth] = useState('2026-12');
  const [commandOpen, setCommandOpen] = useState(false);
  const [quickAdd, setQuickAdd] = useState<QuickAddKind>(null);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [splashDone, setSplashDone] = useState(false);
  const [isAdmin, setIsAdmin] = useState(() => isVaultUnlocked());
  const [activeWorkspace, setActiveWorkspace] = useState(() => activeDbName());
  const [showAdminLogin, setShowAdminLogin] = useState(false);
  const addMenuRef = useRef<HTMLDivElement | null>(null);

  const [data, setData] = useState<AppDataState>(EMPTY_DATA_STATE);

  const navigate = useCallback((next: NavRoute) => {
    setRoute(next);
    persistRoute(next);
    setMobileNavOpen(false);
  }, []);

  const navigateToTarget = useCallback(
    (target: string) => {
      navigate(resolveTabRoute(target));
    },
    [navigate],
  );

  const selectSection = useCallback(
    (sectionId: SectionId) => {
      const sec = getSection(sectionId);
      const keepCurrentTab = sec.tabs.some((t) => t.id === route.tab);
      navigate({
        section: sec.id,
        tab: keepCurrentTab ? route.tab : sec.tabs[0]!.id,
      });
    },
    [navigate, route.tab],
  );

  const selectTab = useCallback(
    (tabId: TabId) => {
      navigate({ section: route.section, tab: tabId });
    },
    [navigate, route.section],
  );

  // Persist initial route and respond to browser hash changes
  useEffect(() => {
    if (!accessDecision) persistRoute(route);
  }, [route, accessDecision]);

  useEffect(() => {
    function onHashChange() {
      const dec = parseAccessDecisionHash(window.location.hash);
      if (dec) {
        setAccessDecision(dec);
        return;
      }
      setAccessDecision(null);
      const parsed = parseHashRoute(window.location.hash);
      if (parsed) setRoute(parsed);
    }
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const refresh = useCallback(async () => {
    if (!isVaultUnlocked()) {
      setData(EMPTY_DATA_STATE);
      return;
    }
    try {
      await studioDb.ensureSeeded();
      const [
        settings,
        people,
        salaryChanges,
        bonuses,
        incentives,
        payrollRuns,
        payslips,
        advances,
        incomes,
        expenses,
        runningCosts,
        assets,
        priceQuotes,
        hardwareCartItems,
        defects,
        stages,
        changeLogs,
      ] = await Promise.all([
        studioDb.getSettings(),
        studioDb.listPeople(true),
        studioDb.listSalaryChanges(),
        studioDb.listBonuses(),
        studioDb.listIncentives(),
        studioDb.listPayrollRuns(),
        studioDb.listPayslips(),
        studioDb.listAdvances(),
        studioDb.listIncomes(true),
        studioDb.listExpenses(true),
        studioDb.listRunningCosts(true),
        studioDb.listAssets(true),
        studioDb.listPriceQuotes(),
        studioDb.listHardwareCartItems(),
        studioDb.listDefects(),
        studioDb.listStages(),
        studioDb.listChangeLogs(200),
      ]);

      setData({
        loading: false,
        error: null,
        settings,
        people,
        salaryChanges,
        bonuses,
        incentives,
        payrollRuns,
        payslips,
        advances,
        incomes,
        expenses,
        runningCosts,
        assets,
        priceQuotes,
        hardwareCartItems,
        defects,
        stages,
        changeLogs,
      });
    } catch (err) {
      setData((prev) => ({
        ...prev,
        loading: false,
        error: err instanceof Error ? err.message : 'Unable to load studio database.',
      }));
    }
  }, []);

  useEffect(() => {
    if (isAdmin && isVaultUnlocked()) {
      void refresh();
    }
  }, [isAdmin, refresh]);

  const tokens = useMemo(() => getThemeTokens(dark), [dark]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', dark ? '#09090b' : '#fafafa');
    }
  }, [dark]);

  useEffect(() => {
    registerWorkspaceSwitcher(async (nextDb: string) => {
      studioDb.switchDatabase(nextDb);
      setActiveWorkspace(nextDb);
      setCommandOpen(false);
      setQuickAdd(null);
      setShowAddMenu(false);
      setData((prev) => ({ ...prev, loading: true, error: null }));
      await refresh();
      notify.info(
        isLeanWorkspace(nextDb) ? 'Switched to Lean Plan' : nextDb === MAIN_DB ? 'Switched to Main Plan' : 'Switched workspace',
        isLeanWorkspace(nextDb) ? 'Isolated 2nd workspace · Main is untouched' : undefined,
      );
    });
    return () => registerWorkspaceSwitcher(null);
  }, [refresh]);

  const handleApproveVaultKey = useCallback(
    async (vaultKey: string, adminSessionToken: string | null) => {
      await unlockStudioVaultFromUrl(
        vaultKey,
        './studio-vault.enc.json',
        getWorkspaceProfileKey(activeWorkspace),
      );
      setAdminSessionToken(adminSessionToken);
    },
    [activeWorkspace],
  );

  const unlockAdmin = useCallback(() => {
    setData((prev) => ({ ...prev, loading: true, error: null }));
    setIsAdmin(true);
    setShowAdminLogin(false);
    if (route.section === 'public') {
      navigate({ section: 'home', tab: 'overview' });
    }
  }, [navigate, route.section]);

  const lockAdmin = useCallback(() => {
    clearAdminSessionToken();
    clearRuntimeVault();
    setIsAdmin(false);
    setData(EMPTY_DATA_STATE);
    setCommandOpen(false);
    setQuickAdd(null);
    setShowAddMenu(false);
    navigate({ section: 'public', tab: 'public' });
    notify.info('Vault locked & cleared from memory', 'Returned to Public Overview');
  }, [navigate]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (isAdmin && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((open) => !open);
      } else if (e.key === 'Escape' && showAddMenu) {
        setShowAddMenu(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAdmin, showAddMenu]);

  useEffect(() => {
    if (!showAddMenu) return;
    function onPointerDown(e: MouseEvent) {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target as Node)) {
        setShowAddMenu(false);
      }
    }
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [showAddMenu]);

  const toggleTheme = useCallback(() => {
    setDark((prev) => {
      const next = !prev;
      notify.info(next ? 'Dark monochrome enabled' : 'Light monochrome enabled');
      return next;
    });
  }, []);

  const backupState = useMemo(() => {
    if (!data.settings?.lastBackupAt) {
      return { text: 'Backup: Never', overdue: true };
    }
    const today = new Date().toISOString().slice(0, 10);
    const days = daysBetweenIso(data.settings.lastBackupAt.slice(0, 10), today);
    if (days >= 7) {
      return { text: `Backup: ${days}d ago`, overdue: true };
    }
    return {
      text: `Backup: ${formatDateDDMMMYYYY(data.settings.lastBackupAt)}`,
      overdue: false,
    };
  }, [data.settings?.lastBackupAt]);

  const currentSection = useMemo(() => getSection(route.section), [route.section]);
  const isLeanActive = isLeanWorkspace(activeWorkspace);
  const activeDraft =
    activeWorkspace !== MAIN_DB && !isLeanActive
      ? listDrafts().find((d) => d.id === activeWorkspace)
      : null;

  useEffect(() => {
    if (splashDone) return;
    const timer = window.setTimeout(() => setSplashDone(true), 1200);
    function skipSplash() {
      window.clearTimeout(timer);
      setSplashDone(true);
    }
    window.addEventListener('keydown', skipSplash, { once: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', skipSplash);
    };
  }, [splashDone]);

  const toaster = (
    <Toaster
      position="bottom-right"
      theme={dark ? 'dark' : 'light'}
      closeButton
      toastOptions={{
        style: {
          background: dark ? '#18181b' : '#ffffff',
          color: dark ? '#f4f4f5' : '#09090b',
          border: `1px solid ${dark ? '#3f3f46' : '#e4e4e7'}`,
          borderRadius: '10px',
          fontSize: '12px',
        },
      }}
    />
  );

  if (accessDecision) {
    return (
      <ThemeContext.Provider value={tokens}>
        {toaster}
        <AccessDecisionScreen
          decision={accessDecision}
          onDone={() => {
            setAccessDecision(null);
            setSplashDone(true);
            navigate({ section: 'public', tab: 'public' });
          }}
        />
      </ThemeContext.Provider>
    );
  }

  if (!splashDone) {
    return (
      <ThemeContext.Provider value={tokens}>
        {toaster}
        <div
          role="button"
          tabIndex={0}
          aria-label="Skip intro splash screen"
          onClick={() => setSplashDone(true)}
          onKeyDown={() => setSplashDone(true)}
          className="min-h-screen bg-black text-zinc-100 flex flex-col items-center justify-center p-6 cursor-pointer select-none animate-fade-in"
        >
          <div className="flex flex-col items-center text-center space-y-5 max-w-lg animate-modal-in">
            <img
              src="./splash-black-tigers.png"
              alt={STUDIO_TAMIL_NAME ? `${DEFAULT_STUDIO_NAME} (${STUDIO_TAMIL_NAME})` : DEFAULT_STUDIO_NAME}
              className="w-[78vw] max-w-md max-h-[52vh] object-contain mx-auto"
            />
            <div className="space-y-1.5">
              <h1 className="text-xl sm:text-2xl font-semibold tracking-[0.18em] uppercase text-zinc-100">
                {DEFAULT_STUDIO_NAME}
              </h1>
              {STUDIO_TAMIL_NAME && (
                <p className="text-sm sm:text-base font-medium text-zinc-400 tracking-wide">
                  {STUDIO_TAMIL_NAME}
                </p>
              )}
            </div>
            <div className="w-44 h-1 rounded-full bg-zinc-900 overflow-hidden border border-zinc-800">
              <div className="h-full w-full bg-zinc-200 animate-pulse" />
            </div>
            <p className="text-[11px] uppercase tracking-widest text-zinc-600">
              Loading studio portal · Click anywhere to continue
            </p>
          </div>
        </div>
      </ThemeContext.Provider>
    );
  }

  return (
    <ThemeContext.Provider value={tokens}>
      {toaster}
      <div className={`min-h-screen flex overflow-x-hidden ${tokens.page} transition-colors`}>
        {/* Mobile drawer backdrop */}
        {mobileNavOpen && (
          <div
            className="fixed inset-0 z-30 bg-black/60 backdrop-blur-xs md:hidden no-print animate-fade-in"
            onClick={() => setMobileNavOpen(false)}
          />
        )}

        {/* Left Sidebar: 6 Sections */}
        <aside
          className={`no-print fixed inset-y-0 left-0 z-40 w-60 shrink-0 border-r ${tokens.surface} flex flex-col transition-transform md:static md:translate-x-0 ${
            mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className={`px-4 py-4 border-b ${tokens.border} flex items-center justify-between gap-2`}>
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="./splash-black-tigers.png"
                alt={data.settings?.studioName ?? DEFAULT_STUDIO_NAME}
                className="h-9 w-9 rounded-lg object-cover bg-black border border-zinc-800 shrink-0"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold tracking-tight truncate">
                  {data.settings?.studioName ?? DEFAULT_STUDIO_NAME}
                </p>
                <p className={`text-[11px] truncate ${tokens.muted}`}>
                  {STUDIO_TAMIL_NAME || 'Studio Operations Portal'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close menu"
              className={`md:hidden p-1.5 rounded-lg ${tokens.btnSecondary} cursor-pointer`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {isAdmin && (
            <div className={`px-3 py-2.5 border-b ${tokens.border} space-y-1.5`}>
              <p className={`text-[10px] uppercase tracking-wider font-medium ${tokens.muted}`}>
                Workspace
              </p>
              <div className={`grid grid-cols-2 gap-1 p-0.5 rounded-lg border ${tokens.border}`}>
                <button
                  type="button"
                  onClick={() => switchTo(MAIN_DB)}
                  className={`px-2 py-1.5 text-[11px] rounded-md cursor-pointer transition-colors ${
                    activeWorkspace === MAIN_DB
                      ? dark
                        ? 'bg-zinc-100 text-zinc-950 font-semibold'
                        : 'bg-zinc-950 text-white font-semibold'
                      : `${tokens.muted} hover:opacity-85`
                  }`}
                >
                  Main
                </button>
                <button
                  type="button"
                  onClick={() => switchTo(LEAN_DB)}
                  className={`px-2 py-1.5 text-[11px] rounded-md cursor-pointer transition-colors ${
                    isLeanActive
                      ? dark
                        ? 'bg-zinc-100 text-zinc-950 font-semibold'
                        : 'bg-zinc-950 text-white font-semibold'
                      : `${tokens.muted} hover:opacity-85`
                  }`}
                >
                  Lean Plan
                </button>
              </div>
            </div>
          )}

          <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto" aria-label="Primary sections">
            {isAdmin ? (
              NAV_SECTIONS.map((sec) => {
                const active = route.section === sec.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => selectSection(sec.id)}
                    className={`w-full text-left px-3 py-2.5 rounded-lg cursor-pointer transition-all flex items-center justify-between border ${
                      active
                        ? dark
                          ? 'bg-zinc-100 text-zinc-950 border-zinc-100 font-semibold shadow-xs'
                          : 'bg-zinc-950 text-white border-zinc-950 font-semibold shadow-xs'
                        : `border-transparent ${tokens.text} ${tokens.hoverRow}`
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className={active ? '' : tokens.muted}>
                        {renderSectionIcon(sec.id)}
                      </span>
                      <span className="text-xs font-medium truncate">{sec.label}</span>
                    </span>
                    {sec.tabs.length > 1 && (
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-mono rounded ${
                          active
                            ? dark
                              ? 'bg-zinc-900/15 text-zinc-900'
                              : 'bg-white/20 text-white'
                            : tokens.muted
                        }`}
                      >
                        {sec.tabs.length}
                      </span>
                    )}
                  </button>
                );
              })
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => navigate({ section: 'public', tab: 'public' })}
                  className={`w-full text-left px-3 py-2.5 rounded-lg cursor-pointer transition-all flex items-center justify-between border ${
                    route.section === 'public' && route.tab === 'public'
                      ? dark
                        ? 'bg-zinc-100 text-zinc-950 border-zinc-100 font-semibold shadow-xs'
                        : 'bg-zinc-950 text-white border-zinc-950 font-semibold shadow-xs'
                      : `border-transparent ${tokens.text} ${tokens.hoverRow}`
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className={route.section === 'public' && route.tab === 'public' ? '' : tokens.muted}>
                      {renderSectionIcon('public')}
                    </span>
                    <span className="text-xs font-medium truncate">Public</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate({ section: 'public', tab: 'public-allocations' })}
                  className={`w-full text-left px-3 py-2.5 rounded-lg cursor-pointer transition-all flex items-center justify-between border ${
                    route.section === 'public' && route.tab === 'public-allocations'
                      ? dark
                        ? 'bg-zinc-100 text-zinc-950 border-zinc-100 font-semibold shadow-xs'
                        : 'bg-zinc-950 text-white border-zinc-950 font-semibold shadow-xs'
                      : `border-transparent ${tokens.text} ${tokens.hoverRow}`
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className={route.section === 'public' && route.tab === 'public-allocations' ? '' : tokens.muted}>
                      <TrendingUp className="w-4 h-4 shrink-0" />
                    </span>
                    <span className="text-xs font-medium truncate">Allocations (%)</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAdminLogin(true)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg cursor-pointer transition-all flex items-center justify-between border border-transparent ${tokens.text} ${tokens.hoverRow}`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className={tokens.muted}>
                      <Lock className="w-4 h-4 shrink-0" />
                    </span>
                    <span className="text-xs font-medium truncate">Admin Workspace</span>
                  </span>
                  <Lock className={`w-3 h-3 shrink-0 ${tokens.muted}`} />
                </button>
              </>
            )}
          </nav>

          <div className={`p-3 border-t ${tokens.border} space-y-1`}>
            <div className="flex items-center justify-between text-[11px]">
              <span className={tokens.muted}>Access</span>
              <span className={`px-1.5 py-0.5 text-[10px] ${isAdmin ? tokens.badgeSuccess : tokens.badge}`}>
                {isAdmin
                  ? activeDraft
                    ? `Admin · ${activeDraft.name}`
                    : 'Admin · Vault Open'
                  : 'Public · Encrypted'}
              </span>
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Sticky Glass Top Bar */}
          <header
            className={`no-print sticky top-0 z-20 border-b ${tokens.border} ${
              dark ? 'bg-zinc-950/85' : 'bg-white/85'
            } backdrop-blur-md px-3 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2`}
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open navigation menu"
                className={`md:hidden shrink-0 px-2.5 py-1.5 text-xs ${tokens.btnSecondary} cursor-pointer`}
              >
                <Menu className="w-4 h-4" />
                <span>Menu</span>
              </button>

              {isAdmin ? (
                <button
                  type="button"
                  onClick={() => setCommandOpen(true)}
                  className={`flex-1 min-w-0 sm:max-w-xs px-3 py-1.5 text-xs ${tokens.input} flex items-center justify-between gap-2 cursor-pointer text-left`}
                >
                  <span className={`flex items-center gap-2 min-w-0 truncate ${tokens.muted}`}>
                    <Search className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Search studio, people, hardware...</span>
                  </span>
                  <kbd
                    className={`hidden sm:inline-flex px-1.5 py-0.5 text-[10px] font-mono rounded border shrink-0 ${
                      dark
                        ? 'border-zinc-700 bg-zinc-900 text-zinc-400'
                        : 'border-zinc-300 bg-zinc-100 text-zinc-600'
                    }`}
                  >
                    Ctrl K
                  </kbd>
                </button>
              ) : (
                <span className={`px-2.5 py-1 text-[11px] ${tokens.badge}`}>
                  Public Overview
                </span>
              )}

              {/* Mobile quick + Add button stays visible on row 1 (Admin only) */}
              {isAdmin && (
                <div className="relative sm:hidden shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowAddMenu((s) => !s)}
                    className={`px-2.5 py-1.5 text-xs ${tokens.btnPrimary} cursor-pointer`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2" ref={addMenuRef}>
              {isAdmin && (
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  aria-label="Active Month"
                  className={`px-2.5 py-1.5 text-xs ${tokens.input}`}
                />
              )}

              {isAdmin && (
                <div className="relative hidden sm:block">
                  <button
                    type="button"
                    onClick={() => setShowAddMenu((s) => !s)}
                    className={`px-3 py-1.5 text-xs ${tokens.btnPrimary} cursor-pointer`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>
              )}

              {isAdmin && showAddMenu && (
                <div
                  className={`fixed sm:absolute right-3 sm:right-32 top-24 sm:top-12 z-50 w-44 border rounded-xl shadow-xl overflow-hidden animate-modal-in ${tokens.surface}`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setQuickAdd('expense');
                      setShowAddMenu(false);
                    }}
                    className={`w-full text-left px-3 py-2.5 text-xs border-b ${tokens.border} ${tokens.hoverRow} cursor-pointer flex items-center gap-2`}
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    <span>Log Expense</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickAdd('income');
                      setShowAddMenu(false);
                    }}
                    className={`w-full text-left px-3 py-2.5 text-xs border-b ${tokens.border} ${tokens.hoverRow} cursor-pointer flex items-center gap-2`}
                  >
                    <ArrowDownLeft className="w-3.5 h-3.5" />
                    <span>Log Income</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickAdd('defect');
                      setShowAddMenu(false);
                    }}
                    className={`w-full text-left px-3 py-2.5 text-xs ${tokens.hoverRow} cursor-pointer flex items-center gap-2`}
                  >
                    <Bug className="w-3.5 h-3.5" />
                    <span>Report Defect</span>
                  </button>
                </div>
              )}

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => navigate({ section: 'system', tab: 'settings' })}
                  className={`px-2.5 py-1.5 text-xs gap-1.5 ${
                    backupState.overdue ? tokens.badgeStrong : tokens.badgeSuccess
                  } cursor-pointer`}
                >
                  {backupState.overdue ? (
                    <ShieldAlert className="w-3.5 h-3.5" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5" />
                  )}
                  <span>{backupState.text}</span>
                </button>
              )}

              {isAdmin ? (
                <>
                  <span className={`hidden md:inline-flex px-2 py-1 text-[11px] gap-1 ${tokens.badgeSuccess}`}>
                    <Shield className="w-3 h-3" />
                    <span>Admin</span>
                  </span>
                  <button
                    type="button"
                    onClick={lockAdmin}
                    className={`px-2.5 py-1.5 text-xs ${tokens.btnSecondary} cursor-pointer`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Lock</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowAdminLogin(true)}
                  className={`px-3 py-1.5 text-xs ${tokens.btnPrimary} cursor-pointer`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Admin Login</span>
                </button>
              )}

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
                className={`px-2.5 py-1.5 text-xs ${tokens.btnSecondary} cursor-pointer`}
              >
                {dark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                <span>{dark ? 'Light' : 'Dark'}</span>
              </button>
            </div>
          </header>

          {isLeanActive && (
            <div
              className={`px-4 py-2 text-xs font-semibold no-print border-b ${tokens.border} ${
                dark ? 'bg-zinc-200 text-zinc-950' : 'bg-zinc-900 text-zinc-100'
              }`}
            >
              LEAN PLAN (2nd Workspace · {data.people.length} seats) · Isolated DB · Main is untouched · Cannot push to Main ·{' '}
              <button
                type="button"
                className="underline cursor-pointer"
                onClick={() => switchTo(MAIN_DB)}
              >
                Back to Main
              </button>
            </div>
          )}

          {activeDraft && (
            <div
              className={`px-4 py-2 text-xs font-semibold no-print border-b ${tokens.border} ${
                dark ? 'bg-zinc-200 text-zinc-950' : 'bg-zinc-900 text-zinc-100'
              }`}
            >
              DRAFT: {activeDraft.name} · Main is not affected ·{' '}
              <button
                type="button"
                className="underline cursor-pointer"
                onClick={() => switchTo(MAIN_DB)}
              >
                Back to Main
              </button>
            </div>
          )}

          {/* Section Header + Tabs */}
          {(() => {
            const isPublicRoute = route.section === 'public';
            return (
              <>
                <div className={`no-print border-b ${tokens.border} px-4 sm:px-6 pt-4`}>
                  <div className="max-w-7xl mx-auto">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5">
                      <div>
                        <h1 className="text-lg font-semibold tracking-tight flex items-center gap-2">
                          <span>{currentSection.label}</span>
                          {!isAdmin && !isPublicRoute && (
                            <span className={`px-2 py-0.5 text-[10px] ${tokens.badge}`}>
                              <Lock className="w-3 h-3 mr-1" />
                              Encrypted Vault
                            </span>
                          )}
                        </h1>
                        <p className={`text-xs ${tokens.muted}`}>{SECTION_SUBTITLES[route.section]}</p>
                      </div>
                    </div>

                    {(isAdmin || isPublicRoute) && (
                      <div
                        className="flex items-center gap-1 overflow-x-auto"
                        role="tablist"
                        aria-label={`${currentSection.label} tabs`}
                      >
                        {currentSection.tabs.map((tab) => {
                          const active = route.tab === tab.id;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              role="tab"
                              aria-selected={active}
                              onClick={() => selectTab(tab.id)}
                              className={`px-3 py-2 text-xs font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                                active
                                  ? tokens.dark
                                    ? 'border-zinc-100 text-zinc-100'
                                    : 'border-zinc-950 text-zinc-950'
                                  : `border-transparent ${tokens.muted} hover:opacity-85`
                              }`}
                            >
                              {tab.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Screen Body */}
                <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto min-w-0">
                  {isPublicRoute && route.tab === 'public' && (
                    <PublicScreen
                      isAdmin={isAdmin}
                      onOpenAdminLogin={() => setShowAdminLogin(true)}
                      onOpenAdminWorkspace={() => navigate({ section: 'home', tab: 'overview' })}
                      onOpenPublicAllocations={() =>
                        navigate({ section: 'public', tab: 'public-allocations' })
                      }
                    />
                  )}

                  {isPublicRoute && route.tab === 'public-allocations' && (
                    <PublicAllocationsScreen
                      isAdmin={isAdmin}
                      onOpenAdminLogin={() => setShowAdminLogin(true)}
                      onOpenFullAllocations={() =>
                        navigate({ section: 'money', tab: 'allocations' })
                      }
                      adminData={
                        isAdmin
                          ? {
                              stages: data.stages,
                              incomes: data.incomes,
                              people: data.people,
                              runningCosts: data.runningCosts,
                              bonuses: data.bonuses,
                              payslips: data.payslips,
                              payrollRuns: data.payrollRuns,
                              expenses: data.expenses,
                              hardwareCartItems: data.hardwareCartItems,
                              settings: data.settings,
                              selectedMonth,
                            }
                          : undefined
                      }
                    />
                  )}

                  {!isPublicRoute && !isAdmin && (
                    <AdminGateCard
                      studioName={DEFAULT_STUDIO_NAME}
                      tamilName={STUDIO_TAMIL_NAME}
                      sectionLabel={`${currentSection.label} · ${
                        currentSection.tabs.find((t) => t.id === route.tab)?.label ?? route.tab
                      }`}
                      onApproveVaultKey={handleApproveVaultKey}
                      onUnlock={unlockAdmin}
                      onBackToOverview={() => navigate({ section: 'public', tab: 'public' })}
                    />
                  )}

                  {!isPublicRoute && isAdmin && data.loading && <DashboardSkeleton />}
                  {!isPublicRoute && isAdmin && data.error && (
                    <div className={`p-4 border rounded-xl ${tokens.surface} text-xs`}>
                      {data.error}
                    </div>
                  )}

                  {!isPublicRoute && isAdmin && !data.loading && !data.error && data.settings && (
                    <ErrorBoundary
                      resetKey={`${route.section}/${route.tab}`}
                      onGoHome={() => navigate({ section: 'home', tab: 'overview' })}
                    >
                      {route.tab === 'overview' && (
                        <HomeScreen
                          selectedMonth={selectedMonth}
                          settings={data.settings}
                          people={data.people}
                          salaryChanges={data.salaryChanges}
                          payrollRuns={data.payrollRuns}
                          payslips={data.payslips}
                          advances={data.advances}
                          incomes={data.incomes}
                          expenses={data.expenses}
                          runningCosts={data.runningCosts}
                          assets={data.assets}
                          defects={data.defects}
                          stages={data.stages}
                          onNavigate={navigateToTarget}
                          isAdmin={isAdmin}
                          onOpenAdminLogin={() => setShowAdminLogin(true)}
                        />
                      )}

                      {route.tab === 'ledger' && (
                  <MoneyScreen
                    incomes={data.incomes}
                    expenses={data.expenses}
                    payslips={data.payslips}
                    people={data.people}
                    stages={data.stages}
                    onQuickAdd={(k) => setQuickAdd(k)}
                    onRefresh={refresh}
                  />
                )}

                {route.tab === 'expenses' && (
                  <ExpensesScreen
                    expenses={data.expenses}
                    settings={data.settings}
                    selectedMonth={selectedMonth}
                    onQuickAddExpense={() => setQuickAdd('expense')}
                    onRefresh={refresh}
                  />
                )}

                {route.tab === 'running-costs' && (
                  <RunningCostsScreen
                    runningCosts={data.runningCosts}
                    expenses={data.expenses}
                    selectedMonth={selectedMonth}
                    categories={data.settings.categories}
                    onRefresh={refresh}
                  />
                )}

                {route.tab === 'funding' && (
                  <FundingPlanScreen
                    stages={data.stages}
                    incomes={data.incomes}
                    expenses={data.expenses}
                    people={data.people}
                    bonuses={data.bonuses}
                    payslips={data.payslips}
                    payrollRuns={data.payrollRuns}
                    runningCosts={data.runningCosts}
                    hardwareCartItems={data.hardwareCartItems}
                    settings={data.settings}
                    onRefresh={refresh}
                  />
                )}

                {route.tab === 'allocations' && (
                  <AllocationsScreen
                    stages={data.stages}
                    incomes={data.incomes}
                    people={data.people}
                    runningCosts={data.runningCosts}
                    bonuses={data.bonuses}
                    payslips={data.payslips}
                    payrollRuns={data.payrollRuns}
                    expenses={data.expenses}
                    hardwareCartItems={data.hardwareCartItems}
                    settings={data.settings}
                    selectedMonth={selectedMonth}
                  />
                )}

                {route.tab === 'people' && (
                  <PeopleScreen
                    people={data.people}
                    salaryChanges={data.salaryChanges}
                    payslips={data.payslips}
                    assets={data.assets}
                    advances={data.advances}
                    directory={data.settings.employeeDirectory}
                    onRefresh={refresh}
                  />
                )}

                {route.tab === 'payroll' && (
                  <PayrollScreen
                    selectedMonth={selectedMonth}
                    onMonthChange={setSelectedMonth}
                    people={data.people}
                    payrollRuns={data.payrollRuns}
                    payslips={data.payslips}
                    salaryChanges={data.salaryChanges}
                    bonuses={data.bonuses}
                    advances={data.advances}
                    settings={data.settings}
                    onRefresh={refresh}
                  />
                )}

                {route.tab === 'raises' && (
                  <RaisesBonusScreen
                    people={data.people}
                    salaryChanges={data.salaryChanges}
                    bonuses={data.bonuses}
                    incentives={data.incentives}
                    payrollRuns={data.payrollRuns}
                    payslips={data.payslips}
                    stages={data.stages}
                    settings={data.settings}
                    selectedMonth={selectedMonth}
                    onRefresh={refresh}
                  />
                )}

                {route.tab === 'hardware' && (
                  <HardwareScreen
                    assets={data.assets}
                    priceQuotes={data.priceQuotes}
                    hardwareCartItems={data.hardwareCartItems}
                    expenses={data.expenses}
                    people={data.people}
                    settings={data.settings}
                    onRefresh={refresh}
                  />
                )}

                {route.tab === 'defects' && (
                  <DefectsScreen
                    defects={data.defects}
                    assets={data.assets}
                    onQuickAddDefect={() => setQuickAdd('defect')}
                    onRefresh={refresh}
                  />
                )}

                {route.tab === 'analytics' && (
                  <AnalyticsScreen
                    selectedMonth={selectedMonth}
                    settings={data.settings}
                    people={data.people}
                    advances={data.advances}
                    incomes={data.incomes}
                    expenses={data.expenses}
                    payslips={data.payslips}
                    runningCosts={data.runningCosts}
                    stages={data.stages}
                  />
                )}

                {route.tab === 'simulator' && (
                  <SimulatorScreen
                    key={activeWorkspace}
                    selectedMonth={selectedMonth}
                    stages={data.stages}
                    section5Allowances={data.settings.planExtras.section5Allowances}
                  />
                )}

                {route.tab === 'workspaces' && <WorkspacesScreen onRefresh={refresh} />}

                {isAdmin && route.tab === 'settings' && (
                  <SettingsScreen
                    settings={data.settings}
                    changeLogs={data.changeLogs}
                    onRefresh={refresh}
                    onLockNow={lockAdmin}
                  />
                )}
              </ErrorBoundary>
            )}
          </main>
              </>
            );
          })()}
        </div>

        {isAdmin && (
          <>
            <QuickAddModal
              kind={quickAdd}
              onClose={() => setQuickAdd(null)}
              onSaved={refresh}
              categories={data.settings?.categories ?? []}
              stages={data.stages}
              assets={data.assets}
              people={data.people}
            />

            <CommandPalette
              open={commandOpen}
              onClose={() => setCommandOpen(false)}
              people={data.people}
              assets={data.assets}
              hardwareCartItems={data.hardwareCartItems}
              expenses={data.expenses}
              defects={data.defects}
              runningCosts={data.runningCosts}
              onNavigate={navigateToTarget}
              onQuickAdd={(kind) => setQuickAdd(kind)}
              onToggleTheme={toggleTheme}
              dark={dark}
            />
          </>
        )}

        <AdminLoginModal
          open={showAdminLogin}
          studioName={data.settings?.studioName ?? DEFAULT_STUDIO_NAME}
          tamilName={STUDIO_TAMIL_NAME}
          onApproveVaultKey={handleApproveVaultKey}
          onClose={() => setShowAdminLogin(false)}
          onUnlock={unlockAdmin}
        />
      </div>
    </ThemeContext.Provider>
  );
}

export default App;
