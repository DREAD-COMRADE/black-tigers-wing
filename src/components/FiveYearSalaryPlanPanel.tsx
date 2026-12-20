import { useMemo, useState } from 'react';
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
import { ReadOnlyField } from './ReadOnlyField';
import { useTheme } from './ThemeContext';
import { calculate5YearCompensationPlan } from '../calculations/payroll';
import { studioDb } from '../db/studioDb';
import type { Person, StudioSettings } from '../types/models';
import { exportCsvFile } from '../utils/csv';
import { formatINR, formatINRCompact, inrToPaise, paiseToInr } from '../utils/format';

interface FiveYearSalaryPlanPanelProps {
  people: Person[];
  settings: StudioSettings;
  onRefresh: () => void;
}

export function FiveYearSalaryPlanPanel({
  people,
  settings,
  onRefresh,
}: FiveYearSalaryPlanPanelProps) {
  const t = useTheme();
  const extras = settings.planExtras;

  const [editing, setEditing] = useState(false);
  const [incPct, setIncPct] = useState(String(extras.annualIncrementPercent));
  const [retPct, setRetPct] = useState(String(extras.defaultRetentionPercent));
  const [insInr, setInsInr] = useState(String(paiseToInr(extras.healthInsuranceAnnualPerPerson)));
  const [error, setError] = useState('');

  const plan = useMemo(
    () =>
      calculate5YearCompensationPlan({
        people,
        annualIncrementPercent: editing ? Number(incPct || 0) : extras.annualIncrementPercent,
        rates: settings.rates,
        healthInsuranceAnnualPerPerson: editing
          ? inrToPaise(Number(insInr || 0))
          : extras.healthInsuranceAnnualPerPerson,
        defaultRetentionPercent: editing ? Number(retPct || 0) : extras.defaultRetentionPercent,
      }),
    [people, settings.rates, extras, editing, incPct, insInr, retPct],
  );

  const chartData = useMemo(
    () =>
      plan.years.map((y) => ({
        name: y.label,
        cashSalary: paiseToInr(y.netCashSalaryIssuedAnnual),
        retentionPool: paiseToInr(y.retentionHeldAnnual),
        employerBenefits: paiseToInr(
          y.employerPfAnnual + y.gratuityAnnual + y.healthInsuranceAnnual,
        ),
      })),
    [plan],
  );

  async function handleSaveAssumptions(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await studioDb.updateSettings({
        planExtras: {
          ...extras,
          annualIncrementPercent: Math.max(0, Math.min(50, Number(incPct || 0))),
          defaultRetentionPercent: Math.max(0, Math.min(50, Number(retPct || 0))),
          healthInsuranceAnnualPerPerson: inrToPaise(Math.max(0, Number(insInr || 0))),
        },
      });
      setEditing(false);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save 5-year assumptions.');
    }
  }

  function handleExportCsv() {
    exportCsvFile(
      '5-year-salary-ctc-plan.csv',
      [
        'Year',
        'Headcount',
        'Annual Gross (INR)',
        'Monthly Avg Gross (INR)',
        'Net Salary Cash Issued (After Retention)',
        'Retention Pool (INR)',
        'Employer PF 13% (INR)',
        'Gratuity Provision (INR)',
        'Health Insurance (INR)',
        'Total CTC (INR)',
      ],
      plan.years.map((y) => [
        y.label,
        y.headcount,
        paiseToInr(y.grossAnnual),
        paiseToInr(y.grossMonthlyAvg),
        paiseToInr(y.netCashSalaryIssuedAnnual),
        paiseToInr(y.retentionHeldAnnual),
        paiseToInr(y.employerPfAnnual),
        paiseToInr(y.gratuityAnnual),
        paiseToInr(y.healthInsuranceAnnual),
        paiseToInr(y.totalCtcAnnual),
      ]),
    );
  }

  return (
    <div className="space-y-4">
      <div className={`border rounded p-4 ${t.surface} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold">5-Year Compensation & CTC Issuance Plan</h4>
            <p className={`text-xs ${t.muted}`}>
              Compounded annual salary escalation, statutory Employer PF (13% capped at ₹25,000 basic), Gratuity, Health Insurance, and 5% Retention Pool.
            </p>
          </div>
          <div className="flex gap-2">
            {!editing && (
              <button
                type="button"
                onClick={() => {
                  setIncPct(String(extras.annualIncrementPercent));
                  setRetPct(String(extras.defaultRetentionPercent));
                  setInsInr(String(paiseToInr(extras.healthInsuranceAnnualPerPerson)));
                  setEditing(true);
                }}
                className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
              >
                Edit Assumptions
              </button>
            )}
            <button
              type="button"
              onClick={handleExportCsv}
              className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
            >
              Export CSV
            </button>
          </div>
        </div>

        {editing ? (
          <form onSubmit={handleSaveAssumptions} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end text-xs">
            <div>
              <label className="block font-medium mb-1">Annual Salary Raise (% / yr)</label>
              <input
                type="number"
                min={0}
                max={50}
                step="0.5"
                value={incPct}
                onChange={(e) => setIncPct(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Health Insurance / Person / yr (₹)</label>
              <input
                type="number"
                min={0}
                value={insInr}
                onChange={(e) => setInsInr(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Default Retention Cut (%)</label>
              <input
                type="number"
                min={0}
                max={50}
                step="0.5"
                value={retPct}
                onChange={(e) => setRetPct(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className={`px-3 py-1.5 rounded ${t.btnSecondary} cursor-pointer`}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`px-3 py-1.5 rounded ${t.btnPrimary} cursor-pointer`}
              >
                Save
              </button>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <ReadOnlyField
              label="Annual Escalation"
              value={`${extras.annualIncrementPercent}% / yr`}
              mono
            />
            <ReadOnlyField
              label="Health Insurance"
              value={`${formatINR(extras.healthInsuranceAnnualPerPerson)} / person / yr`}
              mono
            />
            <ReadOnlyField
              label="5-Year Gross Pool"
              value={formatINRCompact(plan.totals.grossAnnual)}
              mono
            />
            <ReadOnlyField
              label="5-Year Total CTC"
              value={formatINRCompact(plan.totals.totalCtcAnnual)}
              mono
            />
          </div>
        )}
      </div>

      {error && <div className={`p-3 border rounded ${t.surface} text-xs underline`}>{error}</div>}

      <div className={`border rounded ${t.surface} overflow-x-auto`}>
        <table className="w-full text-xs">
          <thead>
            <tr className={t.tableHeader}>
              <th className="py-2.5 px-3 text-left">Year</th>
              <th className="py-2.5 px-3 text-right">Annual Gross</th>
              <th className="py-2.5 px-3 text-right">Monthly Avg</th>
              <th className="py-2.5 px-3 text-right">Annual Cash Salary (After Cut)</th>
              <th className="py-2.5 px-3 text-right">Retention Pool</th>
              <th className="py-2.5 px-3 text-right">Employer PF (13%)</th>
              <th className="py-2.5 px-3 text-right">Gratuity Prov.</th>
              <th className="py-2.5 px-3 text-right">Health Ins.</th>
              <th className="py-2.5 px-3 text-right">Total Studio CTC</th>
            </tr>
          </thead>
          <tbody>
            {plan.years.map((y) => (
              <tr key={y.yearNumber} className={`border-b ${t.border}`}>
                <td className="py-2.5 px-3 font-medium">
                  {y.label} <span className={t.muted}>({y.headcount})</span>
                </td>
                <td className="py-2.5 px-3 text-right font-mono">{formatINRCompact(y.grossAnnual)}</td>
                <td className="py-2.5 px-3 text-right font-mono">{formatINR(y.grossMonthlyAvg)}</td>
                <td className="py-2.5 px-3 text-right font-mono">
                  {formatINRCompact(y.netCashSalaryIssuedAnnual)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono">
                  {formatINR(y.retentionHeldAnnual)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono">
                  {formatINR(y.employerPfAnnual)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono">
                  {formatINR(y.gratuityAnnual)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono">
                  {formatINR(y.healthInsuranceAnnual)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono font-semibold">
                  {formatINR(y.totalCtcAnnual)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className={t.tableHeader}>
              <td className="py-2.5 px-3 font-semibold">5-Year Total</td>
              <td className="py-2.5 px-3 text-right font-mono font-semibold">
                {formatINRCompact(plan.totals.grossAnnual)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono">—</td>
              <td className="py-2.5 px-3 text-right font-mono font-semibold">
                {formatINRCompact(plan.totals.grossAnnual - plan.totals.retentionHeldAnnual)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono font-semibold">
                {formatINRCompact(plan.totals.retentionHeldAnnual)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono font-semibold">
                {formatINRCompact(plan.totals.employerPfAnnual)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono font-semibold">
                {formatINRCompact(plan.totals.gratuityAnnual)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono font-semibold">
                {formatINRCompact(plan.totals.healthInsuranceAnnual)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono font-semibold">
                {formatINRCompact(plan.totals.totalCtcAnnual)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className={`border rounded p-4 ${t.surface}`}>
        <h4 className="text-sm font-semibold mb-3">5-Year Money Issuance Breakdown</h4>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 10, right: 16, left: 8, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={t.dark ? '#27272a' : '#e4e4e7'} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: t.dark ? '#a1a1aa' : '#52525b' }} />
              <YAxis
                tickFormatter={(val) => formatINRCompact(inrToPaise(Number(val)))}
                tick={{ fontSize: 11, fill: t.dark ? '#a1a1aa' : '#52525b' }}
              />
              <Tooltip
                formatter={(value) => formatINR(inrToPaise(Number(value ?? 0)))}
                contentStyle={{
                  backgroundColor: t.dark ? '#09090b' : '#ffffff',
                  borderColor: t.dark ? '#3f3f46' : '#d4d4d8',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Bar
                dataKey="cashSalary"
                name="Salary Issued Monthly"
                stackId="a"
                fill={t.dark ? '#f4f4f5' : '#18181b'}
                isAnimationActive={false}
              />
              <Bar
                dataKey="retentionPool"
                name="Retention Pool (12m Lock)"
                stackId="a"
                fill={t.dark ? '#a1a1aa' : '#71717a'}
                isAnimationActive={false}
              />
              <Bar
                dataKey="employerBenefits"
                name="PF + Gratuity + Insurance"
                stackId="a"
                fill={t.dark ? '#52525b' : '#d4d4d8'}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
