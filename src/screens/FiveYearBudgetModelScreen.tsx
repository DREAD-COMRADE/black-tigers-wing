import { useEffect, useMemo, useState } from 'react';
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
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useTheme } from '../components/ThemeContext';
import {
  KNOWN_SPEC_ISSUES,
  OPEN_QUESTIONS_FOR_HUMAN,
  createDefaultBudgetAssumptions,
} from '../budgetModel/data/assumptions';
import {
  LOCKED_INCREMENT_POLICY_NOTES,
  ROLE_TO_HARDWARE_TIERS,
} from '../budgetModel/data/payroll';
import type { BudgetAssumptions } from '../budgetModel/data/types';
import { runBudgetModel } from '../budgetModel/engine/calculator';
import { downloadBudgetWorkbookXlsx } from '../budgetModel/export/xlsxExport';
import { activeDbName, isLeanWorkspace } from '../db/workspaces';
import type { Section5Allowance, Stage } from '../types/models';
import { formatINRCompact, inrToPaise } from '../utils/format';
import { reconcileFiveYearModelWithStages } from '../utils/stageReconciliation';
import { PDF_STAGE_ALLOCATIONS } from '../utils/studioPlan';
import { getUnlockedVault } from '../vault/runtimeVault';

function getStorageKey(): string {
  return `dcs.budgetModel.assumptions.v2:${activeDbName()}`;
}

const fmtRs = (val: number) => `₹${Math.round(val).toLocaleString('en-IN')}`;
const fmtCompactRs = (val: number) => formatINRCompact(inrToPaise(val));

function loadAssumptions(): BudgetAssumptions {
  try {
    const raw = localStorage.getItem(getStorageKey());
    if (!raw) return createDefaultBudgetAssumptions();
    return { ...createDefaultBudgetAssumptions(), ...JSON.parse(raw) };
  } catch {
    return createDefaultBudgetAssumptions();
  }
}

export interface FiveYearBudgetModelScreenProps {
  stages?: Stage[];
  section5Allowances?: Section5Allowance[];
}

