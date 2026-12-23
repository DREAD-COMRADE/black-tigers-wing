/**
 * Local-only vault sealer.
 * Reads plaintext studio data from gitignored `.vault-source/` and encrypts it
 * into `public/studio-vault.enc.json` using PBKDF2-SHA256 (600,000 iter) + AES-256-GCM.
 *
 * Usage (PowerShell):
 *   $env:STUDIO_VAULT_PASSWORD="<your-password>"
 *   npx tsx scripts/seal-vault.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSeedData } from '../src/db/seedData';
import { buildStudioAllocationsSummary } from '../src/utils/allocations';
import { buildPublicAllocationsSnapshot } from '../src/utils/publicAllocations';
import { encryptVaultPayload } from '../src/utils/vaultCrypto';
import {
  clearRuntimeVault,
  hydrateRuntimeVault,
  type StudioVaultData,
} from '../src/vault/runtimeVault';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vaultSourceDir = path.join(rootDir, '.vault-source');
const outFile = path.join(rootDir, 'public', 'studio-vault.enc.json');
const publicAllocationsOutFile = path.join(rootDir, 'public', 'public-allocations.json');

async function main() {
  const password = (process.env.STUDIO_VAULT_KEY || process.env.STUDIO_VAULT_PASSWORD)?.trim();
  if (!password) {
    throw new Error('STUDIO_VAULT_KEY or STUDIO_VAULT_PASSWORD environment variable is required.');
  }
  if (!fs.existsSync(vaultSourceDir)) {
    throw new Error(`Missing local backup directory: ${vaultSourceDir}`);
  }

  const manifestMod = await import('../.vault-source/manifest.ts');
  const payrollMod = await import('../.vault-source/payroll.ts');
  const linksMod = await import('../.vault-source/sourcedHardwareLinks.ts');
  const planMod = await import('../.vault-source/studioPlan.ts');
  const artMod = await import('../.vault-source/artSpecializations.ts');
  const assumptionsMod = await import('../.vault-source/assumptions.ts');
  const seedExtrasMod = await import('../.vault-source/seedExtras.ts');
  const leanMod = await import('../.vault-source/leanPlan.ts');

  const assumptions = assumptionsMod.createDefaultBudgetAssumptions();
  const planExtras = planMod.createDefaultPlanExtras();
  const leanProfile = leanMod.buildLeanVaultProfile();

  const hwExTotal = manifestMod.CATEGORY_LOCKED_TOTALS.reduce(
    (s: number, c: { exGst: number }) => s + c.exGst,
    0,
  );

  const vaultData: StudioVaultData = {
    version: 1,
    specVersion: '2026-12-21-multi-profile-vault',
    categoryLockedTotals: manifestMod.CATEGORY_LOCKED_TOTALS,
    manifestLines: manifestMod.HARDWARE_MANIFEST_LOCKED,
    payrollRoles: payrollMod.PAYROLL_ROLES_LOCKED,
    incrementPolicyNotes: payrollMod.LOCKED_INCREMENT_POLICY_NOTES,
    roleToHardwareTiers: payrollMod.ROLE_TO_HARDWARE_TIERS,
    sourcedHardwareLinks: linksMod.SOURCED_HARDWARE_LINKS,
    pdfStageAllocations: [...planMod.PDF_STAGE_ALLOCATIONS],
    pdfSetupSummary: planMod.PDF_SETUP_SUMMARY,
    section5Allowances: planExtras.section5Allowances,
    rebalancedArtSeats: artMod.REBALANCED_3D_GENERALIST_SEATS,
    artDisplayNameByPersonId: seedExtrasMod.MAIN_ART_DISPLAY_NAMES,
    artMonthlyPoolInr: artMod.ART_MONTHLY_POOL_INR,
    defaultCategoryBudgetsInr: seedExtrasMod.MAIN_DEFAULT_CATEGORY_BUDGETS_INR,
    defaultRunningCosts: assumptions.runningCosts,
    knownSpecIssues: assumptionsMod.KNOWN_SPEC_ISSUES,
    openQuestions: assumptionsMod.OPEN_QUESTIONS_FOR_HUMAN,
    hardwareTierSpecs: seedExtrasMod.MAIN_HARDWARE_TIER_SPECS,
    sharedStudioAssets: seedExtrasMod.MAIN_SHARED_STUDIO_ASSETS,
    salaryUpgradesInr: seedExtrasMod.MAIN_SALARY_UPGRADES_INR,
    prevStageAmountsInr: seedExtrasMod.MAIN_PREV_STAGE_AMOUNTS_INR,
    planDefaults: {
      annualIncrementPercent: planExtras.annualIncrementPercent,
      defaultRetentionPercent: planExtras.defaultRetentionPercent,
      retentionLockMonths: planExtras.retentionLockMonths,
      healthInsuranceAnnualPerPersonInr: Math.round(planExtras.healthInsuranceAnnualPerPerson / 100),
      officeRentDepositInr: Math.round(planExtras.officeRentDeposit / 100),
      recoverableGstCreditInr: Math.round(planExtras.recoverableGstCredit / 100),
      generatorCapexInr: Math.round(planExtras.generatorCapex / 100),
      year4HardwareRefreshInr: Math.round(planExtras.year4HardwareRefresh / 100),
      meritPoolPercent: planExtras.meritPoolPercent ?? 9,
      hardwareCartAllocatedBudgetInr: Math.round((planExtras.hardwareCartAllocatedBudget ?? hwExTotal * 100) / 100),
      hardwareSeatPlanBudgetInr: manifestMod.CATEGORY_LOCKED_TOTALS[0]?.incGst ?? 0,
    },
    modelDefaults: {
      artSeatCount: assumptions.artSeatCount,
      milestoneBonusPoolPctOfStaffGross: assumptions.milestoneBonusPoolPctOfStaffGross,
      recruitmentPctY1: assumptions.recruitmentPctY1,
      retentionBonusPctOfStaffGross: assumptions.retentionBonusPctOfStaffGross,
    },
    leanPlan: leanProfile,
  };

  const envelope = await encryptVaultPayload(vaultData, password);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(envelope, null, 2), 'utf8');

  // Generate public percentage-only snapshot (ZERO rupee amounts, headcounts, SKUs, or vendors)
  hydrateRuntimeVault(vaultData, 'main');
  try {
    const seed = createSeedData();
    const summary = buildStudioAllocationsSummary({
      stages: seed.stages,
      people: seed.people,
      runningCosts: seed.runningCosts,
      bonuses: [],
      payslips: [],
      payrollRuns: [],
      expenses: [],
      hardwareCartItems: seed.hardwareCartItems,
      settings: seed.settings,
      todayIso: '2026-12-15',
    });
    const publicSnapshot = buildPublicAllocationsSnapshot(summary);
    fs.writeFileSync(
      publicAllocationsOutFile,
      JSON.stringify(publicSnapshot, null, 2),
      'utf8',
    );
  } finally {
    clearRuntimeVault();
  }

  console.log(
    `Sealed Main (${vaultData.manifestLines.length} lines, ${vaultData.payrollRoles.length} roles) + Lean Plan (${leanProfile.manifestLines.filter((l) => l.qty > 0).length} active lines, ${leanProfile.payrollRoles.length} roles) into ${outFile} (${fs.statSync(outFile).size} bytes), and wrote %-only snapshot to ${publicAllocationsOutFile} (${fs.statSync(publicAllocationsOutFile).size} bytes).`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
