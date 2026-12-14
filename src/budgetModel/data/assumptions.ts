import type { BudgetAssumptions, KnownSpecIssue, OpenQuestionItem } from './types';

export function createDefaultBudgetAssumptions(): BudgetAssumptions {
  return {
    openingCashInr: 0,
    minimumCashReserveMonths: 3,
    fundingEvents: [],
    revenueLines: [],

    rentDepositMonths: 6,
    legalFoundersIpContractsInr: 75000,
    recruitmentPctY1: 10,
    recruitmentPctY2to5: 3,
    extraFitOutInr: 0,
    conferenceRoomTvInr: 0,

    artSeatCount: 6,
    runningCosts: [
      { id: 'rc_rent', label: 'Rent and maintenance', amountMonthlyInr: 200000, gstApplicable: true, itcEligible: 'yes', source: 'PLACEHOLDER', note: 'PLACEHOLDER; replace with signed rent quote (ITC yes if landlord GST-registered)' },
      { id: 'rc_power', label: 'Grid electricity', amountMonthlyInr: 30000, gstApplicable: false, itcEligible: 'no', source: 'PLACEHOLDER', note: 'PLACEHOLDER; rough load estimate (n/a GST)' },
      { id: 'rc_diesel', label: 'Diesel for genset', amountMonthlyInr: 10000, gstApplicable: true, itcEligible: 'check', source: 'PLACEHOLDER', note: 'PLACEHOLDER; check ITC availability on fuel/diesels' },
      { id: 'rc_isp', label: 'Internet, dual ISP recurring', amountMonthlyInr: 12000, gstApplicable: true, itcEligible: 'yes', source: 'PLACEHOLDER', note: 'PLACEHOLDER; manifest line 41 is Day-1 setup only' },
      { id: 'rc_dcc', label: '3D / DCC software (Maya, ZBrush, Substance)', amountMonthlyInr: 6000, perArtSeat: true, gstApplicable: true, itcEligible: 'yes', source: 'PLACEHOLDER', note: 'PLACEHOLDER; ₹6,000 per art seat (6 seats = ₹36,000/mo); confirm vendor price' },
      { id: 'rc_collab', label: 'Collaboration, Git/LFS, backup, Workspace, security', amountMonthlyInr: 10000, gstApplicable: true, itcEligible: 'yes', source: 'PLACEHOLDER', note: 'PLACEHOLDER' },
      { id: 'rc_ca', label: 'CA retainer, audit, ROC/GST filings, legal', amountMonthlyInr: 20000, gstApplicable: true, itcEligible: 'yes', source: 'PLACEHOLDER', note: 'PLACEHOLDER' },
      { id: 'rc_ins', label: 'Insurance (property, equipment, cyber)', amountMonthlyInr: 8000, gstApplicable: true, itcEligible: 'yes', source: 'PLACEHOLDER', note: 'PLACEHOLDER' },
      { id: 'rc_ops', label: 'Office ops, AMC (UPS, AC, genset), housekeeping, pantry', amountMonthlyInr: 15000, gstApplicable: true, itcEligible: 'mixed', source: 'PLACEHOLDER', note: 'PLACEHOLDER; mixed ITC' },
      { id: 'rc_qa_mkt', label: 'QA devices, store fees, playtests, marketing, events', amountMonthlyInr: 25000, gstApplicable: true, itcEligible: 'mixed', source: 'PLACEHOLDER', note: 'PLACEHOLDER; mixed ITC' },
    ],
    contingencyPct: 10,
    engineLicenceCostMonthlyInr: 0,

    hardwareScenario: 'manifest_baseline',
    prudentHardwareReservePct: 4,
    prudentUpsBatteryY4Inr: 0,

    incrementScenario: 'baseline_9_8_7_7',
    anniversaryBasedIncrements: false,
    directorStepUpEnabled: false,
    directorStepUpFromMonth: 13,
    directorStepUpMonthlyGrossInr: 150000,

    pfWageCapInr: 25000,
    pfRateEmployeeAndEmployer: 12,
    edliAdminRatePct: 1,
    gratuityPctOfBasic: 4.81,
    healthInsuranceAnnualPerHeadInr: 15000,
    retentionBonusPctOfStaffGross: 5,
    milestoneBonusPoolPctOfStaffGross: 5,
    statutoryBonusBasis: 'actual_basic',
    statutoryBonusCeilingInr: 7000,
    statutoryBonusEligibleBasicLimitInr: 21000,
    statutoryBonusRatePct: 8.33,

    standardGstRatePct: 18,
    line46GstRatePct: 0,
    itcEligibleCapexShareInr: 960000,
    exportLutRefundManualAnnualInr: 0,
    depreciationComputersPct: 40,
    depreciationFurniturePct: 10,
    depreciationPlantPct: 15,
    halfRateDepreciationYear1: true,
    corporateTaxRatePct: 25.17,
    tdsRentRatePct: 10,
    tdsProfessionalRatePct: 10,

    officeAreaSqFtNote: 'TBD — waiting human input (sq ft & Chennai locality)',
    officeLocationNote: 'Chennai, Tamil Nadu (metro for HRA)',
    caSignOffNotes: 'TBD — CA to confirm PF cap (₹25k vs ₹15k), bonus ceiling, ITC works-contract & line 46 GST',
  };
}