export function FiveYearBudgetModelScreen({
  stages = [],
  section5Allowances,
}: FiveYearBudgetModelScreenProps = {}) {
  const t = useTheme();
  const [assumptions, setAssumptions] = useState<BudgetAssumptions>(loadAssumptions);
  const [subTab, setSubTab] = useState<
    'dashboard' | 'cashflow' | 'hardware' | 'payroll' | 'assumptions'
  >('dashboard');
  const [monthYearFilter, setMonthYearFilter] = useState<number>(1);
  const [confirmReset, setConfirmReset] = useState(false);

  // Quick forms for Section 13 Funding / Revenue tranches
  const [fundMonth, setFundMonth] = useState('1');
  const [fundAmt, setFundAmt] = useState('35000000');
  const [fundLabel, setFundLabel] = useState('Stage 1 Seed Tranche');

  const [revMonth, setRevMonth] = useState('49');
  const [revAmt, setRevAmt] = useState('5000000');
  const [revLabel, setRevLabel] = useState('Launch Revenue');

  useEffect(() => {
    try {
      localStorage.setItem(getStorageKey(), JSON.stringify(assumptions));
    } catch {
      // ignore storage quota errors
    }
  }, [assumptions]);

  const model = useMemo(() => runBudgetModel(assumptions), [assumptions]);
  const failedChecksCount = model.checks.filter((c) => !c.passed).length;

  const reconciliation = useMemo(() => {
    const effectiveAllowances =
      section5Allowances ?? getUnlockedVault()?.section5Allowances ?? [];
    const effectiveStages: Stage[] =
      stages.length > 0
        ? stages
        : PDF_STAGE_ALLOCATIONS.map((a) => ({
            id: a.id,
            created: '',
            updated: '',
            notes: a.notes,
            attachments: [],
            name: a.name,
            amount: a.targetAmount,
            startDate: null,
            endDate: null,
            gate: a.gate,
            status: 'planned',
          }));
    return reconcileFiveYearModelWithStages({
      model,
      stages: effectiveStages,
      section5Allowances: effectiveAllowances,
    });
  }, [model, stages, section5Allowances]);

  const cashChartData = useMemo(
    () =>
      model.months.map((m) => ({
        month: `M${m.month}`,
        closingCash: m.closingCash,
        reserveFloor: model.minimumCashThresholdInr,
      })),
    [model.months, model.minimumCashThresholdInr],
  );

  const badgeLocked = (
    <span className={`px-1.5 py-0.5 text-[10px] rounded uppercase tracking-wide ${t.badgeStrong}`}>
      LOCKED
    </span>
  );
  const badgeEstimate = (label = 'ESTIMATE') => (
    <span className={`px-1.5 py-0.5 text-[10px] rounded uppercase tracking-wide ${t.badge}`}>
      {label}
    </span>
  );

  return (
    <div className="space-y-4">
      {/* Persistent Scenario & Export Control Bar */}
      <div className={`border rounded p-4 ${t.surface} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">
              5-Year Budget &amp; 60-Month Runway Engine ({isLeanWorkspace() ? 'Lean Plan' : 'Main Plan'} — {model.y1Roles.length} Seats)
            </h3>
            <p className={`text-xs ${t.muted}`}>
              Sections 4–6 manifest &amp; payroll are {badgeLocked}; Section 7 assumptions are editable {badgeEstimate('PLACEHOLDER')}.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
            >
              Reset Placeholders
            </button>
            <button
              type="button"
              onClick={() => downloadBudgetWorkbookXlsx(assumptions, model)}
              className={`px-3 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
            >
              Export 9-Sheet XLSX
            </button>
          </div>
        </div>

        {/* Scenario Toggles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs pt-2 border-t border-current/10">
          <div>
            <label className={`block text-[11px] mb-1 ${t.muted}`}>Increment Plan</label>
            <select
              value={assumptions.incrementScenario}
              onChange={(e) =>
                setAssumptions({
                  ...assumptions,
                  incrementScenario: e.target.value as BudgetAssumptions['incrementScenario'],
                })
              }
              className={`w-full px-2.5 py-1.5 rounded ${t.input}`}
            >
              <option value="baseline_9_8_7_7">Baseline (+9% / +8% / +7% / +7%)</option>
              <option value="flat_0">0% Fixed (No Auto Raises)</option>
              <option value="flat_15">Comparison (+15% / yr flat)</option>
            </select>
          </div>

          <div>
            <label className={`block text-[11px] mb-1 ${t.muted}`}>Hardware Y2–Y5</label>
            <select
              value={assumptions.hardwareScenario}
              onChange={(e) =>
                setAssumptions({
                  ...assumptions,
                  hardwareScenario: e.target.value as BudgetAssumptions['hardwareScenario'],
                })
              }
              className={`w-full px-2.5 py-1.5 rounded ${t.input}`}
            >
              <option value="manifest_baseline">Manifest Baseline (₹0 Y2–Y5)</option>
              <option value="prudent">Prudent ({assumptions.prudentHardwareReservePct}%/yr + Y4 UPS)</option>
            </select>
          </div>

          <div>
            <label className={`block text-[11px] mb-1 ${t.muted}`}>Statutory Bonus Basis</label>
            <select
              value={assumptions.statutoryBonusBasis}
              onChange={(e) =>
                setAssumptions({
                  ...assumptions,
                  statutoryBonusBasis: e.target.value as BudgetAssumptions['statutoryBonusBasis'],
                })
              }
              className={`w-full px-2.5 py-1.5 rounded ${t.input}`}
            >
              <option value="actual_basic">Actual Basic</option>
              <option value="statutory_ceiling">Statutory ₹7k Ceiling</option>
            </select>
          </div>

          <div>
            <label className={`block text-[11px] mb-1 ${t.muted}`}>PF Wage Cap (₹/mo)</label>
            <input
              type="number"
              min={0}
              value={assumptions.pfWageCapInr}
              onChange={(e) =>
                setAssumptions({
                  ...assumptions,
                  pfWageCapInr: Math.max(0, Number(e.target.value || 0)),
                })
              }
              className={`w-full px-2.5 py-1.5 rounded ${t.input}`}
            />
          </div>

          <div className="flex flex-col justify-end pb-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={assumptions.directorStepUpEnabled}
                onChange={(e) =>
                  setAssumptions({
                    ...assumptions,
                    directorStepUpEnabled: e.target.checked,
                  })
                }
              />
              <span>
                Director Step-Up (M{assumptions.directorStepUpFromMonth}: {fmtCompactRs(assumptions.directorStepUpMonthlyGrossInr)}/mo)
              </span>
            </label>
          </div>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['dashboard', `Dashboard & Checks (${model.checks.length - failedChecksCount}/${model.checks.length})`],
            ['cashflow', 'Annual, 60-Month & GST/Dep'],
            ['hardware', 'Hardware Manifest (52 Lines)'],
            ['payroll', 'Payroll (13 Roles) & Policy'],
            ['assumptions', `Assumptions, Issues (12) & Questions (6)`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setSubTab(k)}
            className={`px-3 py-1.5 text-xs rounded cursor-pointer ${
              subTab === k ? t.tabActive : t.tabInactive
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === 'dashboard' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className={t.card}>
              <div className="flex items-center justify-between gap-1">
                <p className={`text-[11px] uppercase ${t.muted}`}>Runway Headline</p>
                {badgeEstimate()}
              </div>
              <p className="text-base font-semibold mt-1">{model.runwayHeadline}</p>
              <p className={`text-[11px] mt-0.5 ${t.muted}`}>
                Reserve ({assumptions.minimumCashReserveMonths}m = {fmtCompactRs(model.minimumCashThresholdInr)}):{' '}
                {model.firstReserveBreachMonth ? `Breached M${model.firstReserveBreachMonth}` : 'Held 60m'}
              </p>
            </div>

            <div className={t.card}>
              <div className="flex items-center justify-between gap-1">
                <p className={`text-[11px] uppercase ${t.muted}`}>Y1 Peak Cash Needed</p>
                {badgeEstimate()}
              </div>
              <p className="text-xl font-semibold font-mono mt-1">
                {fmtCompactRs(model.peakY1CashNeededInr)}
              </p>
              <p className={`text-[11px] mt-0.5 ${t.muted}`}>
                {fmtRs(model.peakY1CashNeededInr)} (opening {fmtCompactRs(assumptions.openingCashInr)})
              </p>
            </div>

            <div className={t.card}>
              <div className="flex items-center justify-between gap-1">
                <p className={`text-[11px] uppercase ${t.muted}`}>Day-1 Capex Inc-GST</p>
                {badgeLocked}
              </div>
              <p className="text-xl font-semibold font-mono mt-1">
                {fmtRs(model.manifestGrandTotalIncGst)}
              </p>
              <p className={`text-[11px] mt-0.5 ${t.muted}`}>
                Ex-GST {fmtRs(model.manifestGrandTotalExGst)} · GST {fmtRs(model.manifestGrandTotalGst)}
              </p>
            </div>

            <div className={t.card}>
              <div className="flex items-center justify-between gap-1">
                <p className={`text-[11px] uppercase ${t.muted}`}>Year-1 People Cost</p>
                {badgeLocked}
              </div>
              <p className="text-xl font-semibold font-mono mt-1">
                {fmtRs(model.y1TotalPeopleCost)}
              </p>
              <p className={`text-[11px] mt-0.5 ${t.muted}`}>
                CTC {fmtRs(model.y1AnnualCtcTotal)} + Ret/Mil/Stat Bonuses
              </p>
            </div>

            <div className={t.card}>
              <div className="flex items-center justify-between gap-1">
                <p className={`text-[11px] uppercase ${t.muted}`}>5-Yr Gross Scenario Gap</p>
                {badgeLocked}
              </div>
              <p className="text-xl font-semibold font-mono mt-1">
                +{fmtCompactRs(model.fiveYearFlat15Gross - model.fiveYearBaselineGross)}
              </p>
              <p className={`text-[11px] mt-0.5 ${t.muted}`}>
                Flat 15% vs 9/8/7/7% ({fmtCompactRs(model.year5GrossGapFlat15MinusBaseline)} in Y5 alone)
              </p>
            </div>
          </div>

          <div className={`border rounded p-4 ${t.surface} space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold">
                  Stage Target Reconciliation (Model + Section 5 Allowances vs. Target)
                </h4>
                <p className={`text-xs ${t.muted}`}>
                  Matches the Funding Plan screen directly so stage targets and 5-year model numbers always reconcile.
                </p>
              </div>
              <span className={`px-2 py-0.5 text-[11px] font-mono ${reconciliation.fitsTarget ? t.badgeSuccess : t.badgeStrong}`}>
                {reconciliation.fitsTarget
                  ? 'Fits Stage Target'
                  : `Over Target by ${fmtCompactRs(reconciliation.totalVarianceInr)}`}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className={t.tableHeader}>
                    <th className="py-2 px-2 text-left">Stage</th>
                    <th className="py-2 px-2 text-right">5Y Model Outflow</th>
                    <th className="py-2 px-2 text-right">Sec 5 Allowances</th>
                    <th className="py-2 px-2 text-right">Combined Total</th>
                    <th className="py-2 px-2 text-right">Stage Target</th>
                    <th className="py-2 px-2 text-right">Variance</th>
                  </tr>
                </thead>
                <tbody>
                  {reconciliation.rows.map((r) => (
                    <tr key={r.stageId} className={`border-b ${t.border}`}>
                      <td className="py-1.5 px-2 font-medium">
                        {r.stageName} <span className={`font-normal ${t.muted}`}>({r.window})</span>
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono">{fmtCompactRs(r.modelBurnInr)}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{fmtCompactRs(r.allowancesInr)}</td>
                      <td className="py-1.5 px-2 text-right font-mono font-semibold">{fmtCompactRs(r.modelPlusAllowancesInr)}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{fmtCompactRs(r.stageTargetInr)}</td>
                      <td className={`py-1.5 px-2 text-right font-mono font-semibold ${r.fitsTarget ? t.textSuccess : ''}`}>
                        {r.varianceInr > 0 ? '+' : ''}
                        {fmtCompactRs(r.varianceInr)}
                      </td>
                    </tr>
                  ))}
                  <tr className={`font-semibold border-t ${t.border}`}>
                    <td className="py-2 px-2">Total</td>
                    <td className="py-2 px-2 text-right font-mono">{fmtCompactRs(reconciliation.totalModelBurnInr)}</td>
                    <td className="py-2 px-2 text-right font-mono">{fmtCompactRs(reconciliation.totalAllowancesInr)}</td>
                    <td className="py-2 px-2 text-right font-mono">{fmtCompactRs(reconciliation.totalModelPlusAllowancesInr)}</td>
                    <td className="py-2 px-2 text-right font-mono">{fmtCompactRs(reconciliation.totalStageTargetInr)}</td>
                    <td className={`py-2 px-2 text-right font-mono ${reconciliation.fitsTarget ? t.textSuccess : ''}`}>
                      {reconciliation.totalVarianceInr > 0 ? '+' : ''}
                      {fmtCompactRs(reconciliation.totalVarianceInr)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className={`border rounded p-4 ${t.surface}`}>
            <h4 className="text-sm font-semibold mb-3">
              60-Month Cumulative Closing Cash Trajectory {badgeEstimate()}
            </h4>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={cashChartData} margin={{ top: 8, right: 16, left: 10, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={t.chartGrid} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: t.chartAxis }} interval={5} />
                  <YAxis
                    tickFormatter={(v) => fmtCompactRs(Number(v))}
                    tick={{ fontSize: 11, fill: t.chartAxis }}
                  />
                  <Tooltip
                    formatter={(val) => fmtRs(Number(val ?? 0))}
                    contentStyle={{
                      backgroundColor: t.dark ? '#09090b' : '#ffffff',
                      borderColor: t.dark ? '#3f3f46' : '#d4d4d8',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Line
                    type="monotone"
                    dataKey="closingCash"
                    name="Closing Cash (INR)"
                    stroke={t.chartPrimary}
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="reserveFloor"
                    name="Minimum Cash Reserve Floor"
                    stroke={t.chartSecondary}
                    strokeDasharray="4 4"
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Section 11 Checks Table */}
          <div className={`border rounded ${t.surface} overflow-x-auto`}>
            <div className={`px-4 py-3 border-b ${t.border} flex items-center justify-between`}>
              <h4 className="text-sm font-semibold">Section 11 Automated Model Checks (1–17)</h4>
              <span className={`px-2 py-0.5 text-xs rounded ${t.badgeStrong}`}>
                {failedChecksCount === 0 ? 'ALL 17 PASS' : `${failedChecksCount} FAIL`}
              </span>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className={t.tableHeader}>
                  <th className="py-2 px-3 text-left">#</th>
                  <th className="py-2 px-3 text-left">Check</th>
                  <th className="py-2 px-3 text-right">Expected</th>
                  <th className="py-2 px-3 text-right">Actual</th>
                  <th className="py-2 px-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody>
                {model.checks.map((c) => (
                  <tr key={c.id} className={`border-b ${t.border} last:border-b-0`}>
                    <td className="py-2 px-3 font-mono">{c.id}</td>
                    <td className="py-2 px-3">{c.label}</td>
                    <td className="py-2 px-3 text-right font-mono">{c.expected}</td>
                    <td className="py-2 px-3 text-right font-mono">{c.actual}</td>
                    <td className="py-2 px-3 text-right">
                      <span className={`px-2 py-0.5 rounded ${c.passed ? t.badge : t.badgeStrong}`}>
                        {c.passed ? 'PASS' : 'FAIL'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'cashflow' && (
        <div className="space-y-4">
          {/* Annual Summary */}
          <div className={`border rounded ${t.surface} overflow-x-auto`}>
            <div className={`px-4 py-3 border-b ${t.border} flex items-center justify-between`}>
              <h4 className="text-sm font-semibold">Annual Summary (Years 1–5) {badgeEstimate()}</h4>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className={t.tableHeader}>
                  <th className="py-2 px-3 text-left">Year</th>
                  <th className="py-2 px-3 text-right">People Cost</th>
                  <th className="py-2 px-3 text-right">Running + 10%</th>
                  <th className="py-2 px-3 text-right">Capex / Reserve</th>
                  <th className="py-2 px-3 text-right">One-Time</th>
                  <th className="py-2 px-3 text-right">WDV Dep.</th>
                  <th className="py-2 px-3 text-right">Funding + Rev</th>
                  <th className="py-2 px-3 text-right">Annual Burn</th>
                  <th className="py-2 px-3 text-right">Ending Cash</th>
                </tr>
              </thead>
              <tbody>
                {model.annuals.map((a) => (
                  <tr key={a.year} className={`border-b ${t.border} last:border-b-0`}>
                    <td className="py-2 px-3 font-medium">Year {a.year}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtCompactRs(a.totalPeopleCost)}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtCompactRs(a.runningCostsAndContingency)}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtCompactRs(a.hardwareCapexAndReserve)}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtCompactRs(a.oneTimeNonCapexCosts)}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtCompactRs(a.totalDepreciation)}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtCompactRs(a.fundingIn + a.revenueIn)}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtCompactRs(a.annualBurn)}</td>
                    <td className="py-2 px-3 text-right font-mono font-semibold">{fmtCompactRs(a.endingCash)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* 60-Month Table filtered by Year */}
          <div className={`border rounded ${t.surface} overflow-x-auto`}>
            <div className={`px-4 py-3 border-b ${t.border} flex flex-wrap items-center justify-between gap-2`}>
              <h4 className="text-sm font-semibold">Monthly Cash-Flow Ledger (60-Month Model)</h4>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((y) => (
                  <button
                    key={y}
                    type="button"
                    onClick={() => setMonthYearFilter(y)}
                    className={`px-2.5 py-1 text-xs rounded cursor-pointer ${
                      monthYearFilter === y ? t.tabActive : t.tabInactive
                    }`}
                  >
                    Year {y}
                  </button>
                ))}
              </div>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className={t.tableHeader}>
                  <th className="py-2 px-3 text-left">Month</th>
                  <th className="py-2 px-3 text-right">Inflows</th>
                  <th className="py-2 px-3 text-right">Capex + 1-Time</th>
                  <th className="py-2 px-3 text-right">Payroll + Bonus</th>
                  <th className="py-2 px-3 text-right">Running + Cont.</th>
                  <th className="py-2 px-3 text-right">Tax / Res.</th>
                  <th className="py-2 px-3 text-right">Net Flow</th>
                  <th className="py-2 px-3 text-right">Closing Cash</th>
                  <th className="py-2 px-3 text-right">ITC C/F</th>
                </tr>
              </thead>
              <tbody>
                {model.months
                  .filter((m) => m.year === monthYearFilter)
                  .map((m) => (
                    <tr key={m.month} className={`border-b ${t.border} last:border-b-0`}>
                      <td className="py-2 px-3 font-mono font-medium">M{m.month}</td>
                      <td className="py-2 px-3 text-right font-mono">{fmtRs(m.totalInflows)}</td>
                      <td className="py-2 px-3 text-right font-mono">{fmtRs(m.hardwareCapexOut + m.oneTimeOut)}</td>
                      <td className="py-2 px-3 text-right font-mono">{fmtRs(m.payrollOut + m.bonusesOut)}</td>
                      <td className="py-2 px-3 text-right font-mono">{fmtRs(m.runningCostsOut + m.contingencyOut)}</td>
                      <td className="py-2 px-3 text-right font-mono">{fmtRs(m.prudentHardwareOut + m.corporateTaxOut)}</td>
                      <td className="py-2 px-3 text-right font-mono">{fmtRs(m.netCashFlow)}</td>
                      <td className="py-2 px-3 text-right font-mono font-semibold">{fmtRs(m.closingCash)}</td>
                      <td className="py-2 px-3 text-right font-mono">{fmtRs(m.itcBalanceCarryForward)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* GST-ITC Ledger */}
            <div className={`border rounded ${t.surface} overflow-x-auto`}>
              <div className={`px-4 py-3 border-b ${t.border}`}>
                <h4 className="text-sm font-semibold">GST &amp; Input Tax Credit (ITC) Ledger</h4>
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className={t.tableHeader}>
                    <th className="py-2 px-3 text-left">Year</th>
                    <th className="py-2 px-3 text-right">GST Paid</th>
                    <th className="py-2 px-3 text-right">ITC Added</th>
                    <th className="py-2 px-3 text-right">ITC Closing C/F</th>
                  </tr>
                </thead>
                <tbody>
                  {model.gstLedger.map((g) => (
                    <tr key={g.year} className={`border-b ${t.border} last:border-b-0`}>
                      <td className="py-2 px-3">Year {g.year}</td>
                      <td className="py-2 px-3 text-right font-mono">{fmtRs(g.gstPaidCapex + g.gstPaidOpex)}</td>
                      <td className="py-2 px-3 text-right font-mono">{fmtRs(g.itcEligibleAdded)}</td>
                      <td className="py-2 px-3 text-right font-mono font-semibold">{fmtRs(g.itcCarryForwardClosing)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* WDV Depreciation Schedule */}
            <div className={`border rounded ${t.surface} overflow-x-auto`}>
              <div className={`px-4 py-3 border-b ${t.border}`}>
                <h4 className="text-sm font-semibold">Income Tax WDV Depreciation (Year 1 Half-Rate {assumptions.halfRateDepreciationYear1 ? 'ON' : 'OFF'})</h4>
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className={t.tableHeader}>
                    <th className="py-2 px-3 text-left">Year · Block</th>
                    <th className="py-2 px-3 text-right">Open + Add</th>
                    <th className="py-2 px-3 text-right">Dep.</th>
                    <th className="py-2 px-3 text-right">Close WDV</th>
                  </tr>
                </thead>
                <tbody>
                  {model.depreciationSchedule
                    .filter((d) => d.year === 1 || d.year === 5)
                    .map((d) => (
                      <tr key={`${d.year}_${d.block}`} className={`border-b ${t.border} last:border-b-0`}>
                        <td className="py-2 px-3">Y{d.year} · {d.blockLabel}</td>
                        <td className="py-2 px-3 text-right font-mono">{fmtRs(d.openingWdv + d.additions)}</td>
                        <td className="py-2 px-3 text-right font-mono">{fmtRs(d.depreciation)}</td>
                        <td className="py-2 px-3 text-right font-mono">{fmtRs(d.closingWdv)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'hardware' && (
        <div className="space-y-4">
          {/* Category Reconciliation */}
          <div className={`border rounded ${t.surface} overflow-x-auto`}>
            <div className={`px-4 py-3 border-b ${t.border} flex items-center justify-between`}>
              <h4 className="text-sm font-semibold">Category 1–8 Totals &amp; Reconciliation {badgeLocked}</h4>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className={t.tableHeader}>
                  <th className="py-2 px-3 text-left">Category</th>
                  <th className="py-2 px-3 text-right">Lines</th>
                  <th className="py-2 px-3 text-right">Ex-GST Total</th>
                  <th className="py-2 px-3 text-right">GST</th>
                  <th className="py-2 px-3 text-right">Inc-GST Total</th>
                  <th className="py-2 px-3 text-right">Variance vs Locked</th>
                </tr>
              </thead>
              <tbody>
                {model.categories.map((c) => (
                  <tr key={c.categoryNo} className={`border-b ${t.border}`}>
                    <td className="py-2 px-3 font-medium">
                      {c.categoryNo}. {c.name}
                    </td>
                    <td className="py-2 px-3 text-right font-mono">{c.lineCount}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtRs(c.exGstTotal)}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtRs(c.gstTotal)}</td>
                    <td className="py-2 px-3 text-right font-mono font-semibold">{fmtRs(c.incGstTotal)}</td>
                    <td className="py-2 px-3 text-right font-mono">
                      {c.varianceExGst === 0 ? '₹0 (Exact)' : fmtRs(c.varianceExGst)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className={t.tableHeader}>
                  <td className="py-2 px-3 font-semibold" colSpan={2}>Grand Total (52 Lines)</td>
                  <td className="py-2 px-3 text-right font-mono font-semibold">{fmtRs(model.manifestGrandTotalExGst)}</td>
                  <td className="py-2 px-3 text-right font-mono font-semibold">{fmtRs(model.manifestGrandTotalGst)}</td>
                  <td className="py-2 px-3 text-right font-mono font-semibold">{fmtRs(model.manifestGrandTotalIncGst)}</td>
                  <td className="py-2 px-3 text-right font-mono">Reconciled</td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Role-to-Hardware Tiers */}
          <div className={`border rounded ${t.surface} overflow-x-auto`}>
            <div className={`px-4 py-3 border-b ${t.border}`}>
              <h4 className="text-sm font-semibold">Role-to-Hardware Workstation Tiers {badgeLocked}</h4>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className={t.tableHeader}>
                  <th className="py-2 px-3 text-left">Tier</th>
                  <th className="py-2 px-3 text-right">Seats</th>
                  <th className="py-2 px-3 text-left">Roles</th>
                  <th className="py-2 px-3 text-left">GPU / CPU / RAM / Storage</th>
                </tr>
              </thead>
              <tbody>
                {ROLE_TO_HARDWARE_TIERS.map((tier) => (
                  <tr key={tier.tier} className={`border-b ${t.border} last:border-b-0`}>
                    <td className="py-2 px-3 font-medium">{tier.tier}</td>
                    <td className="py-2 px-3 text-right font-mono">{tier.seats}</td>
                    <td className="py-2 px-3">{tier.roles}</td>
                    <td className={`py-2 px-3 ${t.muted}`}>{tier.gpu} · {tier.cpuRam} · {tier.storage}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* All 52 Lines */}
          <div className={`border rounded ${t.surface} overflow-x-auto`}>
            <div className={`px-4 py-3 border-b ${t.border}`}>
              <h4 className="text-sm font-semibold">52 Locked Manifest Line Items</h4>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className={t.tableHeader}>
                  <th className="py-2 px-3 text-left">#</th>
                  <th className="py-2 px-3 text-left">Item &amp; Issue Flag</th>
                  <th className="py-2 px-3 text-right">Qty</th>
                  <th className="py-2 px-3 text-right">Ex-GST Unit</th>
                  <th className="py-2 px-3 text-right">Ex-GST Total</th>
                  <th className="py-2 px-3 text-right">Inc-GST Total</th>
                </tr>
              </thead>
              <tbody>
                {model.manifestLines.map((l) => (
                  <tr key={l.lineNo} className={`border-b ${t.border} last:border-b-0`}>
                    <td className="py-2 px-3 font-mono">{l.lineNo}</td>
                    <td className="py-2 px-3">
                      <p className="font-medium">
                        {l.item} {badgeLocked}
                      </p>
                      <p className={`text-[11px] ${t.muted}`}>
                        Cat {l.categoryNo}: {l.categoryName}
                        {l.issueFlag && (
                          <span className="ml-2 font-semibold underline">{l.issueFlag}</span>
                        )}
                      </p>
                    </td>
                    <td className="py-2 px-3 text-right font-mono">{l.qty}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtRs(l.exGstUnitInr)}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtRs(l.computedExGstTotal)}</td>
                    <td className="py-2 px-3 text-right font-mono font-semibold">{fmtRs(l.computedIncGstTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'payroll' && (
        <div className="space-y-4">
          <div className={`border rounded ${t.surface} overflow-x-auto`}>
            <div className={`px-4 py-3 border-b ${t.border} flex items-center justify-between`}>
              <h4 className="text-sm font-semibold">13 Locked Roles — Monthly &amp; Annual CTC {badgeLocked}</h4>
              <span className="text-xs font-mono">Total Y1 People Cost: {fmtRs(model.y1TotalPeopleCost)}</span>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className={t.tableHeader}>
                  <th className="py-2 px-3 text-left">Role</th>
                  <th className="py-2 px-3 text-right">Gross</th>
                  <th className="py-2 px-3 text-right">Basic (50%)</th>
                  <th className="py-2 px-3 text-right">HRA</th>
                  <th className="py-2 px-3 text-right">On-Cost/mo</th>
                  <th className="py-2 px-3 text-right">Annual CTC</th>
                  <th className="py-2 px-3 text-right">Stat. Bonus Elig.</th>
                </tr>
              </thead>
              <tbody>
                {model.y1Roles.map((r) => (
                  <tr key={r.id} className={`border-b ${t.border}`}>
                    <td className="py-2 px-3 font-medium">
                      {r.role} {r.isDirector && badgeLocked}
                    </td>
                    <td className="py-2 px-3 text-right font-mono">{fmtRs(r.monthlyGross)}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtRs(r.basic)}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtRs(r.hra)}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtRs(r.employerOnCostRounded)}</td>
                    <td className="py-2 px-3 text-right font-mono font-semibold">{fmtRs(r.annualCtc)}</td>
                    <td className="py-2 px-3 text-right">
                      {r.statutoryBonusEligible ? fmtRs(r.annualStatutoryBonus) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className={t.tableHeader}>
                  <td className="py-2 px-3 font-semibold">Totals (13 Seats)</td>
                  <td className="py-2 px-3 text-right font-mono font-semibold">{fmtRs(model.y1MonthlyGrossTotal)}</td>
                  <td className="py-2 px-3" colSpan={2} />
                  <td className="py-2 px-3 text-right font-mono font-semibold">{fmtRs(model.y1MonthlyOnCostTotal)}</td>
                  <td className="py-2 px-3 text-right font-mono font-semibold">{fmtRs(model.y1AnnualCtcTotal)}</td>
                  <td className="py-2 px-3 text-right font-mono font-semibold">{fmtRs(model.y1StatutoryBonus)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className={`border rounded p-4 ${t.surface} space-y-2`}>
            <h4 className="text-sm font-semibold">Section 6 Increment Policy Notes {badgeLocked}</h4>
            <ul className={`list-disc pl-5 text-xs space-y-1 ${t.muted}`}>
              {LOCKED_INCREMENT_POLICY_NOTES.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {subTab === 'assumptions' && (
        <div className="space-y-4">
          {/* Section 13 Open Questions + Quick Funding/Revenue Inputs */}
          <div className={`border rounded p-4 ${t.surface} space-y-4`}>
            <div>
              <h4 className="text-sm font-semibold">Section 13 Open Inputs Required From You {badgeEstimate('TBD')}</h4>
              <p className={`text-xs ${t.muted}`}>Edits immediately recalculate all 60 months &amp; XLSX exports.</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Opening Cash (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={assumptions.openingCashInr}
                  onChange={(e) => setAssumptions({ ...assumptions, openingCashInr: Number(e.target.value || 0) })}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Minimum Cash Reserve (Months)</label>
                <input
                  type="number"
                  min={0}
                  max={12}
                  value={assumptions.minimumCashReserveMonths}
                  onChange={(e) => setAssumptions({ ...assumptions, minimumCashReserveMonths: Number(e.target.value || 3) })}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Rent Deposit (Months)</label>
                <input
                  type="number"
                  min={0}
                  max={12}
                  value={assumptions.rentDepositMonths}
                  onChange={(e) => setAssumptions({ ...assumptions, rentDepositMonths: Number(e.target.value || 0) })}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Eligible Manifest ITC Share (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={assumptions.itcEligibleCapexShareInr}
                  onChange={(e) => setAssumptions({ ...assumptions, itcEligibleCapexShareInr: Number(e.target.value || 0) })}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
            </div>

            {/* Funding Tranches & Revenue */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-current/10 text-xs">
              <div className="space-y-2">
                <p className="font-semibold">Funding Tranches ({assumptions.fundingEvents.length})</p>
                <div className="flex gap-2">
                  <input type="number" min={1} max={60} value={fundMonth} onChange={(e) => setFundMonth(e.target.value)} className={`w-16 px-2 py-1 rounded ${t.input}`} placeholder="M#" />
                  <input type="number" min={0} value={fundAmt} onChange={(e) => setFundAmt(e.target.value)} className={`w-32 px-2 py-1 rounded ${t.input}`} placeholder="INR" />
                  <input type="text" value={fundLabel} onChange={(e) => setFundLabel(e.target.value)} className={`flex-1 px-2 py-1 rounded ${t.input}`} placeholder="Label" />
                  <button
                    type="button"
                    onClick={() =>
                      setAssumptions({
                        ...assumptions,
                        fundingEvents: [
                          ...assumptions.fundingEvents,
                          {
                            id: `f_${Date.now()}`,
                            month: Math.max(1, Math.min(60, Number(fundMonth || 1))),
                            amountInr: Number(fundAmt || 0),
                            type: 'tranche',
                            label: fundLabel.trim() || 'Funding Tranche',
                          },
                        ],
                      })
                    }
                    className={`px-2.5 py-1 rounded ${t.btnPrimary} cursor-pointer`}
                  >
                    + Add
                  </button>
                </div>
                {assumptions.fundingEvents.map((f) => (
                  <div key={f.id} className="flex justify-between items-center py-1 border-b border-current/10">
                    <span>M{f.month} · {f.label}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono">{fmtRs(f.amountInr)}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setAssumptions({
                            ...assumptions,
                            fundingEvents: assumptions.fundingEvents.filter((x) => x.id !== f.id),
                          })
                        }
                        className="underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <p className="font-semibold">Revenue Lines ({assumptions.revenueLines.length})</p>
                <div className="flex gap-2">
                  <input type="number" min={1} max={60} value={revMonth} onChange={(e) => setRevMonth(e.target.value)} className={`w-16 px-2 py-1 rounded ${t.input}`} placeholder="M#" />
                  <input type="number" min={0} value={revAmt} onChange={(e) => setRevAmt(e.target.value)} className={`w-32 px-2 py-1 rounded ${t.input}`} placeholder="INR" />
                  <input type="text" value={revLabel} onChange={(e) => setRevLabel(e.target.value)} className={`flex-1 px-2 py-1 rounded ${t.input}`} placeholder="Label" />
                  <button
                    type="button"
                    onClick={() =>
                      setAssumptions({
                        ...assumptions,
                        revenueLines: [
                          ...assumptions.revenueLines,
                          {
                            id: `r_${Date.now()}`,
                            month: Math.max(1, Math.min(60, Number(revMonth || 1))),
                            amountInr: Number(revAmt || 0),
                            label: revLabel.trim() || 'Revenue',
                          },
                        ],
                      })
                    }
                    className={`px-2.5 py-1 rounded ${t.btnPrimary} cursor-pointer`}
                  >
                    + Add
                  </button>
                </div>
                {assumptions.revenueLines.map((r) => (
                  <div key={r.id} className="flex justify-between items-center py-1 border-b border-current/10">
                    <span>M{r.month} · {r.label}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono">{fmtRs(r.amountInr)}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setAssumptions({
                            ...assumptions,
                            revenueLines: assumptions.revenueLines.filter((x) => x.id !== r.id),
                          })
                        }
                        className="underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className={`p-3 rounded border ${t.surfaceMuted} text-xs space-y-1`}>
              <p className="font-semibold">Open Questions Checklist (Section 13)</p>
              {OPEN_QUESTIONS_FOR_HUMAN.map((q) => (
                <p key={q.id}>
                  <strong>{q.id}. {q.topic}:</strong> {q.question}
                </p>
              ))}
            </div>
          </div>

          {/* Section 7.2 Editable Running Costs */}
          <div className={`border rounded ${t.surface} overflow-x-auto`}>
            <div className={`px-4 py-3 border-b ${t.border} flex items-center justify-between`}>
              <h4 className="text-sm font-semibold">Section 7.2 Monthly Running Costs (Editable) {badgeEstimate('PLACEHOLDER')}</h4>
              <span className="text-xs font-mono">
                Total Monthly Ex-GST (+{assumptions.contingencyPct}% Contingency): {fmtRs(model.monthlyRunningTotalExGst)}/mo
              </span>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className={t.tableHeader}>
                  <th className="py-2 px-3 text-left">Line Item</th>
                  <th className="py-2 px-3 text-left">Basis / Note</th>
                  <th className="py-2 px-3 text-left">Status</th>
                  <th className="py-2 px-3 text-right">Monthly ₹ (Editable)</th>
                </tr>
              </thead>
              <tbody>
                {assumptions.runningCosts.map((rc) => (
                  <tr key={rc.id} className={`border-b ${t.border} last:border-b-0`}>
                    <td className="py-2 px-3 font-medium">
                      {rc.label}
                      {rc.perArtSeat && ` (x${assumptions.artSeatCount} art seats)`}
                    </td>
                    <td className={`py-2 px-3 ${t.muted}`}>{rc.note}</td>
                    <td className="py-2 px-3">{badgeEstimate(rc.source)}</td>
                    <td className="py-2 px-3 text-right">
                      <input
                        type="number"
                        min={0}
                        value={rc.amountMonthlyInr}
                        onChange={(e) => {
                          const nextVal = Math.max(0, Number(e.target.value || 0));
                          setAssumptions({
                            ...assumptions,
                            runningCosts: assumptions.runningCosts.map((x) =>
                              x.id === rc.id ? { ...x, amountMonthlyInr: nextVal } : x,
                            ),
                          });
                        }}
                        className={`w-28 px-2 py-1 text-right font-mono rounded ${t.input}`}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Section 12 Known Source Issues */}
          <div className={`border rounded ${t.surface} overflow-x-auto`}>
            <div className={`px-4 py-3 border-b ${t.border}`}>
              <h4 className="text-sm font-semibold">Section 12 Known Source Data Issues (Surfaced, Not Silently Altered)</h4>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className={t.tableHeader}>
                  <th className="py-2 px-3 text-left">#</th>
                  <th className="py-2 px-3 text-left">Line</th>
                  <th className="py-2 px-3 text-left">Issue</th>
                  <th className="py-2 px-3 text-left">Suggested Handling</th>
                </tr>
              </thead>
              <tbody>
                {KNOWN_SPEC_ISSUES.map((issue) => (
                  <tr key={issue.id} className={`border-b ${t.border} last:border-b-0`}>
                    <td className="py-2 px-3 font-mono">{issue.id}</td>
                    <td className="py-2 px-3 whitespace-nowrap font-medium">{issue.lineRef}</td>
                    <td className="py-2 px-3">{issue.issue}</td>
                    <td className={`py-2 px-3 ${t.muted}`}>{issue.suggestedHandling}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmReset}
        title="Reset Placeholders to Spec Defaults?"
        message="This restores Section 7 placeholder inputs (opening cash, funding tranches, rent, software estimates) back to the spec defaults. Locked Sections 4–6 data are never modified."
        confirmLabel="Reset Placeholders"
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          setAssumptions(createDefaultBudgetAssumptions());
          setConfirmReset(false);
        }}
      />
    </div>
  );
}
