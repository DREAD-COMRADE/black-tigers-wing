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
import { useTheme } from '../components/ThemeContext';
import { FiveYearBudgetModelScreen } from './FiveYearBudgetModelScreen';
import { studioDb } from '../db/studioDb';
import type { Section5Allowance, Stage, StudioBackupPayload } from '../types/models';
import {
  runSimulation,
  type SimulationResult,
  type SimulatorControls,
} from '../utils/analytics';
import {
  formatINR,
  formatINRCompact,
  formatMonthMMMYYYY,
  inrToPaise,
  paiseToInr,
} from '../utils/format';

interface SimulatorScreenProps {
  selectedMonth: string;
  stages?: Stage[];
  section5Allowances?: Section5Allowance[];
}

const DEFAULT_CONTROLS: SimulatorControls = {
  name: 'Working Scenario',
  extraStandardHires: 0,
  extra3dHires: 0,
  salaryPercentDelta: 0,
  hardwarePercentDelta: 0,
  rentPercentDelta: 0,
  stageDelayMonths: 0,
  fundingCutPercent: 0,
};

export function SimulatorScreen({
  selectedMonth,
  stages,
  section5Allowances,
}: SimulatorScreenProps) {
  const t = useTheme();
  const [mode, setMode] = useState<'five_year_model' | 'live_stress'>('five_year_model');
  const [snapshot, setSnapshot] = useState<StudioBackupPayload | null>(null);
  const [controls, setControls] = useState<SimulatorControls>(DEFAULT_CONTROLS);
  const [savedScenarios, setSavedScenarios] = useState<SimulatorControls[]>([]);

  useEffect(() => {
    let active = true;
    void studioDb.createReadOnlySnapshot().then((snap) => {
      if (active) setSnapshot(snap);
    });
    return () => {
      active = false;
    };
  }, []);

  const baselineResult = useMemo<SimulationResult | null>(() => {
    if (!snapshot) return null;
    return runSimulation(snapshot, { ...DEFAULT_CONTROLS, name: 'Baseline' }, selectedMonth);
  }, [snapshot, selectedMonth]);

  const activeResult = useMemo<SimulationResult | null>(() => {
    if (!snapshot) return null;
    return runSimulation(snapshot, controls, selectedMonth);
  }, [snapshot, controls, selectedMonth]);

  const comparedResults = useMemo<SimulationResult[]>(() => {
    if (!snapshot) return [];
    return savedScenarios.map((sc) => runSimulation(snapshot, sc, selectedMonth));
  }, [snapshot, savedScenarios, selectedMonth]);

  function handleSaveScenario() {
    setSavedScenarios((prev) => {
      const label = controls.name.trim() || `Scenario ${prev.length + 1}`;
      const next = [...prev, { ...controls, name: label }];
      return next.slice(-3); // Compare up to 3 scenarios
    });
  }

  if (!snapshot || !baselineResult || !activeResult) {
    return <p className={`text-xs ${t.muted}`}>Loading read-only studio snapshot...</p>;
  }

  const allSeries = [baselineResult, activeResult, ...comparedResults];
  const chartData = activeResult.forecast.map((pt, idx) => {
    const row: Record<string, string | number> = { month: formatMonthMMMYYYY(pt.month) };
    row['Baseline'] = Math.round(paiseToInr(baselineResult.forecast[idx]?.endingCash ?? 0));
    row['Working'] = Math.round(paiseToInr(pt.endingCash));
    comparedResults.forEach((cr, cIdx) => {
      row[`S${cIdx + 1}`] = Math.round(paiseToInr(cr.forecast[idx]?.endingCash ?? 0));
    });
    return row;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setMode('five_year_model')}
            className={`px-3 py-1.5 text-xs rounded cursor-pointer ${
              mode === 'five_year_model' ? t.tabActive : t.tabInactive
            }`}
          >
            5-Year Cash-Flow &amp; XLSX Model (Locked Spec)
          </button>
          <button
            type="button"
            onClick={() => setMode('live_stress')}
            className={`px-3 py-1.5 text-xs rounded cursor-pointer ${
              mode === 'live_stress' ? t.tabActive : t.tabInactive
            }`}
          >
            12-Month Workspace Stress Simulator
          </button>
        </div>
      </div>

      {mode === 'five_year_model' ? (
        <FiveYearBudgetModelScreen
          stages={stages}
          section5Allowances={section5Allowances}
        />
      ) : (
        <>
          <div className={`p-3.5 border rounded ${t.surfaceMuted} flex flex-wrap items-center justify-between gap-2 text-xs`}>
        <div>
          <span className="font-semibold">Sandbox Mode:</span> This simulator runs strictly on an
          in-memory copy of your real studio data and never modifies IndexedDB.
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setControls(DEFAULT_CONTROLS)}
            className={`px-2.5 py-1 rounded ${t.btnSecondary} cursor-pointer`}
          >
            Reset Sliders
          </button>
          <button
            type="button"
            onClick={handleSaveScenario}
            className={`px-3 py-1 rounded ${t.btnPrimary} cursor-pointer`}
          >
            Pin Scenario ({savedScenarios.length}/3)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className={`border rounded p-4 ${t.surface} space-y-3 text-xs`}>
          <h3 className="text-sm font-semibold">Scenario Controls</h3>

          <div>
            <label className="block mb-1">Scenario Name</label>
            <input
              type="text"
              value={controls.name}
              onChange={(e) => setControls({ ...controls, name: e.target.value })}
              className={`w-full px-2.5 py-1.5 rounded ${t.input}`}
            />
          </div>

          <div>
            <div className="flex justify-between mb-1">
              <span>Extra Standard Hires (₹50k/mo)</span>
              <span className="font-mono">{controls.extraStandardHires}</span>
            </div>
            <input
              type="range"
              min={-3}
              max={10}
              value={controls.extraStandardHires}
              onChange={(e) =>
                setControls({ ...controls, extraStandardHires: Number(e.target.value) })
              }
              className="w-full accent-zinc-400"
            />
          </div>

          <div>
            <div className="flex justify-between mb-1">
              <span>Extra 3D Hires (₹45k/mo)</span>
              <span className="font-mono">{controls.extra3dHires}</span>
            </div>
            <input
              type="range"
              min={-3}
              max={10}
              value={controls.extra3dHires}
              onChange={(e) =>
                setControls({ ...controls, extra3dHires: Number(e.target.value) })
              }
              className="w-full accent-zinc-400"
            />
          </div>

          <div>
            <div className="flex justify-between mb-1">
              <span>Salary Adjustment (%)</span>
              <span className="font-mono">{controls.salaryPercentDelta}%</span>
            </div>
            <input
              type="range"
              min={-25}
              max={50}
              step={5}
              value={controls.salaryPercentDelta}
              onChange={(e) =>
                setControls({ ...controls, salaryPercentDelta: Number(e.target.value) })
              }
              className="w-full accent-zinc-400"
            />
          </div>

          <div>
            <div className="flex justify-between mb-1">
              <span>Hardware Price Change (%)</span>
              <span className="font-mono">{controls.hardwarePercentDelta}%</span>
            </div>
            <input
              type="range"
              min={-20}
              max={50}
              step={5}
              value={controls.hardwarePercentDelta}
              onChange={(e) =>
                setControls({ ...controls, hardwarePercentDelta: Number(e.target.value) })
              }
              className="w-full accent-zinc-400"
            />
          </div>

          <div>
            <div className="flex justify-between mb-1">
              <span>Rent Change (%)</span>
              <span className="font-mono">{controls.rentPercentDelta}%</span>
            </div>
            <input
              type="range"
              min={-30}
              max={50}
              step={5}
              value={controls.rentPercentDelta}
              onChange={(e) =>
                setControls({ ...controls, rentPercentDelta: Number(e.target.value) })
              }
              className="w-full accent-zinc-400"
            />
          </div>

          <div>
            <div className="flex justify-between mb-1">
              <span>Stage Funding Delay (Months)</span>
              <span className="font-mono">{controls.stageDelayMonths} mo</span>
            </div>
            <input
              type="range"
              min={0}
              max={12}
              value={controls.stageDelayMonths}
              onChange={(e) =>
                setControls({ ...controls, stageDelayMonths: Number(e.target.value) })
              }
              className="w-full accent-zinc-400"
            />
          </div>

          <div>
            <div className="flex justify-between mb-1">
              <span>Funding Cut (%)</span>
              <span className="font-mono">{controls.fundingCutPercent}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={50}
              step={5}
              value={controls.fundingCutPercent}
              onChange={(e) =>
                setControls({ ...controls, fundingCutPercent: Number(e.target.value) })
              }
              className="w-full accent-zinc-400"
            />
          </div>
        </div>

        <div className="lg:col-span-2 space-y-4">
          <div className={t.card}>
            <h3 className="text-sm font-semibold mb-3">
              12-Month Simulated Cash Trajectory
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
                  <Line type="monotone" dataKey="Baseline" name="Baseline (Real)" stroke={t.chartSecondary} strokeDasharray="4 4" isAnimationActive={false} dot={false} />
                  <Line type="monotone" dataKey="Working" name={controls.name || 'Working'} stroke={t.chartPrimary} strokeWidth={2} isAnimationActive={false} dot={false} />
                  {comparedResults.map((cr, idx) => (
                    <Line
                      key={idx}
                      type="monotone"
                      dataKey={`S${idx + 1}`}
                      name={cr.controls.name}
                      stroke={t.chartAxis}
                      strokeDasharray={`${idx + 2} ${idx + 2}`}
                      isAnimationActive={false}
                      dot={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className={`border rounded ${t.surface} overflow-x-auto`}>
            <table className="w-full text-xs">
              <thead>
                <tr className={t.tableHeader}>
                  <th className="py-2.5 px-3 text-left">Scenario</th>
                  <th className="py-2.5 px-3 text-right">Monthly Burn</th>
                  <th className="py-2.5 px-3 text-right">Monthly Payroll</th>
                  <th className="py-2.5 px-3 text-right">Hardware Total</th>
                  <th className="py-2.5 px-3 text-right">Planned Funding</th>
                  <th className="py-2.5 px-3 text-right">Cash-Out</th>
                </tr>
              </thead>
              <tbody>
                {allSeries.map((res, idx) => (
                  <tr key={idx} className={`border-b ${t.border} last:border-b-0`}>
                    <td className="py-2.5 px-3 font-medium">
                      {idx === 0 ? 'Baseline (Real)' : idx === 1 ? `${res.controls.name} (Live)` : res.controls.name}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      {formatINRCompact(res.monthlyBurn)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      {formatINRCompact(res.monthlyPayroll)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      {formatINRCompact(res.plannedHardwareTotal)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      {formatINRCompact(res.totalFundingPlanned)}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {res.cashRunsOutMonth ? formatMonthMMMYYYY(res.cashRunsOutMonth) : '> 12 mo'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
        </>
      )}
    </div>
  );
}