export const KNOWN_SPEC_ISSUES: KnownSpecIssue[] = [
  { id: 1, lineRef: 'Line 46', issue: 'Incorporation line is stated at 0% GST. Government fees carry no GST, but professional (CA/agency) fees normally carry 18%.', suggestedHandling: 'Split into govt fees vs professional fees; CA to confirm.' },
  { id: 2, lineRef: 'Line 20', issue: '6 kVA UPS for all 13 workstations. Peak load (13 PCs at 400–500W + 26 monitors) is ~6–7.5 kW vs ~5.4 kW usable at 0.9 PF; runtime unspecified & ₹1,00,000 price looks low.', suggestedHandling: 'Mark VERIFY_QUOTE; perform electrical load & runtime check.' },
  { id: 3, lineRef: 'Line 40', issue: 'APC Smart-UPS 2 kVA online + 9U rack for ₹42,000 inc-GST looks low.', suggestedHandling: 'VERIFY_QUOTE before PO.' },
  { id: 4, lineRef: 'Line 51', issue: '15 kVA genset (~12 kW) is tight against total estimated load (PCs ~6 kW, 3 ACs ~4.5–5 kW, lighting, network); motor starting surge omitted.', suggestedHandling: 'Electrician sizing check.' },
  { id: 5, lineRef: 'Line 37', issue: 'TRENDnet TEG-S50204 model number & 16-port 2.5GbE + 4x10G SFP+ config must be confirmed at ₹49,505.', suggestedHandling: 'VERIFY_MODEL.' },
  { id: 6, lineRef: 'Line 38', issue: 'Only one 10G SFP+ RJ45 transceiver is listed; confirm it covers the NAS-to-switch link.', suggestedHandling: 'Check on site network design.' },
  { id: 7, lineRef: 'Line 41', issue: 'Dual-ISP fiber line is setup only; recurring fiber charges are not in the manifest.', suggestedHandling: 'Covered via Section 7.2 monthly Internet placeholder.' },
  { id: 8, lineRef: 'Line 48', issue: 'Conference room has a webcam (line 30) but no display or TV.', suggestedHandling: 'Add optional Conference TV/Display amount in Assumptions.' },
  { id: 9, lineRef: 'Line 50', issue: 'Partitions, wiring & earthing may be treated as works contract on immovable property where GST ITC is blocked.', suggestedHandling: 'Lower ITC-eligible share input; CA to decide.' },
  { id: 10, lineRef: 'Notes', issue: '"Year 2–5 hardware spend = ₹0" is optimistic over 5 years (HDDs, UPS batteries, GPUs, peripherals wear out).', suggestedHandling: 'Use Prudent hardware scenario toggle (4% reserve + Y4 UPS batteries).' },
  { id: 11, lineRef: 'Lines 7, 35', issue: 'Prices for 64GB DDR5 (₹1,12,712 ex-GST/kit) and 8TB IronWolf (₹35,593 each) are high vs typical historical norms.', suggestedHandling: 'VERIFY_QUOTE against live Dec 2026 distributor quotes.' },
  { id: 12, lineRef: 'Software', issue: 'No DCC tools, engine tooling, antivirus/EDR, Office suite, printer, or mobile test devices appear in the manifest.', suggestedHandling: 'Covered partly by Section 7.2; confirm software vendor quotes.' },
];

export const OPEN_QUESTIONS_FOR_HUMAN: OpenQuestionItem[] = [
  { id: 1, topic: 'Funding', question: 'Amount and timing (month 1..60) of each funding tranche, plus opening cash balance.' },
  { id: 2, topic: 'Office', question: 'Office area (sq ft), Chennai locality, signed rent quote (₹/mo), and rent deposit months (3–6).' },
  { id: 3, topic: 'Software', question: 'Confirmed tools, seat counts, and vendor quotes (Maya, ZBrush, Substance, engine licence/royalty terms, Git/LFS hosting).' },
  { id: 4, topic: 'Revenue', question: 'Expected launch / Early Access / publishing revenue assumptions across Months 1–60 (if any).' },
  { id: 5, topic: 'CA Decisions', question: 'Confirm PF cap (₹25,000 vs ₹15,000), statutory bonus basis & TN minimum wage, ITC-eligible capex share, depreciation blocks, and whether Line 46 carries GST.' },
  { id: 6, topic: 'Director Step-Up', question: 'Whether the Game Director monthly gross steps up (e.g. ₹1,00,000 -> ₹1,50,000) when funding lands, and from which month.' },
];
