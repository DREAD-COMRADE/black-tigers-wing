import type { BudgetModelResult } from '../budgetModel/engine/calculator';
import type { Section5Allowance, Stage } from '../types/models';
import { paiseToInr } from './format';
import { PDF_STAGE_ALLOCATIONS } from './studioPlan';

export interface StageReconciliationRow {
  stageId: string;
  stageName: string;
  window: string;
  modelBurnInr: number;
  allowancesInr: number;
  modelPlusAllowancesInr: number;
  stageTargetInr: number;
  varianceInr: number; // positive = over target
  fitsTarget: boolean;
}

export interface StageReconciliationSummary {
  rows: StageReconciliationRow[];
  totalModelBurnInr: number;
  totalAllowancesInr: number;
  totalModelPlusAllowancesInr: number;
  totalStageTargetInr: number;
  totalVarianceInr: number;
  fitsTarget: boolean;
}

function resolveStageAllowancesInr(
  section5Allowances: Section5Allowance[],
): [number, number, number] {
  const actualTotalInr = Math.round(
    section5Allowances.reduce((s, a) => s + paiseToInr(a.amount), 0),
  );
  const pdfS1 = Math.round(
    paiseToInr(PDF_STAGE_ALLOCATIONS.find((p) => p.id === 'stg_01')?.allowances ?? 0),
  );
  const pdfS2 = Math.round(
    paiseToInr(PDF_STAGE_ALLOCATIONS.find((p) => p.id === 'stg_02')?.allowances ?? 0),
  );
  const pdfS3 = Math.round(
    paiseToInr(PDF_STAGE_ALLOCATIONS.find((p) => p.id === 'stg_03')?.allowances ?? 0),
  );

  // Use exact stage split from vault when allowances match the active workspace total
  if (pdfS1 + pdfS2 + pdfS3 === actualTotalInr && actualTotalInr > 0) {
    return [pdfS1, pdfS2, pdfS3];
  }

  let s1 = 0;
  let s2 = 0;
  let s3 = 0;
  for (const a of section5Allowances) {
    const amt = Math.round(paiseToInr(a.amount));
    const w = a.stageWindow.toLowerCase();
    if (w.includes('stage 1') || w.includes('year 1')) {
      s1 += amt;
    } else if (w.includes('stage 2') || w.includes('year 3')) {
      s2 += amt;
    } else {
      s3 += amt;
    }
  }
  return [s1, s2, s3];
}

export function reconcileFiveYearModelWithStages(params: {
  model: BudgetModelResult;
  stages: Stage[];
  section5Allowances: Section5Allowance[];
}): StageReconciliationSummary {
  const { model, stages, section5Allowances } = params;
  const activeStages = stages.filter((s) => !s.archived);
  const byId = new Map(activeStages.map((s) => [s.id, s]));

  const a1 = model.annuals[0]?.annualBurn ?? 0;
  const a2 = model.annuals[1]?.annualBurn ?? 0;
  const a3 = model.annuals[2]?.annualBurn ?? 0;
  const a4 = model.annuals[3]?.annualBurn ?? 0;
  const a5 = model.annuals[4]?.annualBurn ?? 0;

  const [allow1, allow2, allow3] = resolveStageAllowancesInr(section5Allowances);

  const stageSpecs: Array<{
    id: string;
    fallbackName: string;
    fallbackWindow: string;
    modelBurnInr: number;
    allowancesInr: number;
  }> = [
    {
      id: 'stg_01',
      fallbackName: 'Stage 1',
      fallbackWindow: 'Years 1–2',
      modelBurnInr: Math.round(a1 + a2),
      allowancesInr: allow1,
    },
    {
      id: 'stg_02',
      fallbackName: 'Stage 2',
      fallbackWindow: 'Year 3',
      modelBurnInr: Math.round(a3),
      allowancesInr: allow2,
    },
    {
      id: 'stg_03',
      fallbackName: 'Stage 3',
      fallbackWindow: 'Years 4–5',
      modelBurnInr: Math.round(a4 + a5),
      allowancesInr: allow3,
    },
  ];

  const rows: StageReconciliationRow[] = stageSpecs.map((spec) => {
    const dbStage = byId.get(spec.id);
    const pdfStage = PDF_STAGE_ALLOCATIONS.find((p) => p.id === spec.id);
    const stageTargetInr = dbStage
      ? Math.round(paiseToInr(dbStage.amount))
      : Math.round(paiseToInr(pdfStage?.targetAmount ?? 0));
    const modelPlusAllowancesInr = spec.modelBurnInr + spec.allowancesInr;
    const varianceInr = modelPlusAllowancesInr - stageTargetInr;

    return {
      stageId: spec.id,
      stageName: dbStage?.name ?? pdfStage?.name ?? spec.fallbackName,
      window: pdfStage?.window ?? spec.fallbackWindow,
      modelBurnInr: spec.modelBurnInr,
      allowancesInr: spec.allowancesInr,
      modelPlusAllowancesInr,
      stageTargetInr,
      varianceInr,
      fitsTarget: varianceInr <= 0,
    };
  });

  const totalModelBurnInr = rows.reduce((s, r) => s + r.modelBurnInr, 0);
  const totalAllowancesInr = rows.reduce((s, r) => s + r.allowancesInr, 0);
  const totalModelPlusAllowancesInr = totalModelBurnInr + totalAllowancesInr;
  const totalStageTargetInr = rows.reduce((s, r) => s + r.stageTargetInr, 0);
  const totalVarianceInr = totalModelPlusAllowancesInr - totalStageTargetInr;

  return {
    rows,
    totalModelBurnInr,
    totalAllowancesInr,
    totalModelPlusAllowancesInr,
    totalStageTargetInr,
    totalVarianceInr,
    fitsTarget: totalVarianceInr <= 0,
  };
}
