import type { StudioAllocationsSummary } from './allocations';

export interface PublicAllocationsSnapshot {
  version: 1;
  masterSplit: Array<{
    id: string;
    label: string;
    sublabel: string;
    pct: number;
  }>;
  stageSplit: Array<{
    id: string;
    name: string;
    window: string;
    pctOfTotal: number;
    basePlanPct: number;
    allowancesPct: number;
    recoverablePct: number;
  }>;
  burnMix: {
    payrollPct: number;
    runningOpsPct: number;
  };
  departmentPayrollSplit: Array<{
    id: string;
    label: string;
    pctOfPayroll: number;
    pctOfBurn: number;
  }>;
  runningOverheadSplit: Array<{
    id: string;
    label: string;
    pctOfOverhead: number;
    pctOfBurn: number;
  }>;
  hardwareCategorySplit: Array<{
    id: string;
    label: string;
    pctOfHardware: number;
    pctOfTotalFunding: number;
  }>;
  allowanceSplit: Array<{
    id: string;
    label: string;
    stageWindow: string;
    pctOfAllowances: number;
    pctOfTotalFunding: number;
  }>;
}

export function buildPublicAllocationsSnapshot(
  summary: StudioAllocationsSummary,
): PublicAllocationsSnapshot {
  return {
    version: 1,
    masterSplit: summary.masterSplit.map((s) => ({
      id: s.id,
      label: s.label,
      sublabel: (s.sublabel ?? '').replace(/\s*\(60 mo\)/i, ''),
      pct: s.pctOfGroup,
    })),
    stageSplit: summary.stageSplit.map((st) => ({
      id: st.id,
      name: st.name,
      window: st.window,
      pctOfTotal: st.pctOfTotalFunding,
      basePlanPct: st.basePlanPctOfStage,
      allowancesPct: st.allowancesPctOfStage,
      recoverablePct: st.recoverablePctOfStage,
    })),
    burnMix: {
      payrollPct: summary.y1PayrollPct,
      runningOpsPct: summary.y1RunningPct,
    },
    departmentPayrollSplit: summary.departmentPayrollSplit.map((d) => ({
      id: d.id,
      label: d.label,
      pctOfPayroll: d.pctOfGroup,
      pctOfBurn: d.pctOfMonthlyBurn,
    })),
    runningOverheadSplit: summary.runningCostSplit.map((r) => ({
      id: r.id,
      label: r.label,
      pctOfOverhead: r.pctOfGroup,
      pctOfBurn: r.pctOfMonthlyBurn,
    })),
    hardwareCategorySplit: summary.hardwareCategorySplit.map((hw) => ({
      id: hw.id,
      label: hw.label,
      pctOfHardware: hw.pctOfGroup,
      pctOfTotalFunding: hw.pctOfTotalFunding,
    })),
    allowanceSplit: summary.allowanceSplit.map((a) => ({
      id: a.id,
      label: a.label,
      stageWindow: a.sublabel ?? '',
      pctOfAllowances: a.pctOfGroup,
      pctOfTotalFunding: a.pctOfTotalFunding,
    })),
  };
}

export async function fetchPublicAllocations(
  url = './public-allocations.json',
): Promise<PublicAllocationsSnapshot> {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Unable to load public allocations snapshot (HTTP ${res.status}).`);
  }
  const parsed = (await res.json()) as PublicAllocationsSnapshot;
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.masterSplit)) {
    throw new Error('Public allocations snapshot format is invalid.');
  }
  return parsed;
}
