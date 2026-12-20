import { z } from 'zod';
import { createDefaultEmployeeDirectory } from '../utils/employeeId';
import { createDefaultPlanExtras } from '../utils/studioPlan';

const paiseSchema = z.number().int().nonnegative();
const signedPaiseSchema = z.number().int();
const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date');
const yearMonthSchema = z.string().regex(/^\d{4}-\d{2}$/, 'Expected YYYY-MM month');

export const attachmentSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  mimeType: z.string().min(1),
  size: z.number().int().nonnegative(),
  dataUrl: z.string(),
  addedAt: z.string(),
});

const baseRecordFields = {
  id: z.string().min(1),
  created: z.string().min(1),
  updated: z.string().min(1),
  notes: z.string(),
  attachments: z.array(attachmentSchema),
  archived: z.boolean().optional(),
};

export const personSchema = z.object({
  ...baseRecordFields,
  employeeCode: z.string().min(1),
  name: z.string().min(1),
  role: z.string().min(1),
  department: z.string().min(1),
  joinDate: isoDateSchema,
  exitDate: isoDateSchema.nullable(),
  status: z.enum(['active', 'on_leave', 'exited', 'planned']),
  monthlyGross: paiseSchema,
  basicPercent: z.number().min(0).max(100),
  tdsMonthly: paiseSchema,
  bankRefLast4: z.string().regex(/^(\d{4}|)$/, 'Bank reference must be empty or last 4 digits only'),
  pcAsset: z.string().nullable(),
  retentionPercent: z.number().min(0).max(50).optional(),
  healthInsuranceAnnual: paiseSchema.optional(),
  legacyRole: z.string().optional(),
  primarySpecializations: z.array(z.string()).optional(),
  supportSpecializations: z.array(z.string()).optional(),
  specializationNotes: z.string().optional(),
});

export const salaryChangeSchema = z.object({
  ...baseRecordFields,
  person: z.string().min(1),
  oldGross: paiseSchema,
  newGross: paiseSchema,
  effectiveDate: isoDateSchema,
  reason: z.string().min(1),
  status: z.enum(['proposed', 'approved', 'rejected']),
  decidedOn: isoDateSchema.nullable(),
  nextReviewDate: isoDateSchema.nullable(),
  performanceTier: z.string().optional(),
  percentChange: z.number().min(-100).max(500).optional(),
});

export const bonusSchema = z.object({
  ...baseRecordFields,
  person: z.string().min(1),
  amount: paiseSchema,
  trigger: z.string().min(1),
  payMonth: yearMonthSchema,
  status: z.enum(['planned', 'approved', 'paid', 'cancelled']),
});

export const incentiveSchema = z.object({
  ...baseRecordFields,
  person: z.string().min(1),
  milestoneKey: z.enum(['stage_1_vertical_slice', 'stage_2_alpha', 'stage_3_launch', 'custom']),
  milestoneLabel: z.string().min(1),
  stageId: z.string().nullable(),
  targetAmount: paiseSchema,
  percentOfAnnualGross: z.number().min(0).max(200),
  trigger: z.string().min(1),
  payMonth: yearMonthSchema,
  status: z.enum(['planned', 'eligible', 'approved', 'paid', 'forfeited']),
});

export const payrollRunSchema = z.object({
  ...baseRecordFields,
  month: yearMonthSchema,
  status: z.enum(['draft', 'approved', 'paid']),
  approvedOn: isoDateSchema.nullable(),
  reversedByRunId: z.string().nullable().optional(),
  reversalReason: z.string().nullable().optional(),
  retentionApplied: z.boolean().optional(),
});

export const deductionItemSchema = z.object({
  type: z.string().min(1, 'Deduction type is required'),
  reason: z.string().min(1, 'Deduction reason is required'),
  amount: signedPaiseSchema,
});

export const payslipSchema = z.object({
  ...baseRecordFields,
  run: z.string().min(1),
  person: z.string().min(1),
  monthlyGrossSnapshot: signedPaiseSchema,
  basicPercentSnapshot: z.number().min(0).max(100),
  earnedGross: signedPaiseSchema,
  bonus: signedPaiseSchema,
  employeePF: signedPaiseSchema,
  employerPF: signedPaiseSchema,
  professionalTax: signedPaiseSchema,
  TDS: signedPaiseSchema,
  unpaidDays: z.number().min(0).max(31),
  daysInMonth: z.number().int().min(28).max(31),
  unpaidAmount: signedPaiseSchema,
  advanceRecovery: signedPaiseSchema,
  otherDeduction: deductionItemSchema.nullable(),
  retentionHoldback: signedPaiseSchema.optional(),
  net: signedPaiseSchema,
  dueDate: isoDateSchema,
  paidDate: isoDateSchema.nullable(),
  paymentRef: z.string().nullable(),
  isAdjustment: z.boolean().optional(),
  adjustsPayslipId: z.string().nullable().optional(),
  adjustmentReason: z.string().nullable().optional(),
});

