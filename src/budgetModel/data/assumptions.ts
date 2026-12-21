import { getUnlockedVault, onVaultHydrate } from '../../vault/runtimeVault';
import type { BudgetAssumptions, KnownSpecIssue, OpenQuestionItem } from './types';

export const KNOWN_SPEC_ISSUES: KnownSpecIssue[] = [];
export const OPEN_QUESTIONS_FOR_HUMAN: OpenQuestionItem[] = [];

onVaultHydrate((vault) => {
  KNOWN_SPEC_ISSUES.splice(
    0,
    KNOWN_SPEC_ISSUES.length,
    ...(vault ? vault.knownSpecIssues.map((i) => ({ ...i })) : []),
  );
  OPEN_QUESTIONS_FOR_HUMAN.splice(
    0,
    OPEN_QUESTIONS_FOR_HUMAN.length,
    ...(vault ? vault.openQuestions.map((q) => ({ ...q })) : []),
  );
});

export function createDefaultBudgetAssumptions(): BudgetAssumptions {
  const vault = getUnlockedVault();
  const d = vault?.planDefaults;
  const md = vault?.modelDefaults;
  return {
    openingCashInr: 0,
    minimumCashReserveMonths: 3,
    fundingEvents: [],
    revenueLines: [],

    rentDepositMonths: 6,
    legalFoundersIpContractsInr: 75000,
    recruitmentPctY1: md?.recruitmentPctY1 ?? 10,
    recruitmentPctY2to5: 3,
    extraFitOutInr: 0,
    conferenceRoomTvInr: 0,

    artSeatCount: md?.artSeatCount ?? 6,
    runningCosts: vault ? vault.defaultRunningCosts.map((r) => ({ ...r })) : [],
    contingencyPct: 10,
    engineLicenceCostMonthlyInr: 0,

    hardwareScenario: 'manifest_baseline',
    prudentHardwareReservePct: 4,
    prudentUpsBatteryY4Inr: 0,

    incrementScenario: 'baseline_9_8_7_7',
    anniversaryBasedIncrements: false,
    directorStepUpEnabled: false,
    directorStepUpFromMonth: 13,
    directorStepUpMonthlyGrossInr: 0,

    pfWageCapInr: 25000,
    pfRateEmployeeAndEmployer: 12,
    edliAdminRatePct: 1,
    gratuityPctOfBasic: 4.81,
    healthInsuranceAnnualPerHeadInr: d?.healthInsuranceAnnualPerPersonInr ?? 15000,
    retentionBonusPctOfStaffGross: md?.retentionBonusPctOfStaffGross ?? 5,
    milestoneBonusPoolPctOfStaffGross: md?.milestoneBonusPoolPctOfStaffGross ?? 5,
    statutoryBonusBasis: 'actual_basic',
    statutoryBonusCeilingInr: 7000,
    statutoryBonusEligibleBasicLimitInr: 21000,
    statutoryBonusRatePct: 8.33,

    standardGstRatePct: 18,
    line46GstRatePct: 0,
    itcEligibleCapexShareInr: d?.recoverableGstCreditInr ?? 0,
    exportLutRefundManualAnnualInr: 0,
    depreciationComputersPct: 40,
    depreciationFurniturePct: 10,
    depreciationPlantPct: 15,
    halfRateDepreciationYear1: true,
    corporateTaxRatePct: 25.17,
    tdsRentRatePct: 10,
    tdsProfessionalRatePct: 10,

    officeAreaSqFtNote: 'TBD — waiting admin input',
    officeLocationNote: 'Chennai, Tamil Nadu',
    caSignOffNotes: 'TBD — CA confirmation pending',
  };
}
