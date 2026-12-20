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
import { encryptVaultPayload } from '../src/utils/vaultCrypto';
import type { StudioVaultData } from '../src/vault/runtimeVault';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vaultSourceDir = path.join(rootDir, '.vault-source');
const outFile = path.join(rootDir, 'public', 'studio-vault.enc.json');

async function main() {
  const password = process.env.STUDIO_VAULT_PASSWORD?.trim();
  if (!password) {
    throw new Error('STUDIO_VAULT_PASSWORD environment variable is required.');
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

  const assumptions = assumptionsMod.createDefaultBudgetAssumptions();
  const planExtras = planMod.createDefaultPlanExtras();

  const vaultData: StudioVaultData = {
    version: 1,
    specVersion: '2026-12-20-aes256gcm-vault',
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
    artDisplayNameByPersonId: {
      per_03: 'Senior 3D Generalist (Shaders & VFX)',
      per_04: '3D Generalist (Characters & Organic)',
      per_08: '3D Generalist (Environment & Lighting)',
      per_09: '3D Generalist (Weapons & Hard Surface)',
      per_10: '3D Generalist (Rigging & Animation)',
    },
    artMonthlyPoolInr: artMod.ART_MONTHLY_POOL_INR,
    defaultCategoryBudgetsInr: {
      'Rent & Facility': 200000,
      Utilities: 52000,
      'Software & Licenses': 46000,
      'Legal & Compliance': 28000,
      'Housekeeping & Pantry': 15000,
      Other: 25000,
      Contingency: 36600,
    },
    defaultRunningCosts: assumptions.runningCosts,
    knownSpecIssues: assumptionsMod.KNOWN_SPEC_ISSUES,
    openQuestions: assumptionsMod.OPEN_QUESTIONS_FOR_HUMAN,
    hardwareTierSpecs: {
      t1: {
        model: 'Tier 1 Heavy 3D & Level Workstation',
        towerPriceIncGstInr: 102599 + 27200 + 133000 + 43000 + 15000 + 3000 + 9500 + 4000,
        specs: {
          cpu: 'AMD Ryzen 7 9700X',
          gpu: 'ASUS Dual RTX 5060 Ti 16GB OC',
          ram: '64GB (2x32GB) DDR5-6000 EXPO',
          storage: 'WD_BLACK SN850X 2TB NVMe',
          board: 'MSI B650M Gaming Plus WiFi',
          psu: 'DeepCool PN850M 850W Gold',
          case: 'MSI MAG Forge 120A',
          cooler: 'ARCTIC Freezer 36 Black',
          screen: 'LG 27" 4K + 24" FHD 100Hz',
        },
        screenDesc: '27" 4K IPS + 24" FHD 100Hz',
        monitorPriceIncGstInr: 22000 + 11000,
      },
      t2: {
        model: 'Tier 2 Gameplay Programming Workstation',
        towerPriceIncGstInr: 59375 + 38000 + 133000 + 43000 + 15000 + 3000 + 9500 + 4000,
        specs: {
          cpu: 'AMD Ryzen 9 9900X',
          gpu: 'Gigabyte RTX 5060 Windforce OC 8GB',
          ram: '64GB (2x32GB) DDR5-6000 EXPO',
          storage: 'WD_BLACK SN850X 2TB NVMe',
          board: 'MSI B650M Gaming Plus WiFi',
          psu: 'DeepCool PN850M 850W Gold',
          case: 'MSI MAG Forge 120A',
          cooler: 'ARCTIC Freezer 36 Black',
          screen: '2x 24" FHD 100Hz IPS',
        },
        screenDesc: '2x LG/Dell 24" FHD 100Hz IPS',
        monitorPriceIncGstInr: 22000,
      },
      t3a: {
        model: 'Tier 3A Direction & Design Workstation',
        towerPriceIncGstInr: 59375 + 19700 + 62000 + 19000 + 15000 + 3000 + 8000 + 4000,
        specs: {
          cpu: 'AMD Ryzen 5 9600X',
          gpu: 'Gigabyte RTX 5060 Windforce OC 8GB',
          ram: '32GB (2x16GB) DDR5-6000 CL30',
          storage: 'WD Blue SN580 2TB NVMe',
          board: 'MSI B650M Gaming Plus WiFi',
          psu: 'MSI MAG A750GL 750W Gold',
          case: 'MSI MAG Forge 120A',
          cooler: 'ARCTIC Freezer 36 Black',
          screen: '2x 24" FHD 100Hz IPS',
        },
        screenDesc: '2x LG/Dell 24" FHD 100Hz IPS',
        monitorPriceIncGstInr: 22000,
      },
      t3b: {
        model: 'Tier 3B UI/UX & Audio Workstation',
        towerPriceIncGstInr: 27500 + 19700 + 62000 + 19000 + 15000 + 3000 + 8000 + 4000,
        specs: {
          cpu: 'AMD Ryzen 5 9600X',
          gpu: 'Zotac / ASUS Dual RTX 3050 6GB',
          ram: '32GB (2x16GB) DDR5-6000 CL30',
          storage: 'WD Blue SN580 2TB NVMe',
          board: 'MSI B650M Gaming Plus WiFi',
          psu: 'MSI MAG A750GL 750W Gold',
          case: 'MSI MAG Forge 120A',
          cooler: 'ARCTIC Freezer 36 Black',
          screen: '2x 24" FHD 100Hz IPS',
        },
        screenDesc: '2x LG/Dell 24" FHD 100Hz IPS',
        monitorPriceIncGstInr: 22000,
      },
    },
    sharedStudioAssets: [
      { id: 'ast_sh_01', tag: 'SHD-NAS-01', type: 'storage', model: 'Synology DS923+ 4-Bay NAS + 10GbE + 2x1TB Cache', qty: 1, totalInr: 71500 + 18330 + 26000 },
      { id: 'ast_sh_02', tag: 'SHD-HDD-01', type: 'storage', model: 'Seagate IronWolf 8TB (ST8000VN004, RAID 5 24TB)', qty: 4, totalInr: 167999 },
      { id: 'ast_sh_03', tag: 'SHD-BKP-01', type: 'storage', model: '8TB USB Offline Backup HDD + Spares & iFixit Kit', qty: 1, totalInr: 40000 + 20000 },
      { id: 'ast_sh_04', tag: 'SHD-NET-01', type: 'network', model: 'TRENDnet 16p 2.5GbE Switch + Omada ER605/EAP650 + Dual ISP Setup', qty: 1, totalInr: 49505 + 24999 + 15000 },
      { id: 'ast_sh_05', tag: 'SHD-CBL-01', type: 'network', model: 'Cat6 305m Box, 24-Port Patch Panel, Cords & Trays', qty: 1, totalInr: 50000 },
      { id: 'ast_sh_06', tag: 'SHD-RCK-01', type: 'ups', model: 'APC Easy UPS SRV 6kVA + Valrack 9U + Smart-UPS 2kVA', qty: 1, totalInr: 100000 + 42000 },
      { id: 'ast_sh_07', tag: 'SHD-OS-01', type: 'software', model: 'Windows 11 Pro Retail/CSP License (13x)', qty: 13, totalInr: 172897 },
      { id: 'ast_sh_08', tag: 'SHD-AUD-01', type: 'audio', model: 'Scarlett 2i2 4th Gen + Kali LP-6 + DT 770 Pro + NT1 + Acoustics', qty: 1, totalInr: 75000 + 49000 },
      { id: 'ast_sh_09', tag: 'SHD-FRN-01', type: 'furniture', model: 'Green Soul Zodiac Pro Chair + 150x75cm Desk (13x)', qty: 13, totalInr: 324993 },
      { id: 'ast_sh_10', tag: 'SHD-FRN-02', type: 'furniture', model: '6-Seat Conf Table + Pantry Fridge/Microwave + QA/Tablets/Colorimeter', qty: 1, totalInr: 65000 + 22000 + 97997 + 3502 + 12999 + 18000 },
      { id: 'ast_sh_11', tag: 'SHD-FAC-01', type: 'facility', model: 'Daikin / LG 1.5 Ton 5-Star Inverter Split AC (3x)', qty: 3, totalInr: 174002 },
      { id: 'ast_sh_12', tag: 'SHD-FAC-02', type: 'facility', model: 'Havells 3-Phase DB, Copper Earthing, Partitions, LED & CCTV/RO/Lock', qty: 1, totalInr: 400000 + 55000 },
      { id: 'ast_sh_13', tag: 'SHD-FAC-03', type: 'facility', model: 'Kirloskar / Mahindra Powerol 15 kVA Silent Genset + AMF', qty: 1, totalInr: 500000 },
      { id: 'ast_sh_14', tag: 'SHD-REG-01', type: 'compliance', model: 'Pvt Ltd Incorporation + GST + LUT + Udyam + Trade Licence', qty: 1, totalInr: 50000 },
    ],
    salaryUpgradesInr: {
      per_01: { prevAmountsInr: [100000], nextAmountInr: 90000 },
      per_04: { prevAmountsInr: [48000, 70000], nextAmountInr: 45000 },
      per_06: { prevAmountsInr: [40000], nextAmountInr: 50000 },
      per_09: { prevAmountsInr: [47000, 35000], nextAmountInr: 45000 },
      per_11: { prevAmountsInr: [30000], nextAmountInr: 40000 },
    },
    prevStageAmountsInr: {
      stg_01: 30470000,
      stg_02: 15300000,
      stg_03: 35166000,
    },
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
      hardwareCartAllocatedBudgetInr: Math.round((planExtras.hardwareCartAllocatedBudget ?? 582193800) / 100),
      hardwareSeatPlanBudgetInr: manifestMod.CATEGORY_LOCKED_TOTALS[0]?.incGst ?? 3634975,
    },
  };

  const envelope = await encryptVaultPayload(vaultData, password);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(envelope, null, 2), 'utf8');
  console.log(
    `Sealed ${vaultData.manifestLines.length} hardware lines, ${vaultData.payrollRoles.length} roles, and ${vaultData.pdfStageAllocations.length} stages into ${outFile} (${fs.statSync(outFile).size} bytes).`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
