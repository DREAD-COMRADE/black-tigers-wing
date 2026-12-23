import { useEffect, useState } from 'react';
import { Lock, PieChart as PieChartIcon, ShieldCheck } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { useTheme } from '../components/ThemeContext';
import { DashboardSkeleton } from '../components/ui/Skeleton';
import { buildStudioAllocationsSummary } from '../utils/allocations';
import {
  buildPublicAllocationsSnapshot,
  fetchPublicAllocations,
  type PublicAllocationsSnapshot,
} from '../utils/publicAllocations';
import type {
  Bonus,
  Expense,
  HardwareCartItem,
  Income,
  PayrollRun,
  Payslip,
  Person,
  RunningCost,
  Stage,
  StudioSettings,
} from '../types/models';

interface PublicAllocationsScreenProps {
  isAdmin: boolean;
  onOpenAdminLogin: () => void;
  onOpenFullAllocations: () => void;
  // Optional live admin records to compute live % when unlocked
  adminData?: {
    stages: Stage[];
    incomes: Income[];
    people: Person[];
    runningCosts: RunningCost[];
    bonuses: Bonus[];
    payslips: Payslip[];
    payrollRuns: PayrollRun[];
    expenses: Expense[];
    hardwareCartItems: HardwareCartItem[];
    settings: StudioSettings | null;
    selectedMonth: string;
  };
}

const DARK_RAMP = ['#5d9b7f', '#e4e4e7', '#a1a1aa', '#71717a', '#52525b', '#3f3f46'];
const LIGHT_RAMP = ['#3d7a5e', '#18181b', '#52525b', '#71717a', '#a1a1aa', '#d4d4d8'];

function fmtPct(value: number): string {
  return `${value.toFixed(1)}%`;
}

