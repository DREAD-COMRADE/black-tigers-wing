import { useMemo } from 'react';
import { Download, PieChart as PieChartIcon } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { useTheme } from '../components/ThemeContext';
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
import { buildStudioAllocationsSummary, pct } from '../utils/allocations';
import { exportCsvFile } from '../utils/csv';
import { formatINR, formatINRCompact, inrToPaise, paiseToInr } from '../utils/format';

interface AllocationsScreenProps {
  stages: Stage[];
  incomes: Income[];
  people: Person[];
  runningCosts: RunningCost[];
  bonuses: Bonus[];
  payslips: Payslip[];
  payrollRuns: PayrollRun[];
  expenses: Expense[];
  hardwareCartItems: HardwareCartItem[];
  settings: StudioSettings;
  selectedMonth: string;
}

const DARK_RAMP = ['#5d9b7f', '#e4e4e7', '#a1a1aa', '#71717a', '#52525b', '#3f3f46'];
const LIGHT_RAMP = ['#3d7a5e', '#18181b', '#52525b', '#71717a', '#a1a1aa', '#d4d4d8'];

function fmtPct(value: number): string {
  return `${value.toFixed(1)}%`;
}

export function AllocationsScreen({
  stages,
  incomes,
  people,
  runningCosts,
  bonuses,
  payslips,
  payrollRuns,
  expenses,
  hardwareCartItems,
  settings,
  selectedMonth,
}: AllocationsScreenProps) {
  const t = useTheme();
  const ramp = t.dark ? DARK_RAMP : LIGHT_RAMP;
  const todayIso = `${selectedMonth}-15`;

  const summary = useMemo(
    () =>
      buildStudioAllocationsSummary({
        stages,
        incomes,
        people,
        runningCosts,
        bonuses,
        payslips,
        payrollRuns,
        expenses,
        hardwareCartItems,
        settings,
        todayIso,
      }),
    [
      stages,
      incomes,
      people,
      runningCosts,
      bonuses,
      payslips,
      payrollRuns,
      expenses,
      hardwareCartItems,
      settings,
      todayIso,
    ],
  );

  const topShare = summary.masterSplit[0];
  const allowancesAndRecoverable = summary.section5Total + summary.recoverableTotal;
  const allowancesRecovPct = pct(allowancesAndRecoverable, summary.totalPlannedFunding);

  const pieData = summary.masterSplit
    .filter((slice) => slice.amount > 0)
    .map((slice, idx) => ({
      name: slice.label,
      value: Math.round(paiseToInr(slice.amount)),
      pctValue: slice.pctOfGroup,
      color: ramp[idx % ramp.length]!,
    }));

  function handleExportCsv() {
    const rows: Array<Array<string | number>> = [];
    for (const s of summary.masterSplit) {
      rows.push(['5-Year Master Split', s.label, paiseToInr(s.amount).toFixed(2), s.pctOfGroup.toFixed(2), s.pctOfTotalFunding.toFixed(2)]);
    }
    for (const st of summary.stageSplit) {
      rows.push(['Funding Stage', `${st.name} (${st.window})`, paiseToInr(st.amount).toFixed(2), st.pctOfTotalFunding.toFixed(2), st.pctOfTotalFunding.toFixed(2)]);
    }
    for (const d of summary.departmentPayrollSplit) {
      rows.push(['Dept Monthly Payroll', `${d.label} (${d.headcount})`, paiseToInr(d.amount).toFixed(2), d.pctOfGroup.toFixed(2), d.pctOfTotalFunding.toFixed(2)]);
    }
    for (const rc of summary.runningCostSplit) {
      rows.push(['Running Overhead (Monthly)', rc.label, paiseToInr(rc.amount).toFixed(2), rc.pctOfGroup.toFixed(2), rc.pctOfTotalFunding.toFixed(2)]);
    }
    for (const hw of summary.hardwareCategorySplit) {
      rows.push(['Day-1 Hardware (Inc-GST)', hw.label, paiseToInr(hw.incGst).toFixed(2), hw.pctOfGroup.toFixed(2), hw.pctOfTotalFunding.toFixed(2)]);
    }
    for (const a of summary.allowanceSplit) {
      rows.push(['Section 5 Allowance', a.label, paiseToInr(a.amount).toFixed(2), a.pctOfGroup.toFixed(2), a.pctOfTotalFunding.toFixed(2)]);
    }
    for (const b of summary.y1BucketSplit) {
      rows.push(['Year-1 Budget Bucket', b.name, paiseToInr(b.allocated).toFixed(2), b.pctOfY1Budget.toFixed(2), b.utilizedPct.toFixed(2)]);
    }

    exportCsvFile(
      `studio-allocations-${selectedMonth}.csv`,
      ['Group', 'Item', 'Amount (INR)', '% of Group', '% of Total Funding / Utilized'],
      rows,
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight flex items-center gap-2">
            <PieChartIcon className="w-4 h-4 shrink-0" />
            <span>Capital Allocations (%)</span>
          </h2>
          <p className={`text-xs mt-0.5 ${t.muted}`}>
            Live percentage breakdown across 5-year spend, funding stages, departments, overhead, hardware, and reserves.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className={`px-3 py-1.5 text-xs ${t.btnSecondary} cursor-pointer`}
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Allocations CSV</span>
        </button>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className={t.card}>
          <p className={`text-[11px] uppercase tracking-wider ${t.muted}`}>Total Planned Funding</p>
          <p className="text-xl font-semibold font-mono mt-1">
            {formatINRCompact(summary.totalPlannedFunding)}
          </p>
          <p className={`text-[11px] font-mono mt-0.5 ${t.muted}`}>
            {formatINR(summary.totalPlannedFunding)}
          </p>
        </div>

        <div className={t.card}>
          <p className={`text-[11px] uppercase tracking-wider ${t.muted}`}>Top Allocation Share</p>
          <p className={`text-xl font-semibold font-mono mt-1 ${t.textSuccess}`}>
            {topShare ? fmtPct(topShare.pctOfGroup) : '0.0%'}
          </p>
          <p className={`text-[11px] mt-0.5 truncate ${t.muted}`}>
            {topShare ? topShare.label : 'No data loaded'}
          </p>
        </div>

        <div className={t.card}>
          <p className={`text-[11px] uppercase tracking-wider ${t.muted}`}>Y1 Monthly Burn Mix</p>
          <p className="text-xl font-semibold font-mono mt-1">
            {fmtPct(summary.y1PayrollPct)} / {fmtPct(summary.y1RunningPct)}
          </p>
          <p className={`text-[11px] mt-0.5 ${t.muted}`}>Payroll CTC / Running Ops</p>
        </div>

        <div className={t.card}>
          <p className={`text-[11px] uppercase tracking-wider ${t.muted}`}>Allowances &amp; Recoverables</p>
          <p className="text-xl font-semibold font-mono mt-1">
            {fmtPct(allowancesRecovPct)}
          </p>
          <p className={`text-[11px] font-mono mt-0.5 ${t.muted}`}>
            {formatINRCompact(allowancesAndRecoverable)} of funding pool
          </p>
        </div>
      </div>

      {/* Master 5-Year Capital Split */}
      <section className={`${t.card} space-y-4`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">Master 5-Year Capital Split</h3>
              <p className={`text-xs ${t.muted}`}>
                Matches the 5-Year Model + Section 5 Allowances ({formatINRCompact(summary.fiveYearModelTotal)}) vs. planned funding pool ({formatINRCompact(summary.totalPlannedFunding)}).
              </p>
            </div>
            <span className={`px-2 py-0.5 text-[10px] ${summary.fiveYearModelTotal <= summary.totalPlannedFunding ? t.badgeSuccess : t.badgeStrong}`}>
              {summary.fiveYearModelTotal <= summary.totalPlannedFunding
                ? 'Fits Target'
                : 'Over Target'}
            </span>
          </div>
        </div>

        {/* Full-width stacked horizontal percentage bar */}
        <div className="space-y-2">
          <div className={`w-full h-4 rounded-lg overflow-hidden flex border ${t.border}`}>
            {summary.masterSplit.map((slice, idx) =>
              slice.pctOfGroup > 0 ? (
                <div
                  key={slice.id}
                  title={`${slice.label}: ${fmtPct(slice.pctOfGroup)} (${formatINRCompact(slice.amount)})`}
                  style={{
                    width: `${slice.pctOfGroup}%`,
                    backgroundColor: ramp[idx % ramp.length],
                  }}
                  className="h-full transition-all duration-300"
                />
              ) : null,
            )}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px]">
            {summary.masterSplit.map((slice, idx) => (
              <div key={slice.id} className="flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: ramp[idx % ramp.length] }}
                />
                <span className={t.muted}>{slice.label}</span>
                <span className="font-mono font-medium">{fmtPct(slice.pctOfGroup)}</span>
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
                  formatter={(value) => {
                    const num = Number(value ?? 0);
                    return formatINRCompact(inrToPaise(num));
                  }}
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
                  <th className="text-right py-2 px-2">Amount</th>
                  <th className="text-right py-2 px-2">% of 5Y Model</th>
                  <th className="text-right py-2 px-2">% of Funding</th>
                  <th className="text-left py-2 px-2 w-28 hidden sm:table-cell">Share</th>
                </tr>
              </thead>
              <tbody>
                {summary.masterSplit.map((slice, idx) => (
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
                    <td className="py-2.5 px-2 text-right font-mono whitespace-nowrap">
                      {formatINRCompact(slice.amount)}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-semibold whitespace-nowrap">
                      {fmtPct(slice.pctOfGroup)}
                    </td>
                    <td className={`py-2.5 px-2 text-right font-mono whitespace-nowrap ${t.muted}`}>
                      {fmtPct(slice.pctOfTotalFunding)}
                    </td>
                    <td className="py-2.5 px-2 hidden sm:table-cell">
                      <div className={`w-full h-2 rounded-full overflow-hidden border ${t.border}`}>
                        <div
                          style={{
                            width: `${Math.min(100, slice.pctOfGroup)}%`,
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
              Each stage&apos;s share of {formatINRCompact(summary.totalPlannedFunding)} plus internal Base Plan / Allowances / Recoverable split.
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
          {summary.stageSplit.map((st) => (
            <div key={st.id} className={`border rounded-xl p-4 ${t.surfaceMuted} space-y-3`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{st.name}</p>
                  <p className={`text-[11px] truncate ${t.muted}`}>{st.window}</p>
                </div>
                <span className={`px-2 py-0.5 text-[11px] font-mono ${t.badgeSuccess}`}>
                  {st.pctOfTotalFunding.toFixed(2)}%
                </span>
              </div>

              <div className="flex items-baseline justify-between">
                <span className="text-lg font-semibold font-mono">
                  {formatINRCompact(st.amount)}
                </span>
                <span className={`text-[11px] font-mono ${t.muted}`}>
                  Received {fmtPct(st.receivedPct)}
                </span>
              </div>

              <div className={`w-full h-2.5 rounded-full overflow-hidden flex border ${t.border}`}>
                {st.basePlanPctOfStage > 0 && (
                  <div
                    style={{ width: `${st.basePlanPctOfStage}%`, backgroundColor: ramp[0] }}
                    title={`Base Plan: ${fmtPct(st.basePlanPctOfStage)}`}
                  />
                )}
                {st.allowancesPctOfStage > 0 && (
                  <div
                    style={{ width: `${st.allowancesPctOfStage}%`, backgroundColor: ramp[2] }}
                    title={`Allowances: ${fmtPct(st.allowancesPctOfStage)}`}
                  />
                )}
                {st.recoverablePctOfStage > 0 && (
                  <div
                    style={{ width: `${st.recoverablePctOfStage}%`, backgroundColor: ramp[4] }}
                    title={`Recoverable: ${fmtPct(st.recoverablePctOfStage)}`}
                  />
                )}
              </div>

              <div className="space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span className={t.muted}>Base Plan</span>
                  <span className="font-mono">
                    {formatINRCompact(st.basePlanCost)} ({fmtPct(st.basePlanPctOfStage)})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className={t.muted}>Sec 5 Allowances</span>
                  <span className="font-mono">
                    {formatINRCompact(st.allowances)} ({fmtPct(st.allowancesPctOfStage)})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className={t.muted}>Recoverable</span>
                  <span className="font-mono">
                    {formatINRCompact(st.recoverableExtras)} ({fmtPct(st.recoverablePctOfStage)})
                  </span>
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
              <p className={`text-xs ${t.muted}`}>Monthly gross + employer PF ({formatINR(summary.departmentPayrollTotal)}/mo)</p>
            </div>
            <span className={`px-2 py-0.5 text-[10px] font-mono ${t.badge}`}>
              {fmtPct(summary.y1PayrollPct)} of burn
            </span>
          </div>

          <div className="space-y-2.5">
            {summary.departmentPayrollSplit.map((dept, idx) => (
              <div key={dept.id} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium truncate">
                    {dept.label}{' '}
                    <span className={`font-normal ${t.muted}`}>({dept.sublabel})</span>
                  </span>
                  <span className="font-mono whitespace-nowrap">
                    {formatINR(dept.amount)}{' '}
                    <span className="font-semibold">· {fmtPct(dept.pctOfGroup)}</span>{' '}
                    <span className={t.muted}>({fmtPct(dept.pctOfMonthlyBurn)} burn)</span>
                  </span>
                </div>
                <div className={`w-full h-2 rounded-full overflow-hidden border ${t.border}`}>
                  <div
                    style={{
                      width: `${Math.min(100, dept.pctOfGroup)}%`,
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
              <p className={`text-xs ${t.muted}`}>Monthly recurring ops ({formatINR(summary.y1RunningMonthlyTotal)}/mo)</p>
            </div>
            <span className={`px-2 py-0.5 text-[10px] font-mono ${t.badge}`}>
              {fmtPct(summary.y1RunningPct)} of burn
            </span>
          </div>

          <div className="space-y-2.5">
            {summary.runningCostSplit.map((rc, idx) => (
              <div key={rc.id} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium truncate">{rc.label}</span>
                  <span className="font-mono whitespace-nowrap">
                    {formatINR(rc.amount)}{' '}
                    <span className="font-semibold">· {fmtPct(rc.pctOfGroup)}</span>{' '}
                    <span className={t.muted}>({fmtPct(rc.pctOfMonthlyBurn)} burn)</span>
                  </span>
                </div>
                <div className={`w-full h-2 rounded-full overflow-hidden border ${t.border}`}>
                  <div
                    style={{
                      width: `${Math.min(100, rc.pctOfGroup)}%`,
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

      {/* Day-1 Hardware Capex by Category (%) */}
      <section className={`${t.card} space-y-3`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">Day-1 Hardware Capex by Category (%)</h3>
            <p className={`text-xs ${t.muted}`}>
              All 8 locked manifest categories totaling {formatINR(summary.day1HardwareIncGst)} inc-GST ({fmtPct(pct(summary.day1HardwareIncGst, summary.totalPlannedFunding))} of funding pool).
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className={t.tableHeader}>
                <th className="text-left py-2 px-2">Category</th>
                <th className="text-right py-2 px-2">Ex-GST</th>
                <th className="text-right py-2 px-2">Inc-GST</th>
                <th className="text-right py-2 px-2">% of Hardware</th>
                <th className="text-right py-2 px-2">% of Funding</th>
                <th className="text-left py-2 px-2 w-32 hidden sm:table-cell">Share</th>
              </tr>
            </thead>
            <tbody>
              {summary.hardwareCategorySplit.map((hw, idx) => (
                <tr key={hw.id} className={`border-b ${t.border} last:border-b-0 ${t.hoverRow}`}>
                  <td className="py-2 px-2 font-medium">{hw.label}</td>
                  <td className={`py-2 px-2 text-right font-mono whitespace-nowrap ${t.muted}`}>
                    {formatINR(hw.exGst)}
                  </td>
                  <td className="py-2 px-2 text-right font-mono whitespace-nowrap">
                    {formatINR(hw.incGst)}
                  </td>
                  <td className="py-2 px-2 text-right font-mono font-semibold whitespace-nowrap">
                    {fmtPct(hw.pctOfGroup)}
                  </td>
                  <td className={`py-2 px-2 text-right font-mono whitespace-nowrap ${t.muted}`}>
                    {hw.pctOfTotalFunding.toFixed(2)}%
                  </td>
                  <td className="py-2 px-2 hidden sm:table-cell">
                    <div className={`w-full h-2 rounded-full overflow-hidden border ${t.border}`}>
                      <div
                        style={{
                          width: `${Math.min(100, hw.pctOfGroup)}%`,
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
      </section>

      {/* Section 5 Allowances (%) & Year-1 Buckets (%) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className={`${t.card} space-y-3`}>
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">Section 5 Allowances (%)</h3>
              <p className={`text-xs ${t.muted}`}>
                Total {formatINRCompact(summary.section5Total)} ({fmtPct(pct(summary.section5Total, summary.totalPlannedFunding))} of funding pool)
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {summary.allowanceSplit.map((a, idx) => (
              <div key={a.id} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{a.label}</p>
                    {a.sublabel && <p className={`text-[10px] ${t.muted}`}>{a.sublabel}</p>}
                  </div>
                  <div className="text-right font-mono whitespace-nowrap shrink-0">
                    <span className="font-semibold">{fmtPct(a.pctOfGroup)}</span>{' '}
                    <span className={t.muted}>
                      ({formatINRCompact(a.amount)} · {a.pctOfTotalFunding.toFixed(2)}% pool)
                    </span>
                  </div>
                </div>
                <div className={`w-full h-2 rounded-full overflow-hidden border ${t.border}`}>
                  <div
                    style={{
                      width: `${Math.min(100, a.pctOfGroup)}%`,
                      backgroundColor: ramp[idx % ramp.length],
                    }}
                    className="h-full"
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className={`${t.card} space-y-3`}>
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">Year-1 Budget Buckets (%)</h3>
              <p className={`text-xs ${t.muted}`}>
                Total allocated {formatINRCompact(summary.y1BucketsTotalAllocated)} across OpEx, CapEx &amp; Recoverables
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {summary.y1BucketSplit.map((b, idx) => (
              <div key={b.id} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-medium truncate">{b.name}</span>
                    <span className={`px-1.5 py-0.5 text-[10px] ${b.kind === 'recoverable_cash' ? t.badge : t.badgeSuccess}`}>
                      {b.kind === 'recoverable_cash' ? 'Recoverable' : b.kind.toUpperCase()}
                    </span>
                  </div>
                  <div className="text-right font-mono whitespace-nowrap shrink-0">
                    <span className="font-semibold">{fmtPct(b.pctOfY1Budget)}</span>{' '}
                    <span className={t.muted}>({fmtPct(b.utilizedPct)} used)</span>
                  </div>
                </div>
                <div className={`w-full h-2 rounded-full overflow-hidden border ${t.border}`}>
                  <div
                    style={{
                      width: `${Math.min(100, b.pctOfY1Budget)}%`,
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
