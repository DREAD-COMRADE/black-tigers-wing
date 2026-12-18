import type { EmployeeDirectory } from '../utils/employeeId';

export type Paise = number;

export interface Attachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
  addedAt: string;
}

export interface BaseRecord {
  id: string;
  created: string;
  updated: string;
  notes: string;
  attachments: Attachment[];
  archived?: boolean;
}

export type PersonStatus = 'active' | 'on_leave' | 'exited' | 'planned';

export interface Person extends BaseRecord {
  employeeCode: string;
  name: string;
  role: string;
  department: string;
  joinDate: string;
  exitDate: string | null;
  status: PersonStatus;
  monthlyGross: Paise;
  basicPercent: number;
  tdsMonthly: Paise;
  bankRefLast4: string;
  pcAsset: string | null;
  retentionPercent?: number;
  healthInsuranceAnnual?: Paise;
  legacyRole?: string;
  primarySpecializations?: string[];
  supportSpecializations?: string[];
  specializationNotes?: string;
}

export type SalaryChangeStatus = 'proposed' | 'approved' | 'rejected';

export interface SalaryChange extends BaseRecord {
  person: string;
  oldGross: Paise;
  newGross: Paise;
  effectiveDate: string;
  reason: string;
  status: SalaryChangeStatus;
  decidedOn: string | null;
  nextReviewDate: string | null;
  performanceTier?: string;
  percentChange?: number;
}

export type BonusStatus = 'planned' | 'approved' | 'paid' | 'cancelled';

export interface Bonus extends BaseRecord {
  person: string;
  amount: Paise;
  trigger: string;
  payMonth: string; // YYYY-MM
  status: BonusStatus;
}

export type IncentiveMilestoneKey =
  | 'stage_1_vertical_slice'
  | 'stage_2_alpha'
  | 'stage_3_launch'
  | 'custom';

export type IncentiveStatus = 'planned' | 'eligible' | 'approved' | 'paid' | 'forfeited';

export interface Incentive extends BaseRecord {
  person: string;
  milestoneKey: IncentiveMilestoneKey;
  milestoneLabel: string;
  stageId: string | null;
  targetAmount: Paise;
  percentOfAnnualGross: number;
  trigger: string;
  payMonth: string; // YYYY-MM
  status: IncentiveStatus;
}

export type PayrollRunStatus = 'draft' | 'approved' | 'paid';

export interface PayrollRun extends BaseRecord {
  month: string; // YYYY-MM
  status: PayrollRunStatus;
  approvedOn: string | null;
  reversedByRunId?: string | null;
  reversalReason?: string | null;
  retentionApplied?: boolean;
}

export interface DeductionItem {
  type: string;
  reason: string;
  amount: Paise;
}

export interface Payslip extends BaseRecord {
  run: string;
  person: string;
  monthlyGrossSnapshot: Paise;
  basicPercentSnapshot: number;
  earnedGross: Paise;
  bonus: Paise;
  employeePF: Paise;
  employerPF: Paise;
  professionalTax: Paise;
  TDS: Paise;
  unpaidDays: number;
  daysInMonth: number;
  unpaidAmount: Paise;
  advanceRecovery: Paise;
  otherDeduction: DeductionItem | null;
  retentionHoldback?: Paise;
  net: Paise;
  dueDate: string;
  paidDate: string | null;
  paymentRef: string | null;
  isAdjustment?: boolean;
  adjustsPayslipId?: string | null;
  adjustmentReason?: string | null;
}

export interface Advance extends BaseRecord {
  person: string;
  amount: Paise;
  date: string;
  monthlyRecovery: Paise;
  balance: Paise;
}

export type IncomeType = 'investment' | 'loan' | 'own money' | 'grant' | 'sales';

export interface Income extends BaseRecord {
  date: string;
  amount: Paise;
  source: string;
  type: IncomeType;
  stage: string | null;
}

export interface Expense extends BaseRecord {
  date: string;
  amount: Paise;
  GST: Paise;
  category: string;
  vendor: string;
  paymentMethod: string;
  invoiceNo: string;
  paidDate: string | null;
  stage?: string | null;
  runningCostId?: string | null;
  reversedExpenseId?: string | null;
  reversalReason?: string | null;
}

export type RunningCostFrequency = 'monthly' | 'quarterly' | 'yearly';

export interface RunningCost extends BaseRecord {
  name: string;
  category: string;
  amount: Paise;
  frequency: RunningCostFrequency;
  dueDay: number;
  startDate: string;
  endDate: string | null;
  vendor: string;
  autoRenew: boolean;
  annualIncreasePercent: number;
  priceHistory: Array<{
    date: string;
    amount: Paise;
    reason: string;
  }>;
}

export type AssetStatus = 'planned' | 'ordered' | 'in use' | 'spare' | 'repair' | 'retired';

export interface AssetSpecs {
  cpu: string;
  gpu: string;
  ram: string;
  storage: string;
  board: string;
  psu: string;
  case: string;
  cooler: string;
  screen: string;
}

export interface Asset extends BaseRecord {
  tag: string;
  type: string;
  make: string;
  model: string;
  specs: AssetSpecs;
  quantity: number;
  unitPrice: Paise;
  serialNo: string;
  vendor: string;
  invoiceNo: string;
  buyDate: string | null;
  warrantyEnd: string | null;
  assignedTo: string | null;
  status: AssetStatus;
  seatTier?: 'Standard' | '3D' | 'Shared' | null;
  priceEstimateStatus?: 'verified' | 'est' | 'plan';
}

