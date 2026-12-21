export type DataSourceTag = 'LOCKED' | 'PLACEHOLDER' | 'RULE_OF_THUMB' | 'DERIVED';

export type DepreciationBlock =
  | 'computers_software_40'
  | 'furniture_10'
  | 'plant_machinery_15';

export interface ManifestLineItem {
  lineNo: number; // 1..52
  categoryNo: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  categoryName: string;
  item: string;
  qty: number;
  exGstUnitInr: number;
  exGstTotalLockedInr: number;
  incGstTotalLockedInr: number;
  defaultGstRatePct: number; // 18 except line 46 = 0
  depreciationBlock: DepreciationBlock;
  source: 'LOCKED';
  issueFlag?: string; // Section 12 VERIFY_QUOTE / VERIFY_MODEL / CA flag
}

export interface CategoryLockedTotal {
  categoryNo: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  name: string;
  exGst: number;
  gst: number;
  incGst: number;
}

export interface PayrollRoleLocked {
  id: string;
  role: string;
  isDirector: boolean;
  hardwareTier: string;
  monthlyGrossInr: number;
  basicPct: number;
  hraPctOfBasic: number;
  source: 'LOCKED';
}

export interface MonthlyRunningCostLine {
  id: string;
  label: string;
  amountMonthlyInr: number;
  perArtSeat?: boolean; // multiplies by artSeatCount (6) when true
  gstApplicable: boolean;
  itcEligible: 'yes' | 'no' | 'check' | 'mixed';
  source: DataSourceTag;
  note: string;
}

export interface FundingTranche {
  id: string;
  month: number; // 1..60
  amountInr: number;
  type: 'seed' | 'tranche' | 'grant' | 'own';
  label: string;
}

export interface RevenueStream {
  id: string;
  month: number; // 1..60
  amountInr: number;
  label: string;
}

export interface BudgetAssumptions {
  // Funding & Cash (Section 7.1 — TBD)
  openingCashInr: number;
  minimumCashReserveMonths: number; // default 3 (3-6 allowed)
  fundingEvents: FundingTranche[];
  revenueLines: RevenueStream[];

  // One-Time Costs Outside Manifest (Section 7.3 — PLACEHOLDER)
  rentDepositMonths: number; // default 6
  legalFoundersIpContractsInr: number; // default 75,000
  recruitmentPctY1: number; // default 10%
  recruitmentPctY2to5: number; // default 3%
  extraFitOutInr: number; // default 0 (TBD)
  conferenceRoomTvInr: number; // Section 12 issue #8 optional line (default 0)

  // Monthly Running Costs (Section 7.2 — PLACEHOLDER)
  artSeatCount: number; // 6 per Tier 1
  runningCosts: MonthlyRunningCostLine[];
  contingencyPct: number; // default 10% on top of running costs
  engineLicenceCostMonthlyInr: number; // default 0 (Unreal/Unity threshold check)

  // Hardware Scenario (Section 7.4)
  hardwareScenario: 'manifest_baseline' | 'prudent';
  prudentHardwareReservePct: number; // default 4% of Day-1 inc-GST capex/yr
  prudentUpsBatteryY4Inr: number; // default 0 (optional input in Y4)

  // Increment Scenario & Director Step-Up (Section 5)
  incrementScenario: 'baseline_9_8_7_7' | 'flat_15' | 'flat_0';
  anniversaryBasedIncrements: boolean; // default false (Months 13, 25, 37, 49)
  directorStepUpEnabled: boolean;
  directorStepUpFromMonth: number; // e.g. 13
  directorStepUpMonthlyGrossInr: number; // e.g. 1,50,000

  // Statutory & Tax Parameters (Section 5 & 7.5 — editable for CA)
  pfWageCapInr: number; // default 25,000
  pfRateEmployeeAndEmployer: number; // default 12%
  edliAdminRatePct: number; // default 1%
  gratuityPctOfBasic: number; // default 4.81%
  healthInsuranceAnnualPerHeadInr: number; // default 15,000
  retentionBonusPctOfStaffGross: number; // default 5% (Year 1 Month 12)
  milestoneBonusPoolPctOfStaffGross: number; // default 5%
  statutoryBonusBasis: 'actual_basic' | 'statutory_ceiling'; // default actual_basic
  statutoryBonusCeilingInr: number; // default 7,000
  statutoryBonusEligibleBasicLimitInr: number; // default 21,000
  statutoryBonusRatePct: number; // default 8.33%

  standardGstRatePct: number; // default 18%
  line46GstRatePct: number; // default 0% (Section 12 issue #1)
  itcEligibleCapexShareInr: number; // default 9,60,000
  exportLutRefundManualAnnualInr: number; // default 0
  depreciationComputersPct: number; // default 40
  depreciationFurniturePct: number; // default 10
  depreciationPlantPct: number; // default 15
  halfRateDepreciationYear1: boolean; // true if used < 180 days in FY1
  corporateTaxRatePct: number; // default 25.17
  tdsRentRatePct: number; // default 10% (cash timing withhold, CA check)
  tdsProfessionalRatePct: number; // default 10% (cash timing withhold)

  // Open question notes / CA confirmations (Section 13)
  officeAreaSqFtNote: string;
  officeLocationNote: string;
  caSignOffNotes: string;
}

export interface KnownSpecIssue {
  id: number;
  lineRef: string;
  issue: string;
  suggestedHandling: string;
}

export interface OpenQuestionItem {
  id: number;
  topic: string;
  question: string;
}