export const advanceSchema = z.object({
  ...baseRecordFields,
  person: z.string().min(1),
  amount: paiseSchema,
  date: isoDateSchema,
  monthlyRecovery: paiseSchema,
  balance: paiseSchema,
});

export const incomeSchema = z.object({
  ...baseRecordFields,
  date: isoDateSchema,
  amount: paiseSchema,
  source: z.string().min(1),
  type: z.enum(['investment', 'loan', 'own money', 'grant', 'sales']),
  stage: z.string().nullable(),
});

export const expenseSchema = z.object({
  ...baseRecordFields,
  date: isoDateSchema,
  amount: signedPaiseSchema,
  GST: signedPaiseSchema,
  category: z.string().min(1),
  vendor: z.string().min(1),
  paymentMethod: z.string().min(1),
  invoiceNo: z.string(),
  paidDate: isoDateSchema.nullable(),
  stage: z.string().nullable().optional(),
  runningCostId: z.string().nullable().optional(),
  reversedExpenseId: z.string().nullable().optional(),
  reversalReason: z.string().nullable().optional(),
});

export const runningCostSchema = z.object({
  ...baseRecordFields,
  name: z.string().min(1),
  category: z.string().min(1),
  amount: paiseSchema,
  frequency: z.enum(['monthly', 'quarterly', 'yearly']),
  dueDay: z.number().int().min(1).max(31),
  startDate: isoDateSchema,
  endDate: isoDateSchema.nullable(),
  vendor: z.string(),
  autoRenew: z.boolean(),
  annualIncreasePercent: z.number().min(0).max(100),
  priceHistory: z.array(
    z.object({
      date: isoDateSchema,
      amount: paiseSchema,
      reason: z.string(),
    }),
  ),
});

export const assetSpecsSchema = z.object({
  cpu: z.string(),
  gpu: z.string(),
  ram: z.string(),
  storage: z.string(),
  board: z.string(),
  psu: z.string(),
  case: z.string(),
  cooler: z.string(),
  screen: z.string(),
});

export const assetSchema = z.object({
  ...baseRecordFields,
  tag: z.string().min(1),
  type: z.string().min(1),
  make: z.string(),
  model: z.string().min(1),
  specs: assetSpecsSchema,
  quantity: z.number().int().positive(),
  unitPrice: paiseSchema,
  serialNo: z.string(),
  vendor: z.string(),
  invoiceNo: z.string(),
  buyDate: isoDateSchema.nullable(),
  warrantyEnd: isoDateSchema.nullable(),
  assignedTo: z.string().nullable(),
  status: z.enum(['planned', 'ordered', 'in use', 'spare', 'repair', 'retired']),
  seatTier: z.enum(['Standard', '3D', 'Shared']).nullable().optional(),
  priceEstimateStatus: z.enum(['verified', 'est', 'plan']).optional(),
});

export const priceQuoteSchema = z.object({
  ...baseRecordFields,
  item: z.string().min(1),
  shop: z.string().min(1),
  price: paiseSchema,
  link: z.string(),
  dateChecked: isoDateSchema,
  inStock: z.boolean(),
  validUntil: isoDateSchema.nullable(),
});

export const defectSchema = z.object({
  ...baseRecordFields,
  asset: z.string().min(1),
  reportedDate: isoDateSchema,
  reportedBy: z.string().min(1),
  title: z.string().min(1),
  description: z.string(),
  severity: z.enum(['low', 'medium', 'high', 'blocker']),
  photos: z.array(attachmentSchema),
  warrantyClaim: z.boolean(),
  vendor: z.string(),
  repairCost: paiseSchema,
  downtimeDays: z.number().min(0),
  status: z.enum(['open', 'sent', 'fixed', 'replaced', 'closed']),
  closedDate: isoDateSchema.nullable(),
});

