import { useMemo } from 'react';
import { Activity, Bell, CalendarClock, ChevronRight, Lock, Wallet } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTheme } from '../components/ThemeContext';
import {
  calculateCashInHand,
  calculateCommittedIn30Days,
  calculateRunwayMonths,
} from '../calculations/finance';
import { getPayrollDueDates } from '../calculations/payroll';
import type {
  Advance,
  Asset,
  Defect,
  Expense,
  Income,
  PayrollRun,
  Payslip,
  Person,
  RunningCost,
  SalaryChange,
  Stage,
  StudioSettings,
} from '../types/models';
import { build12MonthForecast } from '../utils/analytics';
import { addMonths, daysBetweenIso, getLastWorkingDayOfMonth } from '../utils/dates';
import {
  formatDateDDMMMYYYY,
  formatINR,
  formatINRCompact,
  formatMonthMMMYYYY,
  inrToPaise,
  paiseToInr,
} from '../utils/format';

interface HomeScreenProps {
  selectedMonth: string;
  settings: StudioSettings;
  people: Person[];
  salaryChanges: SalaryChange[];
  payrollRuns: PayrollRun[];
  payslips: Payslip[];
  advances: Advance[];
  incomes: Income[];
  expenses: Expense[];
  runningCosts: RunningCost[];
  assets: Asset[];
  defects: Defect[];
  stages: Stage[];
  onNavigate: (tab: string) => void;
  isAdmin?: boolean;
  onOpenAdminLogin?: () => void;
}