export interface PriceQuote extends BaseRecord {
  item: string;
  shop: string;
  price: Paise;
  link: string;
  dateChecked: string;
  inStock: boolean;
  validUntil: string | null;
}

export type DefectSeverity = 'low' | 'medium' | 'high' | 'blocker';
export type DefectStatus = 'open' | 'sent' | 'fixed' | 'replaced' | 'closed';

export interface Defect extends BaseRecord {
  asset: string;
  reportedDate: string;
  reportedBy: string;
  title: string;
  description: string;
  severity: DefectSeverity;
  photos: Attachment[];
  warrantyClaim: boolean;
  vendor: string;
  repairCost: Paise;
  downtimeDays: number;
  status: DefectStatus;
  closedDate: string | null;
}

export type StageStatus = 'planned' | 'active' | 'completed' | 'delayed';

export type HardwareCartStatus = 'draft' | 'quote_locked' | 'ordered' | 'received';

export type HardwareCartCategory =
  | 'gpu'
  | 'cpu'
  | 'ram'
  | 'storage'
  | 'monitor'
  | 'workstation'
  | 'nas'
  | 'ups'
  | 'network'
  | 'peripheral'
  | 'facility'
  | 'other';

export type HardwarePriceInputMode = 'inc_gst' | 'ex_gst';

export interface HardwareCartItem extends BaseRecord {
  componentName: string;
  category: HardwareCartCategory;
  vendorName: string;
  productLink: string;
  unitPrice: Paise; // Ex-GST (always derived/kept in sync)
  unitPriceIncGst?: Paise; // Store checkout price Inc-GST when entered as online price
  priceInputMode?: HardwarePriceInputMode;
  gstPercent: number;
  quantity: number;
  quoteValidUntil: string | null;
  status: HardwareCartStatus;
  budgetYear: number;
  linkedExpenseId?: string | null;
}

export interface PerformanceTierConfig {
  id: string;
  label: string;
  percentRaise: number;
  bonusPercent: number;
}

export interface Stage extends BaseRecord {
  name: string;
  amount: Paise;
  startDate: string | null;
  endDate: string | null;
  gate: string;
  status: StageStatus;
}

export interface ChangeLog {
  id: string;
  record: string;
  field: string;
  oldValue: string;
  newValue: string;
  time: string;
}

export interface PtSlab {
  upToHalfYearGross: Paise | null; // null means Infinity (above highest finite threshold)
  tax: Paise;
}

export interface TaxRateConfig {
  effectiveFrom: string; // YYYY-MM-DD
  defaultBasicPercent: number;
  pfWageCap: Paise;
  employeePfRate: number;
  employerPfRate: number;
  ptMonths: number[]; // 1 = Jan, 8 = Aug
  ptSlabs: PtSlab[];
  tdsExemptAnnualLimit: Paise;
  tdsDueDayNextMonth: number;
  pfDueDayNextMonth: number;
  ptDueDates: string[]; // ['09-30', '03-31']
}

export interface Section5Allowance {
  id: string;
  label: string;
  amount: Paise;
  stageWindow: string;
  notes: string;
}

export interface StudioPlanExtras {
  annualIncrementPercent: number;
  defaultRetentionPercent: number;
  retentionLockMonths: number;
  healthInsuranceAnnualPerPerson: Paise;
  officeRentDeposit: Paise;
  recoverableGstCredit: Paise;
  generatorCapex: Paise;
  year4HardwareRefresh: Paise;
  section5Allowances: Section5Allowance[];
  meritPoolPercent?: number;
  performanceTiers?: PerformanceTierConfig[];
  hardwareCartAllocatedBudget?: Paise;
  specVersion?: string;
}

export interface StudioSettings {
  id: 'default';
  studioName: string;
  payDay: number; // 0 = last working day of month, 1-28 = specific day
  passcodeHash: string | null;
  lastBackupAt: string | null;
  rates: TaxRateConfig;
  rateHistory: TaxRateConfig[];
  categories: string[];
  categoryBudgets: Record<string, Paise>;
  hardwareSeatPlanBudget: Paise;
  hardwareSeatContingencyPercent: number;
  sharedHardwareContingencyPercent: number;
  lastEmployeeSequence: number;
  employeeDirectory: EmployeeDirectory;
  planExtras: StudioPlanExtras;
}

export interface PushBackupRecord {
  key: 'lastPushBackup';
  pushedAt: string;
  draftName: string;
  pushedKeys: Array<{ table: string; id: string }>;
  snapshot: StudioBackupPayload;
}

export interface StudioBackupPayload {
  version: 1;
  exportedAt: string;
  settings: StudioSettings;
  people: Person[];
  salaryChanges: SalaryChange[];
  bonuses: Bonus[];
  incentives?: Incentive[];
  payrollRuns: PayrollRun[];
  payslips: Payslip[];
  advances: Advance[];
  incomes: Income[];
  expenses: Expense[];
  runningCosts: RunningCost[];
  assets: Asset[];
  priceQuotes: PriceQuote[];
  hardwareCartItems?: HardwareCartItem[];
  defects: Defect[];
  stages: Stage[];
  changeLogs: ChangeLog[];
}