export const stageSchema = z.object({
  ...baseRecordFields,
  name: z.string().min(1),
  amount: paiseSchema,
  startDate: isoDateSchema.nullable(),
  endDate: isoDateSchema.nullable(),
  gate: z.string(),
  status: z.enum(['planned', 'active', 'completed', 'delayed']),
});

export const changeLogSchema = z.object({
  id: z.string().min(1),
  record: z.string().min(1),
  field: z.string().min(1),
  oldValue: z.string(),
  newValue: z.string(),
  time: z.string().min(1),
});

export const taxRateConfigSchema = z.object({
  effectiveFrom: isoDateSchema,
  defaultBasicPercent: z.number().min(0).max(100),
  pfWageCap: paiseSchema,
  employeePfRate: z.number().min(0).max(1),
  employerPfRate: z.number().min(0).max(1),
  ptMonths: z.array(z.number().int().min(1).max(12)),
  ptSlabs: z.array(
    z.object({
      upToHalfYearGross: paiseSchema.nullable(),
      tax: paiseSchema,
    }),
  ),
  tdsExemptAnnualLimit: paiseSchema,
  tdsDueDayNextMonth: z.number().int().min(1).max(28),
  pfDueDayNextMonth: z.number().int().min(1).max(28),
  ptDueDates: z.array(z.string().regex(/^\d{2}-\d{2}$/)),
});

export const employeeDirectorySchema = z.object({
  departments: z.record(z.string(), z.string().regex(/^[A-Z]{3}$/, 'Must be 3 uppercase letters')),
  roles: z.record(z.string(), z.string().regex(/^[A-Z]{3}$/, 'Must be 3 uppercase letters')),
});

export const hardwareCartItemSchema = z.object({
  ...baseRecordFields,
  componentName: z.string().min(1),
  category: z.enum([
    'gpu',
    'cpu',
    'ram',
    'storage',
    'monitor',
    'workstation',
    'nas',
    'ups',
    'network',
    'peripheral',
    'facility',
    'other',
  ]),
  vendorName: z.string(),
  productLink: z.string(),
  unitPrice: paiseSchema,
  unitPriceIncGst: paiseSchema.optional(),
  priceInputMode: z.enum(['inc_gst', 'ex_gst']).optional(),
  gstPercent: z.number().min(0).max(50),
  quantity: z.number().int().min(1),
  quoteValidUntil: isoDateSchema.nullable(),
  status: z.enum(['draft', 'quote_locked', 'ordered', 'received']),
  budgetYear: z.number().int().min(1).max(10),
  linkedExpenseId: z.string().nullable().optional(),
});

export const performanceTierConfigSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  percentRaise: z.number().min(-50).max(200),
  bonusPercent: z.number().min(0).max(200),
});

export const section5AllowanceSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  amount: paiseSchema,
  stageWindow: z.string(),
  notes: z.string(),
});

export const studioPlanExtrasSchema = z.object({
  annualIncrementPercent: z.number().min(0).max(50),
  defaultRetentionPercent: z.number().min(0).max(50),
  retentionLockMonths: z.number().int().min(1).max(60),
  healthInsuranceAnnualPerPerson: paiseSchema,
  officeRentDeposit: paiseSchema,
  recoverableGstCredit: paiseSchema,
  generatorCapex: paiseSchema,
  year4HardwareRefresh: paiseSchema,
  section5Allowances: z.array(section5AllowanceSchema),
  meritPoolPercent: z.number().min(0).max(100).optional(),
  performanceTiers: z.array(performanceTierConfigSchema).optional(),
  hardwareCartAllocatedBudget: paiseSchema.optional(),
  specVersion: z.string().optional(),
});

export const studioSettingsSchema = z.object({
  id: z.literal('default'),
  studioName: z.string().min(1),
  payDay: z.number().int().min(0).max(28),
  passcodeHash: z.string().nullable(),
  lastBackupAt: z.string().nullable(),
  rates: taxRateConfigSchema,
  rateHistory: z.array(taxRateConfigSchema),
  categories: z.array(z.string()),
  categoryBudgets: z.record(z.string(), paiseSchema),
  hardwareSeatPlanBudget: paiseSchema,
  hardwareSeatContingencyPercent: z.number().min(0).max(100),
  sharedHardwareContingencyPercent: z.number().min(0).max(100),
  lastEmployeeSequence: z.number().int().nonnegative().default(0),
  employeeDirectory: employeeDirectorySchema.default(createDefaultEmployeeDirectory),
  planExtras: studioPlanExtrasSchema.default(createDefaultPlanExtras),
});
