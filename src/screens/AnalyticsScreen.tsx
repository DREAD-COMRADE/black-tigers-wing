import { useMemo } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTheme } from '../components/ThemeContext';
import {
  calculateAverageMonthlySpend,
  calculateCashInHand,
} from '../calculations/finance';
import type {
  Advance,
  Expense,
  Income,
  Payslip,
  Person,
  RunningCost,
  Stage,
  StudioSettings,
} from '../types/models';
import { build12MonthForecast, buildYearOnYearSummary } from '../utils/analytics';
import { exportCsvFile } from '../utils/csv';
import {
  formatINR,
  formatINRCompact,
  formatMonthMMMYYYY,
  inrToPaise,
  paiseToInr,
} from '../utils/format';

interface AnalyticsScreenProps {
  selectedMonth: string;
  settings: StudioSettings;
  people: Person[];
  advances: Advance[];
  incomes: Income[];
  expenses: Expense[];
  payslips: Payslip[];
  runningCosts: RunningCost[];
  stages: Stage[];
}

export function AnalyticsScreen({
  selectedMonth,
  settings,
  people,
  advances,
  incomes,
  expenses,
  payslips,
  runningCosts,
  stages,
}: AnalyticsScreenProps) {
  const t = useTheme();
  const asOfDate = `${selectedMonth}-15`;

  const cashInHand = useMemo(
    () => calculateCashInHand({ incomes, expenses, payslips, advances }),
    [incomes, expenses, payslips, advances],
  );

  const avgSpend = useMemo(
    () =>
      calculateAverageMonthlySpend({
        expenses,
        payslips,
        runningCosts,
        people,
        asOfDate,
        rates: settings.rates,
      }),
    [expenses, payslips, runningCosts, people, asOfDate, settings.rates],
  );

  const forecast = useMemo(
    () =>
      build12MonthForecast({
        startMonth: selectedMonth,
        incomes,
        expenses,
        payslips,
        people,
        runningCosts,
        stages,
        advances,
        rates: settings.rates,
        monthsCount: 12,
      }),
    [selectedMonth, incomes, expenses, payslips, people, runningCosts, stages, advances, settings.rates],
  );

  const deptCost = useMemo(() => {
    const map = new Map<string, { headcount: number; monthlyCost: number }>();
    for (const p of people) {
      if (p.archived || p.status === 'exited') continue;
      const basic = Math.round((p.monthlyGross * p.basicPercent) / 100);
      const erPf = Math.round(Math.min(basic, settings.rates.pfWageCap) * settings.rates.employerPfRate);
      const entry = map.get(p.department) ?? { headcount: 0, monthlyCost: 0 };
      entry.headcount += 1;
      entry.monthlyCost += p.monthlyGross + erPf;
      map.set(p.department, entry);
    }
    return Array.from(map.entries()).map(([department, v]) => ({
      department,
      ...v,
    }));
  }, [people, settings.rates]);

  const topVendors = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of expenses) {
      if (e.archived) continue;
      map.set(e.vendor, (map.get(e.vendor) ?? 0) + e.amount + e.GST);
    }
    return Array.from(map.entries())
      .map(([vendor, total]) => ({ vendor, total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);
  }, [expenses]);

  const yoy = useMemo(
    () => buildYearOnYearSummary({ incomes, expenses, payslips }),
    [incomes, expenses, payslips],
  );

  const chartData = forecast.points.map((pt) => ({
    month: formatMonthMMMYYYY(pt.month),
    Cash: Math.round(paiseToInr(pt.endingCash)),
    Out: Math.round(paiseToInr(pt.totalOut)),
  }));

  function handleExportCsv() {
    exportCsvFile(
      `studio-analytics-forecast-${selectedMonth}.csv`,
      ['Month', 'Projected Income', 'Payroll', 'Expenses', 'Total Out', 'Net Flow', 'Ending Cash'],
      forecast.points.map((p) => [
        p.month,
        paiseToInr(p.income),
        paiseToInr(p.payroll),
        paiseToInr(p.expense),
        paiseToInr(p.totalOut),
        paiseToInr(p.netCashFlow),
        paiseToInr(p.endingCash),
      ]),
    );
  }

  return (
    <div className="space-y-6 print-only-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 no-print">
        <p className={`text-xs ${t.muted}`}>
          12-month forecast starting {formatMonthMMMYYYY(selectedMonth)}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
          >
            Export Forecast CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className={`px-3 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
          >
            Export / Print PDF
          </button>
        </div>
      </div>

      <section className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className={`p-4 border rounded ${t.surface}`}>
          <p className={`text-xs ${t.muted}`}>Cash in Hand</p>
          <p className="text-xl font-semibold font-mono mt-1">{formatINRCompact(cashInHand)}</p>
        </div>
        <div className={`p-4 border rounded ${t.surface}`}>
          <p className={`text-xs ${t.muted}`}>Monthly Burn ({avgSpend.basis === 'actual_3m' ? '3m avg' : 'planned'})</p>
          <p className="text-xl font-semibold font-mono mt-1">{formatINRCompact(avgSpend.monthlySpend)}</p>
        </div>
        <div className={`p-4 border rounded ${t.surface}`}>
          <p className={`text-xs ${t.muted}`}>Cost / Person (Team Avg)</p>
          <p className="text-xl font-semibold font-mono mt-1">
            {formatINR(
              people.length > 0
                ? Math.round(
                    deptCost.reduce((s, d) => s + d.monthlyCost, 0) /
                      Math.max(1, deptCost.reduce((s, d) => s + d.headcount, 0)),
                  )
                : 0,
              { showDecimals: 'never' },
            )}
          </p>
        </div>
        <div className={`p-4 border rounded ${t.surface}`}>
          <p className={`text-xs ${t.muted}`}>Projected Cash-Out Date</p>
          <p className="text-xl font-semibold mt-1">
            {forecast.cashRunsOutMonth
              ? formatMonthMMMYYYY(forecast.cashRunsOutMonth)
              : '> 12 months'}
          </p>
        </div>
      </section>

      <section className={t.card}>
        <h3 className="text-sm font-semibold mb-3">
          12-Month Cash Balance Forecast
        </h3>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke={t.chartGrid} />
              <XAxis dataKey="month" stroke={t.chartAxis} fontSize={11} />
              <YAxis
                stroke={t.chartAxis}
                fontSize={11}
                width={80}
                tickFormatter={(v) => formatINRCompact(inrToPaise(Number(v)))}
              />
              <Tooltip
                formatter={(val) => formatINR(inrToPaise(Number(val)))}
                contentStyle={{
                  backgroundColor: t.dark ? '#18181b' : '#ffffff',
                  borderColor: t.dark ? '#3f3f46' : '#d4d4d8',
                  color: t.dark ? '#f4f4f5' : '#09090b',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Line type="monotone" dataKey="Cash" name="Projected Cash" stroke={t.chartPrimary} strokeWidth={2} isAnimationActive={false} dot={false} />
              <Line type="monotone" dataKey="Out" name="Monthly Outflow" stroke={t.chartSecondary} strokeDasharray="4 4" strokeWidth={1.5} isAnimationActive={false} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className={`border rounded p-4 ${t.surface}`}>
          <h3 className="text-sm font-semibold mb-3">Cost by Department (Monthly)</h3>
          <table className="w-full text-xs">
            <thead>
              <tr className={`border-b ${t.border} ${t.muted} text-left`}>
                <th className="py-2">Department</th>
                <th className="py-2 text-right">Seats</th>
                <th className="py-2 text-right">Gross + Er PF</th>
              </tr>
            </thead>
            <tbody>
              {deptCost.map((d) => (
                <tr key={d.department} className={`border-b ${t.border} last:border-b-0`}>
                  <td className="py-2">{d.department}</td>
                  <td className="py-2 text-right font-mono">{d.headcount}</td>
                  <td className="py-2 text-right font-mono">{formatINR(d.monthlyCost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className={`border rounded p-4 ${t.surface}`}>
          <h3 className="text-sm font-semibold mb-3">Top Vendors</h3>
          {topVendors.length === 0 ? (
            <p className={`text-xs ${t.muted}`}>No vendor expenses recorded yet.</p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className={`border-b ${t.border} ${t.muted} text-left`}>
                  <th className="py-2">Vendor</th>
                  <th className="py-2 text-right">Total Spend</th>
                </tr>
              </thead>
              <tbody>
                {topVendors.map((v) => (
                  <tr key={v.vendor} className={`border-b ${t.border} last:border-b-0`}>
                    <td className="py-2">{v.vendor}</td>
                    <td className="py-2 text-right font-mono">{formatINR(v.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className={`border rounded p-4 ${t.surface}`}>
          <h3 className="text-sm font-semibold mb-3">Year-on-Year (FY Apr–Mar)</h3>
          {yoy.length === 0 ? (
            <p className={`text-xs ${t.muted}`}>No financial year transactions recorded yet.</p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className={`border-b ${t.border} ${t.muted} text-left`}>
                  <th className="py-2">FY</th>
                  <th className="py-2 text-right">In</th>
                  <th className="py-2 text-right">Out</th>
                  <th className="py-2 text-right">Net</th>
                </tr>
              </thead>
              <tbody>
                {yoy.map((y) => (
                  <tr key={y.fy} className={`border-b ${t.border} last:border-b-0`}>
                    <td className="py-2">{y.fy}</td>
                    <td className="py-2 text-right font-mono">{formatINRCompact(y.income)}</td>
                    <td className="py-2 text-right font-mono">
                      {formatINRCompact(y.expenses + y.payroll)}
                    </td>
                    <td className="py-2 text-right font-mono">{formatINRCompact(y.net)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