export function PublicAllocationsScreen({
  isAdmin,
  onOpenAdminLogin,
  onOpenFullAllocations,
  adminData,
}: PublicAllocationsScreenProps) {
  const t = useTheme();
  const ramp = t.dark ? DARK_RAMP : LIGHT_RAMP;

  const [snapshot, setSnapshot] = useState<PublicAllocationsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      if (isAdmin && adminData?.settings) {
        const liveSummary = buildStudioAllocationsSummary({
          stages: adminData.stages,
          incomes: adminData.incomes,
          people: adminData.people,
          runningCosts: adminData.runningCosts,
          bonuses: adminData.bonuses,
          payslips: adminData.payslips,
          payrollRuns: adminData.payrollRuns,
          expenses: adminData.expenses,
          hardwareCartItems: adminData.hardwareCartItems,
          settings: adminData.settings,
          todayIso: `${adminData.selectedMonth}-15`,
        });
        if (active) {
          setSnapshot(buildPublicAllocationsSnapshot(liveSummary));
          setError(null);
          setLoading(false);
        }
        return;
      }

      setLoading(true);
      try {
        const data = await fetchPublicAllocations('./public-allocations.json');
        if (active) {
          setSnapshot(data);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load public percentage breakdown.',
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [isAdmin, adminData]);

  if (loading) {
    return <DashboardSkeleton />;
  }

  if (error || !snapshot) {
    return (
      <div className={`${t.card} text-xs space-y-2`}>
        <p className="font-semibold">Unable to load allocations overview</p>
        <p className={t.muted}>{error ?? 'Percentage snapshot is unavailable right now.'}</p>
      </div>
    );
  }

  const topShare = snapshot.masterSplit[0];
  const pieData = snapshot.masterSplit
    .filter((s) => s.pct > 0)
    .map((s, idx) => ({
      name: s.label,
      value: s.pct,
      color: ramp[idx % ramp.length]!,
    }));

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold tracking-tight flex items-center gap-2">
              <PieChartIcon className="w-4 h-4 shrink-0" />
              <span>Capital Allocations (%)</span>
            </h2>
            <span className={`px-2 py-0.5 text-[10px] ${t.badge}`}>
              Public Percentage Overview
            </span>
          </div>
          <p className={`text-xs mt-0.5 ${t.muted}`}>
            High-level percentage breakdown only. Exact currency figures, salaries, headcounts, and vendor records remain encrypted.
          </p>
        </div>

        {isAdmin ? (
          <button
            type="button"
            onClick={onOpenFullAllocations}
            className={`px-3 py-1.5 text-xs ${t.btnPrimary} cursor-pointer`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Open Full ₹ Allocations</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenAdminLogin}
            className={`px-3 py-1.5 text-xs ${t.btnPrimary} cursor-pointer`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Admin Login for ₹ Details</span>
          </button>
        )}
      </div>

      {/* 3 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className={t.card}>
          <p className={`text-[11px] uppercase tracking-wider ${t.muted}`}>Top 5-Year Share</p>
          <p className={`text-xl font-semibold font-mono mt-1 ${t.textSuccess}`}>
            {topShare ? fmtPct(topShare.pct) : '0.0%'}
          </p>
          <p className={`text-[11px] mt-0.5 truncate ${t.muted}`}>
            {topShare ? topShare.label : '—'}
          </p>
        </div>

        <div className={t.card}>
          <p className={`text-[11px] uppercase tracking-wider ${t.muted}`}>Y1 Monthly Burn Mix</p>
          <p className="text-xl font-semibold font-mono mt-1">
            {fmtPct(snapshot.burnMix.payrollPct)} / {fmtPct(snapshot.burnMix.runningOpsPct)}
          </p>
          <p className={`text-[11px] mt-0.5 ${t.muted}`}>Payroll / Running Ops</p>
        </div>

        <div className={t.card}>
          <p className={`text-[11px] uppercase tracking-wider ${t.muted}`}>Funding Stages</p>
          <p className="text-xl font-semibold font-mono mt-1">
            {snapshot.stageSplit.length} Stages · 100%
          </p>
          <p className={`text-[11px] mt-0.5 ${t.muted}`}>
            Milestone-gated capital distribution
          </p>
        </div>
      </div>

      {/* Master 5-Year Capital Split */}
      <section className={`${t.card} space-y-4`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">Master 5-Year Capital Split (%)</h3>
            <p className={`text-xs ${t.muted}`}>
              Relative share allocated to each major studio pillar over the 5-year roadmap.
            </p>
          </div>
          <span className={`px-2 py-0.5 text-[10px] ${t.badgeSuccess}`}>100% Total</span>
        </div>

        {/* Full-width stacked horizontal percentage bar */}
        <div className="space-y-2">
          <div className={`w-full h-4 rounded-lg overflow-hidden flex border ${t.border}`}>
            {snapshot.masterSplit.map((slice, idx) =>
              slice.pct > 0 ? (
                <div
                  key={slice.id}
                  title={`${slice.label}: ${fmtPct(slice.pct)}`}
                  style={{
                    width: `${slice.pct}%`,
                    backgroundColor: ramp[idx % ramp.length],
                  }}
                  className="h-full transition-all duration-300"
                />
              ) : null,
            )}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px]">
            {snapshot.masterSplit.map((slice, idx) => (
              <div key={slice.id} className="flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: ramp[idx % ramp.length] }}
                />
                <span className={t.muted}>{slice.label}</span>
                <span className="font-mono font-medium">{fmtPct(slice.pct)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center pt-1">
          {/* Donut Chart */}
          <div className="lg:col-span-4 h-60 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={88}
                  paddingAngle={1.5}
                  stroke={t.dark ? '#18181b' : '#ffffff'}
                  strokeWidth={2}
                >
                  {pieData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value) => `${Number(value ?? 0).toFixed(2)}%`}
                  contentStyle={{
                    backgroundColor: t.dark ? '#09090b' : '#ffffff',
                    border: `1px solid ${t.dark ? '#3f3f46' : '#e4e4e7'}`,
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: t.dark ? '#f4f4f5' : '#09090b',
                  }}
                  itemStyle={{
                    color: t.dark ? '#f4f4f5' : '#09090b',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          {/* Ranked Table */}
          <div className="lg:col-span-8 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className={t.tableHeader}>
                  <th className="text-left py-2 px-2">Category</th>
                  <th className="text-right py-2 px-2">% of 5Y Model</th>
                  <th className="text-left py-2 px-2 w-36 hidden sm:table-cell">Share</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.masterSplit.map((slice, idx) => (
                  <tr key={slice.id} className={`border-b ${t.border} last:border-b-0 ${t.hoverRow}`}>
                    <td className="py-2.5 px-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: ramp[idx % ramp.length] }}
                        />
                        <div className="min-w-0">
                          <p className="font-medium truncate">{slice.label}</p>
                          {slice.sublabel && (
                            <p className={`text-[10px] ${t.muted} truncate`}>{slice.sublabel}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-semibold whitespace-nowrap">
                      {fmtPct(slice.pct)}
                    </td>
                    <td className="py-2.5 px-2 hidden sm:table-cell">
                      <div className={`w-full h-2 rounded-full overflow-hidden border ${t.border}`}>
                        <div
                          style={{
                            width: `${Math.min(100, slice.pct)}%`,
                            backgroundColor: ramp[idx % ramp.length],
                          }}
                          className="h-full"
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Funding Stages (%) */}
      <section className={`${t.card} space-y-4`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">Funding Stages (% of Total Pool)</h3>
            <p className={`text-xs ${t.muted}`}>
              Percentage split across milestone stages plus internal Base Plan / Allowances / Recoverable shares.
            </p>
          </div>
          <div className="flex items-center gap-3 text-[10px]">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs" style={{ backgroundColor: ramp[0] }} />
              <span className={t.muted}>Base Plan</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs" style={{ backgroundColor: ramp[2] }} />
              <span className={t.muted}>Allowances</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs" style={{ backgroundColor: ramp[4] }} />
              <span className={t.muted}>Recoverable</span>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {snapshot.stageSplit.map((st) => (
            <div key={st.id} className={`border rounded-xl p-4 ${t.surfaceMuted} space-y-3`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{st.name}</p>
                  <p className={`text-[11px] truncate ${t.muted}`}>{st.window}</p>
                </div>
                <span className={`px-2 py-0.5 text-[11px] font-mono ${t.badgeSuccess}`}>
                  {st.pctOfTotal.toFixed(2)}%
                </span>
              </div>

              <div className={`w-full h-2.5 rounded-full overflow-hidden flex border ${t.border}`}>
                {st.basePlanPct > 0 && (
                  <div
                    style={{ width: `${st.basePlanPct}%`, backgroundColor: ramp[0] }}
                    title={`Base Plan: ${fmtPct(st.basePlanPct)}`}
                  />
                )}
                {st.allowancesPct > 0 && (
                  <div
                    style={{ width: `${st.allowancesPct}%`, backgroundColor: ramp[2] }}
                    title={`Allowances: ${fmtPct(st.allowancesPct)}`}
                  />
                )}
                {st.recoverablePct > 0 && (
                  <div
                    style={{ width: `${st.recoverablePct}%`, backgroundColor: ramp[4] }}
                    title={`Recoverable: ${fmtPct(st.recoverablePct)}`}
                  />
                )}
              </div>

              <div className="space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span className={t.muted}>Base Plan</span>
                  <span className="font-mono">{fmtPct(st.basePlanPct)}</span>
                </div>
                <div className="flex justify-between">
                  <span className={t.muted}>Allowances</span>
                  <span className="font-mono">{fmtPct(st.allowancesPct)}</span>
                </div>
                <div className="flex justify-between">
                  <span className={t.muted}>Recoverable</span>
                  <span className="font-mono">{fmtPct(st.recoverablePct)}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Year-1 Monthly Burn Mix (2-column grid) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Payroll by Department (%) */}
        <section className={`${t.card} space-y-3`}>
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">Payroll by Department (%)</h3>
              <p className={`text-xs ${t.muted}`}>Share of monthly payroll and total burn</p>
            </div>
            <span className={`px-2 py-0.5 text-[10px] font-mono ${t.badge}`}>
              {fmtPct(snapshot.burnMix.payrollPct)} of burn
            </span>
          </div>

          <div className="space-y-2.5">
            {snapshot.departmentPayrollSplit.map((dept, idx) => (
              <div key={dept.id} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium truncate">{dept.label}</span>
                  <span className="font-mono whitespace-nowrap">
                    <span className="font-semibold">{fmtPct(dept.pctOfPayroll)}</span>{' '}
                    <span className={t.muted}>({fmtPct(dept.pctOfBurn)} burn)</span>
                  </span>
                </div>
                <div className={`w-full h-2 rounded-full overflow-hidden border ${t.border}`}>
                  <div
                    style={{
                      width: `${Math.min(100, dept.pctOfPayroll)}%`,
                      backgroundColor: ramp[idx % ramp.length],
                    }}
                    className="h-full"
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Running Overhead by Category (%) */}
        <section className={`${t.card} space-y-3`}>
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">Running Overhead by Category (%)</h3>
              <p className={`text-xs ${t.muted}`}>Share of monthly recurring operations</p>
            </div>
            <span className={`px-2 py-0.5 text-[10px] font-mono ${t.badge}`}>
              {fmtPct(snapshot.burnMix.runningOpsPct)} of burn
            </span>
          </div>

          <div className="space-y-2.5">
            {snapshot.runningOverheadSplit.map((rc, idx) => (
              <div key={rc.id} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium truncate">{rc.label}</span>
                  <span className="font-mono whitespace-nowrap">
                    <span className="font-semibold">{fmtPct(rc.pctOfOverhead)}</span>{' '}
                    <span className={t.muted}>({fmtPct(rc.pctOfBurn)} burn)</span>
                  </span>
                </div>
                <div className={`w-full h-2 rounded-full overflow-hidden border ${t.border}`}>
                  <div
                    style={{
                      width: `${Math.min(100, rc.pctOfOverhead)}%`,
                      backgroundColor: ramp[idx % ramp.length],
                    }}
                    className="h-full"
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Day-1 Hardware Capex by Category (%) & Production Allowances (%) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className={`${t.card} space-y-3`}>
          <div>
            <h3 className="text-sm font-semibold">Day-1 Hardware Capex by Category (%)</h3>
            <p className={`text-xs ${t.muted}`}>
              High-level setup distribution across all 8 categories
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className={t.tableHeader}>
                  <th className="text-left py-2 px-2">Category</th>
                  <th className="text-right py-2 px-2">% of Hardware</th>
                  <th className="text-right py-2 px-2">% of Pool</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.hardwareCategorySplit.map((hw) => (
                  <tr key={hw.id} className={`border-b ${t.border} last:border-b-0 ${t.hoverRow}`}>
                    <td className="py-2 px-2 font-medium">{hw.label}</td>
                    <td className="py-2 px-2 text-right font-mono font-semibold whitespace-nowrap">
                      {fmtPct(hw.pctOfHardware)}
                    </td>
                    <td className={`py-2 px-2 text-right font-mono whitespace-nowrap ${t.muted}`}>
                      {hw.pctOfTotalFunding.toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className={`${t.card} space-y-3`}>
          <div>
            <h3 className="text-sm font-semibold">Production &amp; Launch Allowances (%)</h3>
            <p className={`text-xs ${t.muted}`}>
              Relative share of reserved launch, production, QA, and legal allowances
            </p>
          </div>
          <div className="space-y-2.5">
            {snapshot.allowanceSplit.map((a, idx) => (
              <div key={a.id} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{a.label}</p>
                    {a.stageWindow && <p className={`text-[10px] ${t.muted}`}>{a.stageWindow}</p>}
                  </div>
                  <div className="text-right font-mono whitespace-nowrap shrink-0">
                    <span className="font-semibold">{fmtPct(a.pctOfAllowances)}</span>{' '}
                    <span className={t.muted}>({a.pctOfTotalFunding.toFixed(2)}% pool)</span>
                  </div>
                </div>
                <div className={`w-full h-2 rounded-full overflow-hidden border ${t.border}`}>
                  <div
                    style={{
                      width: `${Math.min(100, a.pctOfAllowances)}%`,
                      backgroundColor: ramp[idx % ramp.length],
                    }}
                    className="h-full"
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
