import { useCallback, useEffect, useMemo, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PasscodeLock } from './components/PasscodeLock';
import { QuickAddModal, type QuickAddKind } from './components/QuickAddModal';
import { getThemeTokens, ThemeContext } from './components/ThemeContext';
import { studioDb } from './db/studioDb';
import { MAIN_DB, activeDbName, listDrafts, switchTo } from './db/workspaces';
import { AnalyticsScreen } from './screens/AnalyticsScreen';
import { DefectsScreen } from './screens/DefectsScreen';
import { ExpensesScreen } from './screens/ExpensesScreen';
import { FundingPlanScreen } from './screens/FundingPlanScreen';
import { HardwareScreen } from './screens/HardwareScreen';
import { HomeScreen } from './screens/HomeScreen';
import { MoneyScreen } from './screens/MoneyScreen';
import { PayrollScreen } from './screens/PayrollScreen';
import { PeopleScreen } from './screens/PeopleScreen';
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

export function App() {
  const [dark, setDark] = useState(true);
  const [route, setRoute] = useState<NavRoute>(() => loadSavedRoute());
  const [selectedMonth, setSelectedMonth] = useState('2026-12');
  const [globalSearch, setGlobalSearch] = useState('');
  const [quickAdd, setQuickAdd] = useState<QuickAddKind>(null);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [unlocked, setUnlocked] = useState(false);

  const [data, setData] = useState<AppDataState>({
    loading: true,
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
  });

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
    persistRoute(route);
  }, [route]);

  useEffect(() => {
    function onHashChange() {
      const parsed = parseHashRoute(window.location.hash);
      if (parsed) setRoute(parsed);
    }
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const refresh = useCallback(async () => {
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
    void refresh();
  }, [refresh]);

  const tokens = useMemo(() => getThemeTokens(dark), [dark]);

  const searchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{ label: string; sub: string; target: TabId }> = [];

    for (const p of data.people) {
      if (`${p.name} ${p.role} ${p.employeeCode}`.toLowerCase().includes(q)) {
        results.push({ label: p.name, sub: `Person · ${p.role}`, target: 'people' });
      }
    }
    for (const a of data.assets) {
      if (`${a.tag} ${a.model} ${a.specs.cpu} ${a.specs.gpu}`.toLowerCase().includes(q)) {
        results.push({
          label: `${a.tag} (${a.model})`,
          sub: `Hardware · ${a.status}`,
          target: 'hardware',
        });
      }
    }
    for (const d of data.defects) {
      if (`${d.title} ${d.reportedBy}`.toLowerCase().includes(q)) {
        results.push({ label: d.title, sub: `Defect · ${d.status}`, target: 'defects' });
      }
    }
    for (const e of data.expenses) {
      if (`${e.vendor} ${e.invoiceNo} ${e.category}`.toLowerCase().includes(q)) {
        results.push({ label: e.vendor, sub: `Expense · ${e.category}`, target: 'expenses' });
      }
    }
    for (const rc of data.runningCosts) {
      if (`${rc.name} ${rc.vendor}`.toLowerCase().includes(q)) {
        results.push({
          label: rc.name,
          sub: `Running Cost · ${rc.vendor}`,
          target: 'running-costs',
        });
      }
    }
    return results.slice(0, 10);
  }, [globalSearch, data]);

  const backupBadgeText = useMemo(() => {
    if (!data.settings?.lastBackupAt) return 'Backup: Never';
    const today = new Date().toISOString().slice(0, 10);
    const days = daysBetweenIso(data.settings.lastBackupAt.slice(0, 10), today);
    if (days >= 7) return `Backup: ${days}d ago`;
    return `Backup: ${formatDateDDMMMYYYY(data.settings.lastBackupAt)}`;
  }, [data.settings?.lastBackupAt]);

  const currentSection = useMemo(() => getSection(route.section), [route.section]);

  if (data.settings?.passcodeHash && !unlocked) {
    return (
      <ThemeContext.Provider value={tokens}>
        <PasscodeLock
          studioName={data.settings.studioName}
          passcodeHash={data.settings.passcodeHash}
          onUnlock={() => setUnlocked(true)}
        />
      </ThemeContext.Provider>
    );
  }

  return (
    <ThemeContext.Provider value={tokens}>
      <div className={`min-h-screen flex overflow-x-hidden ${tokens.page} transition-colors`}>
        {/* Mobile drawer backdrop */}
        {mobileNavOpen && (
          <div
            className="fixed inset-0 z-30 bg-black/60 md:hidden no-print"
            onClick={() => setMobileNavOpen(false)}
          />
        )}

        {/* Left Sidebar: 6 Sections */}
        <aside
          className={`no-print fixed inset-y-0 left-0 z-40 w-56 shrink-0 border-r ${tokens.surface} flex flex-col transition-transform md:static md:translate-x-0 ${
            mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className={`px-4 py-4 border-b ${tokens.border} flex items-center justify-between`}>
            <div className="min-w-0">
              <p className={`text-[10px] uppercase tracking-widest truncate ${tokens.muted}`}>
                {data.settings?.studioName ?? 'Dread Comrade Studios'}
              </p>
              <p className="text-sm font-semibold tracking-tight">Studio Control</p>
            </div>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close menu"
              className={`md:hidden text-xs px-2 py-1 rounded ${tokens.btnSecondary}`}
            >
              ✕
            </button>
          </div>

          <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto" aria-label="Primary sections">
            {NAV_SECTIONS.map((sec) => {
              const active = route.section === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => selectSection(sec.id)}
                  className={`w-full text-left px-3 py-2.5 rounded cursor-pointer transition-colors flex items-center justify-between ${
                    active ? tokens.btnPrimary : `hover:opacity-85 ${tokens.text}`
                  }`}
                >
                  <span className="text-xs font-medium">{sec.label}</span>
                  <span
                    className={`text-[10px] ${
                      active ? 'opacity-75' : tokens.muted
                    }`}
                  >
                    {sec.tabs.length > 1 ? sec.tabs.length : ''}
                  </span>
                </button>
              );
            })}
          </nav>

          <div className={`p-3 border-t ${tokens.border} text-[11px] ${tokens.muted}`}>
            Local studio ledger (₹ INR)
          </div>
        </aside>

        {/* Main Content */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Top Bar */}
          <header
            className={`no-print border-b ${tokens.border} ${tokens.surface} px-3 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2`}
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className={`md:hidden shrink-0 px-2.5 py-1.5 text-xs rounded ${tokens.btnSecondary}`}
              >
                Menu
              </button>

              <div className="relative flex-1 min-w-0 sm:max-w-xs">
                <input
                  type="search"
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  placeholder="Search people, assets, vendors..."
                  className={`w-full px-3 py-1.5 text-xs rounded ${tokens.input}`}
                />
                {searchResults.length > 0 && (
                  <div
                    className={`absolute left-0 right-0 sm:w-80 top-9 z-50 border rounded shadow-xl ${tokens.surface} max-h-64 overflow-y-auto`}
                  >
                    {searchResults.map((res, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          navigateToTarget(res.target);
                          setGlobalSearch('');
                        }}
                        className={`w-full text-left px-3 py-2 text-xs border-b ${tokens.border} last:border-b-0 hover:opacity-80 cursor-pointer`}
                      >
                        <p className="font-medium">{res.label}</p>
                        <p className={`text-[11px] ${tokens.muted}`}>{res.sub}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Mobile quick + Add button stays visible on row 1 */}
              <div className="relative sm:hidden shrink-0">
                <button
                  type="button"
                  onClick={() => setShowAddMenu((s) => !s)}
                  className={`px-2.5 py-1.5 text-xs rounded ${tokens.btnPrimary} cursor-pointer`}
                >
                  + Add
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                aria-label="Active Month"
                className={`px-2 py-1.5 text-xs rounded ${tokens.input}`}
              />

              <div className="relative hidden sm:block">
                <button
                  type="button"
                  onClick={() => setShowAddMenu((s) => !s)}
                  className={`px-3 py-1.5 text-xs rounded ${tokens.btnPrimary} cursor-pointer`}
                >
                  + Add
                </button>
              </div>

              {showAddMenu && (
                <div
                  className={`fixed sm:absolute right-3 sm:right-28 top-24 sm:top-12 z-50 w-40 border rounded shadow-xl ${tokens.surface}`}
                >
                  {(
                    [
                      ['expense', '+ Expense'],
                      ['income', '+ Income'],
                      ['defect', '+ Defect'],
                    ] as const
                  ).map(([kind, label]) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => {
                        setQuickAdd(kind);
                        setShowAddMenu(false);
                      }}
                      className={`w-full text-left px-3 py-2 text-xs border-b ${tokens.border} last:border-b-0 hover:opacity-80 cursor-pointer`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => navigate({ section: 'system', tab: 'settings' })}
                className={`px-2.5 py-1.5 text-xs rounded ${tokens.badge} cursor-pointer`}
              >
                {backupBadgeText}
              </button>

              {data.settings?.passcodeHash && (
                <button
                  type="button"
                  onClick={() => setUnlocked(false)}
                  className={`px-2.5 py-1.5 text-xs rounded ${tokens.btnSecondary} cursor-pointer`}
                >
                  Lock
                </button>
              )}

              <button
                type="button"
                onClick={() => setDark((d) => !d)}
                className={`px-2.5 py-1.5 text-xs rounded ${tokens.btnSecondary} cursor-pointer`}
              >
                {dark ? 'Light' : 'Dark'}
              </button>
            </div>
          </header>

          {activeDbName() !== MAIN_DB && (
            <div className="px-4 py-2 text-xs font-semibold bg-amber-300 text-black no-print">
              DRAFT: {listDrafts().find((d) => d.id === activeDbName())?.name} · Main is not affected ·{' '}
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
          <div className={`no-print border-b ${tokens.border} px-4 sm:px-6 pt-4`}>
            <div className="max-w-7xl mx-auto">
              <div className="flex items-center justify-between gap-2 mb-2">
                <h1 className="text-lg font-semibold tracking-tight">
                  {currentSection.label}
                </h1>
              </div>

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
            </div>
          </div>

          {/* Screen Body */}
          <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto min-w-0">
            {data.loading && (
              <p className={`text-xs ${tokens.muted}`}>Loading studio records...</p>
            )}
            {data.error && (
              <div className={`p-4 border rounded ${tokens.surface} text-xs`}>
                {data.error}
              </div>
            )}

            {!data.loading && !data.error && data.settings && (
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
                  <SimulatorScreen selectedMonth={selectedMonth} />
                )}

                {route.tab === 'workspaces' && <WorkspacesScreen onRefresh={refresh} />}

                {route.tab === 'settings' && (
                  <SettingsScreen
                    settings={data.settings}
                    changeLogs={data.changeLogs}
                    onRefresh={refresh}
                    onLockNow={() => setUnlocked(false)}
                  />
                )}
              </ErrorBoundary>
            )}
          </main>
        </div>

        <QuickAddModal
          kind={quickAdd}
          onClose={() => setQuickAdd(null)}
          onSaved={refresh}
          categories={data.settings?.categories ?? []}
          stages={data.stages}
          assets={data.assets}
          people={data.people}
        />
      </div>
    </ThemeContext.Provider>
  );
}

export default App;