export function HomeScreen({
  selectedMonth,
  settings,
  people,
  salaryChanges,
  payrollRuns,
  payslips,
  advances,
  incomes,
  expenses,
  runningCosts,
  assets,
  defects,
  stages,
  onNavigate,
  isAdmin = true,
  onOpenAdminLogin,
}: HomeScreenProps) {
  const t = useTheme();
  const asOfDate = `${selectedMonth}-15`;

  const cashInHand = useMemo(
    () => calculateCashInHand({ incomes, expenses, payslips, advances }),
    [incomes, expenses, payslips, advances],
  );

  const spentThisMonth = useMemo(() => {
    const expSum = expenses
      .filter(
        (e) =>
          !e.archived &&
          e.paidDate !== null &&
          e.paidDate.slice(0, 7) === selectedMonth,
      )
      .reduce((s, e) => s + e.amount + e.GST, 0);
    const paySum = payslips
      .filter(
        (p) =>
          !p.archived &&
          p.paidDate !== null &&
          p.paidDate.slice(0, 7) === selectedMonth,
      )
      .reduce((s, p) => s + p.net, 0);
    return expSum + paySum;
  }, [expenses, payslips, selectedMonth]);

  const committed30 = useMemo(
    () =>
      calculateCommittedIn30Days({
        payslips,
        payrollRuns,
        expenses,
        runningCosts,
        asOfDate,
      }),
    [payslips, payrollRuns, expenses, runningCosts, asOfDate],
  );

  const runway = useMemo(
    () =>
      calculateRunwayMonths({
        cashInHand,
        expenses,
        payslips,
        runningCosts,
        people,
        asOfDate,
        rates: settings.rates,
      }),
    [cashInHand, expenses, payslips, runningCosts, people, asOfDate, settings.rates],
  );

  const nextPayday = useMemo(() => getLastWorkingDayOfMonth(selectedMonth), [selectedMonth]);

  const openDefects = useMemo(
    () => defects.filter((d) => !d.archived && d.status !== 'closed' && d.status !== 'fixed' && d.status !== 'replaced'),
    [defects],
  );

  const alerts = useMemo(() => {
    const items: Array<{ label: string; detail: string; screen: string }> = [];

    const run = payrollRuns.find((r) => !r.archived && r.month === selectedMonth);
    if (!run || run.status !== 'paid') {
      items.push({
        label: 'Payroll Due',
        detail: `${formatMonthMMMYYYY(selectedMonth)}: ${run ? `Status is ${run.status}` : 'Draft not generated yet'} (due ${formatDateDDMMMYYYY(nextPayday)})`,
        screen: 'payroll',
      });
    }

    const dueDates = getPayrollDueDates(selectedMonth, settings.rates);
    if (run && (run.status === 'approved' || run.status === 'paid')) {
      items.push({
        label: 'Statutory Due Dates',
        detail: `TDS due ${formatDateDDMMMYYYY(dueDates.tdsDueDate)} · PF due ${formatDateDDMMMYYYY(dueDates.pfDueDate)}${dueDates.ptDueDate ? ` · PT due ${formatDateDDMMMYYYY(dueDates.ptDueDate)}` : ''}`,
        screen: 'payroll',
      });
    }

    const expiringWarranties = assets.filter(
      (a) =>
        !a.archived &&
        a.warrantyEnd &&
        daysBetweenIso(asOfDate, a.warrantyEnd) >= 0 &&
        daysBetweenIso(asOfDate, a.warrantyEnd) <= 60,
    );
    if (expiringWarranties.length > 0) {
      items.push({
        label: 'Warranty Ending (<= 60d)',
        detail: `${expiringWarranties.length} asset(s) expiring within 60 days`,
        screen: 'hardware',
      });
    }

    const autoRenewals = runningCosts.filter(
      (r) => !r.archived && r.autoRenew && r.frequency !== 'monthly',
    );
    if (autoRenewals.length > 0) {
      items.push({
        label: 'Upcoming Renewals',
        detail: `${autoRenewals.length} auto-renewing quarterly/yearly item(s)`,
        screen: 'running-costs',
      });
    }

    // Category budget > 80%
    const spendByCat = new Map<string, number>();
    for (const e of expenses) {
      if (!e.archived && e.date.slice(0, 7) === selectedMonth) {
        spendByCat.set(e.category, (spendByCat.get(e.category) ?? 0) + e.amount + e.GST);
      }
    }
    for (const [cat, budget] of Object.entries(settings.categoryBudgets)) {
      const actual = spendByCat.get(cat) ?? 0;
      if (budget > 0 && actual >= budget * 0.8) {
        const pct = Math.round((actual / budget) * 100);
        items.push({
          label: `Budget Alert: ${cat}`,
          detail: `${pct}% of ${formatINR(budget)} used this month`,
          screen: 'expenses',
        });
      }
    }

    // Review dates due
    const dueReviews = salaryChanges.filter(
      (sc) => !sc.archived && sc.nextReviewDate && sc.nextReviewDate <= `${selectedMonth}-31`,
    );
    if (dueReviews.length > 0) {
      items.push({
        label: 'Salary Reviews Due',
        detail: `${dueReviews.length} review date(s) reached`,
        screen: 'raises',
      });
    }

    // Weekly backup reminder
    if (!settings.lastBackupAt) {
      items.push({
        label: 'Backup Reminder',
        detail: 'No full backup exported yet — export a backup file in Settings.',
        screen: 'settings',
      });
    } else {
      const daysSince = daysBetweenIso(settings.lastBackupAt.slice(0, 10), asOfDate);
      if (daysSince >= 7) {
        items.push({
          label: 'Weekly Backup Overdue',
          detail: `Last backup was ${daysSince} days ago (${formatDateDDMMMYYYY(settings.lastBackupAt)})`,
          screen: 'settings',
        });
      }
    }

    return items;
  }, [
    payrollRuns,
    selectedMonth,
    nextPayday,
    settings,
    assets,
    asOfDate,
    runningCosts,
    expenses,
    salaryChanges,
  ]);

  // 12-month money in vs out chart data (actuals over past 11 months + selected month)
  const moneyInOutChart = useMemo(() => {
    const start = addMonths(selectedMonth, -5);
    const { points } = build12MonthForecast({
      startMonth: start,
      incomes,
      expenses,
      payslips,
      people,
      runningCosts,
      stages,
      advances,
      rates: settings.rates,
      monthsCount: 12,
    });
    return points.map((pt) => ({
      month: formatMonthMMMYYYY(pt.month),
      In: Math.round(paiseToInr(pt.income)),
      Out: Math.round(paiseToInr(pt.totalOut)),
    }));
  }, [selectedMonth, incomes, expenses, payslips, people, runningCosts, stages, advances, settings.rates]);

  // Spend by category (this month actuals, or planned running costs if zero actual expenses)
  const categoryChart = useMemo(() => {
    const map = new Map<string, number>();
    const monthExpenses = expenses.filter(
      (e) => !e.archived && e.date.slice(0, 7) === selectedMonth,
    );
    if (monthExpenses.length > 0) {
      for (const e of monthExpenses) {
        map.set(e.category, (map.get(e.category) ?? 0) + e.amount + e.GST);
      }
    } else {
      for (const rc of runningCosts) {
        if (rc.archived) continue;
        map.set(rc.category, (map.get(rc.category) ?? 0) + rc.amount);
      }
    }
    return Array.from(map.entries())
      .map(([category, amount]) => ({
        category,
        amount: Math.round(paiseToInr(amount)),
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [expenses, runningCosts, selectedMonth]);

  const showExactCashSublabel = Math.abs(cashInHand) >= 10_000_000;
  const showExactSpentSublabel = Math.abs(spentThisMonth) >= 10_000_000;

  return (
    <div className="space-y-6">
      {!isAdmin && (
        <div
          className={`border rounded-xl p-3.5 sm:px-4 flex flex-wrap items-center justify-between gap-3 ${t.surfaceMuted}`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <Lock className={`w-4 h-4 shrink-0 mt-0.5 ${t.muted}`} />
            <div className="min-w-0">
              <p className="text-xs font-semibold">Public Overview (Read-Only)</p>
              <p className={`text-xs ${t.muted}`}>
                High-level studio summary. Detailed finances, team salaries, hardware procurement, simulator, and editing require Admin login.
              </p>
            </div>
          </div>
          {onOpenAdminLogin && (
            <button
              type="button"
              onClick={onOpenAdminLogin}
              className={`px-3 py-1.5 text-xs ${t.btnPrimary} cursor-pointer shrink-0`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Admin Login</span>
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className={`${t.card} space-y-3`}>
          <div className="flex items-center justify-between gap-2">
            <p className={`text-xs font-medium uppercase tracking-wider ${t.muted}`}>
              1. How Much Money Is Left
            </p>
            <Wallet className={`w-4 h-4 shrink-0 ${t.textSuccess}`} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className={`text-xs ${t.muted}`}>Cash in Hand</p>
              <p
                className={`text-xl font-semibold font-mono mt-0.5 ${
                  cashInHand < 0 ? t.textDanger : cashInHand > 0 ? t.textSuccess : t.text
                }`}
              >
                {formatINRCompact(cashInHand)}
              </p>
              {showExactCashSublabel && (
                <p className={`text-[11px] ${t.muted}`}>{formatINR(cashInHand)}</p>
              )}
              {cashInHand === 0 && (
                <p className={`text-[11px] ${t.muted}`}>Add income to begin</p>
              )}
            </div>
            <div>
              <p className={`text-xs ${t.muted}`}>Runway</p>
              <p
                className={`text-xl font-semibold font-mono mt-0.5 ${
                  runway.months > 0 && runway.months < 3 ? t.textWarning : t.text
                }`}
              >
                {runway.months} mo
              </p>
              <p className={`text-[11px] ${t.muted}`}>
                Burn {formatINRCompact(runway.monthlyBurn)}/mo ({runway.basis === 'actual_3m' ? '3m avg' : 'planned'})
              </p>
            </div>
          </div>
        </div>

        <div className={`${t.card} space-y-3`}>
          <div className="flex items-center justify-between gap-2">
            <p className={`text-xs font-medium uppercase tracking-wider ${t.muted}`}>
              2. What Is Due Next
            </p>
            <CalendarClock className={`w-4 h-4 shrink-0 ${t.muted}`} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className={`text-xs ${t.muted}`}>Next Payday</p>
              <p className="text-base font-semibold mt-0.5">{formatDateDDMMMYYYY(nextPayday)}</p>
              <p className={`text-[11px] ${t.muted}`}>Last working day</p>
            </div>
            <div>
              <p className={`text-xs ${t.muted}`}>Committed (30d)</p>
              <p className="text-xl font-semibold font-mono mt-0.5">
                {formatINRCompact(committed30)}
              </p>
              <p className={`text-[11px] ${t.muted}`}>Pay + statutory + bills</p>
            </div>
          </div>
        </div>

        <div className={`${t.card} space-y-3`}>
          <div className="flex items-center justify-between gap-2">
            <p className={`text-xs font-medium uppercase tracking-wider ${t.muted}`}>
              3. Month Activity & Issues
            </p>
            <Activity className={`w-4 h-4 shrink-0 ${t.muted}`} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className={`text-xs ${t.muted}`}>Spent ({formatMonthMMMYYYY(selectedMonth)})</p>
              <p className="text-xl font-semibold font-mono mt-0.5">
                {formatINRCompact(spentThisMonth)}
              </p>
              {showExactSpentSublabel && (
                <p className={`text-[11px] ${t.muted}`}>{formatINR(spentThisMonth)}</p>
              )}
            </div>
            <div>
              <p className={`text-xs ${t.muted}`}>Open Defects</p>
              <p
                className={`text-xl font-semibold font-mono mt-0.5 ${
                  openDefects.length > 0 ? t.textDanger : t.textSuccess
                }`}
              >
                {openDefects.length}
              </p>
              <p className={`text-[11px] ${t.muted}`}>
                {openDefects.filter((d) => d.severity === 'blocker').length} blocker(s)
              </p>
            </div>
          </div>
        </div>
      </div>

      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className={`lg:col-span-2 ${t.card}`}>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold">
              Money In vs Out (12-Month Window)
            </h2>
            <span className={`px-2 py-0.5 text-[11px] ${t.badgeBrand}`}>Actual + Planned (₹)</span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={moneyInOutChart}>
                <CartesianGrid strokeDasharray="3 3" stroke={t.chartGrid} />
                <XAxis dataKey="month" stroke={t.chartAxis} fontSize={11} />
                <YAxis
                  stroke={t.chartAxis}
                  fontSize={11}
                  width={72}
                  tickFormatter={(v) => formatINRCompact(inrToPaise(Number(v)))}
                />
                <Tooltip
                  formatter={(val) => formatINR(inrToPaise(Number(val)))}
                  contentStyle={{
                    backgroundColor: t.dark ? '#18181b' : '#ffffff',
                    borderColor: t.dark ? '#3f3f46' : '#d4d4d8',
                    color: t.dark ? '#f4f4f5' : '#09090b',
                    fontSize: '12px',
                    borderRadius: '8px',
                    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25)',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="In" name="Money In" fill={t.chartPositive} isAnimationActive={false} radius={[3, 3, 0, 0]} />
                <Bar dataKey="Out" name="Money Out" fill={t.chartNegative} isAnimationActive={false} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className={`${t.card} flex flex-col`}>
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-semibold inline-flex items-center gap-1.5">
              <Bell className={`w-3.5 h-3.5 ${alerts.length > 0 ? t.textWarning : t.muted}`} />
              <span>Needs Attention</span>
            </h2>
            <span className={`px-2 py-0.5 text-[11px] font-mono ${alerts.length > 0 ? t.badgeWarning : t.badgeSuccess}`}>
              {alerts.length}
            </span>
          </div>
          <div className="space-y-2 overflow-y-auto max-h-64 pr-0.5">
            {alerts.map((al, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => (isAdmin ? onNavigate(al.screen) : onOpenAdminLogin?.())}
                title={isAdmin ? undefined : 'Admin login required to open details'}
                className={`group w-full text-left p-2.5 border border-l-2 border-l-zinc-500/70 rounded-lg ${t.surfaceMuted} ${t.hoverRow} cursor-pointer flex items-center justify-between gap-2`}
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold">{al.label}</p>
                  <p className={`text-xs mt-0.5 ${t.muted}`}>{al.detail}</p>
                </div>
                {isAdmin ? (
                  <ChevronRight
                    className={`w-4 h-4 shrink-0 ${t.muted} group-hover:translate-x-0.5 transition-transform`}
                  />
                ) : (
                  <Lock className={`w-3.5 h-3.5 shrink-0 ${t.muted}`} />
                )}
              </button>
            ))}
            {alerts.length === 0 && (
              <p className={`text-xs ${t.muted}`}>
                Nothing urgent for {formatMonthMMMYYYY(selectedMonth)}.
              </p>
            )}
          </div>
        </div>
      </section>

      <section className={t.card}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold">
            Spend by Category ({expenses.some((e) => !e.archived && e.date.slice(0, 7) === selectedMonth) ? 'This Month Actual' : 'Year 1 Planned Running Baseline'})
          </h2>
        </div>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={categoryChart} layout="vertical" margin={{ left: 32 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={t.chartGrid} />
              <XAxis
                type="number"
                stroke={t.chartAxis}
                fontSize={11}
                tickFormatter={(v) => formatINRCompact(inrToPaise(Number(v)))}
              />
              <YAxis type="category" dataKey="category" stroke={t.chartAxis} fontSize={11} width={145} />
              <Tooltip
                formatter={(val) => formatINR(inrToPaise(Number(val)))}
                contentStyle={{
                  backgroundColor: t.dark ? '#18181b' : '#ffffff',
                  borderColor: t.dark ? '#3f3f46' : '#d4d4d8',
                  color: t.dark ? '#f4f4f5' : '#09090b',
                  fontSize: '12px',
                  borderRadius: '8px',
                  boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25)',
                }}
              />
              <Bar dataKey="amount" name="Monthly Amount" fill={t.chartPrimary} isAnimationActive={false} radius={[0, 3, 3, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
}
