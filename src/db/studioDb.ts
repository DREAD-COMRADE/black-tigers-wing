import Dexie, { type Table } from 'dexie';
import { z } from 'zod';
import {
  advanceSchema,
  assetSchema,
  bonusSchema,
  defectSchema,
  expenseSchema,
  hardwareCartItemSchema,
  incentiveSchema,
  incomeSchema,
  payrollRunSchema,
  payslipSchema,
  personSchema,
  priceQuoteSchema,
  runningCostSchema,
  salaryChangeSchema,
  stageSchema,
  studioSettingsSchema,
} from '../schemas/models';
import type {
  Advance,
  Asset,
  BaseRecord,
  Bonus,
  ChangeLog,
  Defect,
  Expense,
  HardwareCartItem,
  HardwareCartStatus,
  Incentive,
  Income,
  PayrollRun,
  Payslip,
  Person,
  PriceQuote,
  PushBackupRecord,
  RunningCost,
  SalaryChange,
  Stage,
  StudioBackupPayload,
  StudioSettings,
} from '../types/models';
import { computeHardwareCartLineAmounts } from '../calculations/finance';
import {
  calculatePayslip,
  getPayrollDueDates,
  isPayrollLocked,
  resolveEffectiveGrossForMonth,
} from '../calculations/payroll';
import {
  DEFAULT_STUDIO_NAME,
  createBaselineHardwareCartItems,
  createSeedData,
} from './seedData';
import {
  getUnlockedVault,
  isVaultUnlocked,
  setActiveVaultProfile,
} from '../vault/runtimeVault';
import {
  LEAN_DB,
  MAIN_DB,
  PUSH_TABLES,
  activeDbName,
  getWorkspaceProfileKey,
  isLeanWorkspace,
  listDrafts,
  saveDrafts,
  type Draft,
} from './workspaces';
import { REBALANCED_ART_BY_PERSON_ID } from '../utils/artSpecializations';
import {
  DEPT_CODES,
  ID_PATTERN,
  ROLE_CODES,
  createDefaultEmployeeDirectory,
  extractSequenceNumber,
  isEligibleForOfficialId,
  maxSequenceInCodes,
  nextEmployeeId,
} from '../utils/employeeId';
import {
  DEFAULT_PERFORMANCE_TIERS,
  PDF_STAGE_ALLOCATIONS,
  createDefaultPlanExtras,
} from '../utils/studioPlan';

const DEFAULT_SPEC_VERSION = '2026-12-20-aes256gcm-vault';

function getCurrentSpecVersion(): string {
  return getUnlockedVault()?.specVersion ?? DEFAULT_SPEC_VERSION;
}

export class StudioDexieDB extends Dexie {
  people!: Table<Person, string>;
  salaryChanges!: Table<SalaryChange, string>;
  bonuses!: Table<Bonus, string>;
  incentives!: Table<Incentive, string>;
  payrollRuns!: Table<PayrollRun, string>;
  payslips!: Table<Payslip, string>;
  advances!: Table<Advance, string>;
  incomes!: Table<Income, string>;
  expenses!: Table<Expense, string>;
  runningCosts!: Table<RunningCost, string>;
  assets!: Table<Asset, string>;
  priceQuotes!: Table<PriceQuote, string>;
  hardwareCartItems!: Table<HardwareCartItem, string>;
  defects!: Table<Defect, string>;
  stages!: Table<Stage, string>;
  changeLogs!: Table<ChangeLog, string>;
  settings!: Table<StudioSettings, string>;
  meta!: Table<PushBackupRecord, string>;

  constructor(dbName = 'DreadComradeStudioDB') {
    super(dbName);
    this.version(1).stores({
      people: 'id, employeeCode, status, department, archived',
      salaryChanges: 'id, person, status, effectiveDate, archived',
      bonuses: 'id, person, payMonth, status, archived',
      payrollRuns: 'id, month, status, archived',
      payslips: 'id, run, person, paidDate, dueDate, archived',
      advances: 'id, person, date, archived',
      incomes: 'id, date, type, stage, archived',
      expenses: 'id, date, category, vendor, paidDate, stage, archived',
      runningCosts: 'id, category, frequency, dueDay, archived',
      assets: 'id, tag, type, status, assignedTo, seatTier, archived',
      priceQuotes: 'id, item, shop, dateChecked, inStock, archived',
      defects: 'id, asset, status, severity, reportedDate, archived',
      stages: 'id, name, status, archived',
      changeLogs: 'id, record, field, time',
      settings: 'id',
    });
    this.version(2).stores({
      meta: 'key',
    });
    this.version(3).stores({
      incentives: 'id, person, milestoneKey, stageId, status, payMonth, archived',
    });
    this.version(4).stores({
      hardwareCartItems: 'id, status, category, budgetYear, linkedExpenseId, archived',
    });
  }
}

export function createId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function serializeValue(val: unknown): string {
  if (val === undefined) return '';
  if (val === null) return 'null';
  if (typeof val === 'string') return val;
  return JSON.stringify(val);
}

export class StudioDatabase {
  private db: StudioDexieDB;
  private initialized = false;

  constructor(dbName = 'DreadComradeStudioDB') {
    this.db = new StudioDexieDB(dbName);
  }

  switchDatabase(dbName: string): void {
    this.db = new StudioDexieDB(dbName);
    this.initialized = false;
    setActiveVaultProfile(getWorkspaceProfileKey(dbName));
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('dcs.active', dbName);
      } catch {
        // ignore quota errors
      }
    }
  }

  async ensureSeeded(): Promise<void> {
    if (this.initialized) return;
    if (!isVaultUnlocked()) {
      throw new Error('Admin vault must be decrypted before accessing studio records.');
    }

    const specVersion = getCurrentSpecVersion();
    const vault = getUnlockedVault();
    const existingSettings = await this.db.settings.get('default');
    if (!existingSettings) {
      await this.seedBaseline();
      this.initialized = true;
    } else {
      this.initialized = true;
      const isUpToDateSpec = existingSettings.planExtras?.specVersion === specVersion;

      if (!isUpToDateSpec) {
        const [incCount, expCount, slipCount, scCount, bonCount, existingPeople] =
          await Promise.all([
            this.db.incomes.count(),
            this.db.expenses.count(),
            this.db.payslips.count(),
            this.db.salaryChanges.count(),
            this.db.bonuses.count(),
            this.db.people.toArray(),
          ]);

        const untouchedBaseline =
          incCount === 0 &&
          expCount === 0 &&
          slipCount === 0 &&
          scCount === 0 &&
          bonCount === 0 &&
          existingPeople.every(
            (p) => p.notes.includes('Baseline') || p.notes.includes('Section 5'),
          );

        if (untouchedBaseline) {
          const preservedSeq = Math.max(
            existingSettings.lastEmployeeSequence ?? 0,
            maxSequenceInCodes(existingPeople.map((p) => p.employeeCode)),
          );
          await this.seedBaseline(preservedSeq);
          return;
        }

        // Safely backfill 9-tag 3D Generalist specializations & rebalanced baseline salaries on existing workspaces
        const salaryUpgrades = vault?.salaryUpgradesInr ?? {};
        const peopleToUpdate: Person[] = [];
        for (const p of existingPeople) {
          const artSeat = REBALANCED_ART_BY_PERSON_ID.get(p.id);
          const salaryUpgrade = salaryUpgrades[p.id];
          let nextPerson = p;
          let changed = false;

          if (artSeat && (!p.primarySpecializations || p.primarySpecializations.length === 0)) {
            const hasLegacyTitle = p.role === artSeat.legacyRole;
            nextPerson = {
              ...nextPerson,
              legacyRole: nextPerson.legacyRole ?? artSeat.legacyRole,
              role: hasLegacyTitle && slipCount === 0 ? artSeat.unifiedRole : nextPerson.role,
              primarySpecializations: [...artSeat.primarySpecializations],
              supportSpecializations: [...artSeat.supportSpecializations],
              specializationNotes: nextPerson.specializationNotes ?? artSeat.specializationNotes,
            };
            changed = true;
          }

          if (
            salaryUpgrade &&
            slipCount === 0 &&
            salaryUpgrade.prevAmountsInr.some(
              (amt) => Math.round(nextPerson.monthlyGross / 100) === amt,
            )
          ) {
            nextPerson = {
              ...nextPerson,
              monthlyGross: salaryUpgrade.nextAmountInr * 100,
            };
            changed = true;
          }

          if (p.id === 'per_01' && p.name === 'Game Director (Founder)') {
            nextPerson = { ...nextPerson, name: 'Game Director' };
            changed = true;
          }

          if (changed) {
            peopleToUpdate.push(nextPerson);
          }
        }
        if (peopleToUpdate.length > 0) {
          await this.db.people.bulkPut(peopleToUpdate);
        }

        // Safely migrate untouched Stage 1-3 baselines from vault metadata
        const prevStageMap = vault?.prevStageAmountsInr ?? {};
        const existingStages = await this.db.stages.toArray();
        const stagesToUpdate: Stage[] = [];
        for (const st of existingStages) {
          const prevAmtInr = prevStageMap[st.id];
          const alloc = PDF_STAGE_ALLOCATIONS.find((a) => a.id === st.id);
          if (prevAmtInr !== undefined && alloc && st.amount === prevAmtInr * 100) {
            stagesToUpdate.push({
              ...st,
              amount: alloc.targetAmount,
              notes: `${alloc.window}. ${alloc.notes}`,
              updated: new Date().toISOString(),
            });
          }
        }
        if (stagesToUpdate.length > 0) {
          await this.db.stages.bulkPut(stagesToUpdate);
        }
      }

      let didUpgradeSettings = false;
      if (
        !existingSettings.planExtras ||
        existingSettings.planExtras.hardwareCartAllocatedBudget === undefined ||
        !isUpToDateSpec
      ) {
        await this.getSettings();
        didUpgradeSettings = true;
      }
      if (
        (await this.db.incentives.count()) === 0 &&
        didUpgradeSettings &&
        vault?.modelDefaults?.milestoneBonusPoolPctOfStaffGross !== 0
      ) {
        const seed = createSeedData();
        if (seed.incentives.length > 0) {
          await this.db.incentives.bulkPut(seed.incentives);
        }
      }
      const existingCart = await this.db.hardwareCartItems.toArray();
      const expectedCartCount = createBaselineHardwareCartItems().length;
      if (existingCart.length < expectedCartCount || !isUpToDateSpec) {
        await this.syncBaselineHardwareCart(!isUpToDateSpec);
      }
    }
  }

  async resetToBaseline(confirmReset: boolean): Promise<void> {
    if (!confirmReset) {
      throw new Error('Reset cancelled: confirmation is required before resetting studio data.');
    }
    const existingSettings = await this.db.settings.get('default');
    const existingPeople = await this.db.people.toArray();
    const preservedSeq = Math.max(
      existingSettings?.lastEmployeeSequence ?? 0,
      maxSequenceInCodes(existingPeople.map((p) => p.employeeCode)),
    );
    await this.seedBaseline(preservedSeq);
    await this.logChange('system:baseline', 'reset', 'previous', 'baseline');
    this.initialized = true;
  }

  async clearLedger(confirmClear: boolean): Promise<void> {
    if (!confirmClear) {
      throw new Error('Reset cancelled: confirmation is required before clearing ledger entries.');
    }
    await this.db.transaction(
      'rw',
      [
        this.db.incomes,
        this.db.expenses,
        this.db.payrollRuns,
        this.db.payslips,
        this.db.advances,
        this.db.hardwareCartItems,
      ],
      async () => {
        await Promise.all([
          this.db.incomes.clear(),
          this.db.expenses.clear(),
          this.db.payrollRuns.clear(),
          this.db.payslips.clear(),
          this.db.advances.clear(),
        ]);
        const cartItems = await this.db.hardwareCartItems.toArray();
        const linked = cartItems.filter((item) => item.linkedExpenseId !== null);
        if (linked.length > 0) {
          await this.db.hardwareCartItems.bulkPut(
            linked.map((item) => ({ ...item, linkedExpenseId: null })),
          );
        }
      },
    );
    await this.logChange('money:ledger', 'reset', 'cleared', '0');
  }

  private async seedBaseline(preservedSequence = 0): Promise<void> {
    const seed = createSeedData();
    seed.settings.lastEmployeeSequence = Math.max(
      seed.settings.lastEmployeeSequence,
      preservedSequence,
    );
    await this.db.transaction(
      'rw',
      [
        this.db.settings,
        this.db.people,
        this.db.salaryChanges,
        this.db.bonuses,
        this.db.incentives,
        this.db.payrollRuns,
        this.db.payslips,
        this.db.advances,
        this.db.incomes,
        this.db.expenses,
        this.db.runningCosts,
        this.db.assets,
        this.db.priceQuotes,
        this.db.hardwareCartItems,
        this.db.defects,
        this.db.stages,
        this.db.changeLogs,
      ],
      async () => {
        await Promise.all([
          this.db.settings.clear(),
          this.db.people.clear(),
          this.db.salaryChanges.clear(),
          this.db.bonuses.clear(),
          this.db.incentives.clear(),
          this.db.payrollRuns.clear(),
          this.db.payslips.clear(),
          this.db.advances.clear(),
          this.db.incomes.clear(),
          this.db.expenses.clear(),
          this.db.runningCosts.clear(),
          this.db.assets.clear(),
          this.db.priceQuotes.clear(),
          this.db.hardwareCartItems.clear(),
          this.db.defects.clear(),
          this.db.stages.clear(),
          this.db.changeLogs.clear(),
        ]);

        await this.db.settings.put(seed.settings);
        await this.db.people.bulkPut(seed.people);
        await this.db.assets.bulkPut(seed.assets);
        await this.db.priceQuotes.bulkPut(seed.priceQuotes);
        if (seed.hardwareCartItems.length > 0) {
          await this.db.hardwareCartItems.bulkPut(seed.hardwareCartItems);
        }
        await this.db.runningCosts.bulkPut(seed.runningCosts);
        await this.db.stages.bulkPut(seed.stages);
        if (seed.incentives.length > 0) {
          await this.db.incentives.bulkPut(seed.incentives);
        }
      },
    );
  }

  private async logChange(
    record: string,
    field: string,
    oldValue: unknown,
    newValue: unknown,
  ): Promise<void> {
    const entry: ChangeLog = {
      id: createId('log'),
      record,
      field,
      oldValue: serializeValue(oldValue),
      newValue: serializeValue(newValue),
      time: new Date().toISOString(),
    };
    await this.db.changeLogs.add(entry);
  }

  private async logDiff(
    recordKey: string,
    previous: Record<string, unknown>,
    next: Record<string, unknown>,
  ): Promise<void> {
    const keys = new Set([...Object.keys(previous), ...Object.keys(next)]);
    const logs: ChangeLog[] = [];
    const now = new Date().toISOString();

    for (const key of keys) {
      if (key === 'updated' || key === 'created') continue;
      const oldStr = serializeValue(previous[key]);
      const newStr = serializeValue(next[key]);
      if (oldStr !== newStr) {
        logs.push({
          id: createId('log'),
          record: recordKey,
          field: key,
          oldValue: oldStr,
          newValue: newStr,
          time: now,
        });
      }
    }

    if (logs.length > 0) {
      await this.db.changeLogs.bulkAdd(logs);
    }
  }

  private async insertEntity<T extends BaseRecord>(
    table: Table<T, string>,
    schema: z.ZodType<T>,
    prefix: string,
    recordLabel: string,
    data: Omit<T, keyof BaseRecord> & Partial<BaseRecord>,
  ): Promise<T> {
    await this.ensureSeeded();
    const now = new Date().toISOString();
    const candidate = {
      notes: '',
      attachments: [],
      archived: false,
      ...data,
      id: data.id ?? createId(prefix),
      created: data.created ?? now,
      updated: now,
    } as unknown as T;

    const validated = schema.parse(candidate);
    await table.add(validated);
    await this.logChange(`${recordLabel}:${validated.id}`, 'create', '', validated);
    return validated;
  }

  private async updateEntity<T extends BaseRecord>(
    table: Table<T, string>,
    schema: z.ZodType<T>,
    recordLabel: string,
    id: string,
    patch: Partial<T>,
  ): Promise<T> {
    await this.ensureSeeded();
    const existing = await table.get(id);
    if (!existing) {
      throw new Error(`${recordLabel} (${id}) not found.`);
    }

    const candidate = {
      ...existing,
      ...patch,
      id: existing.id,
      created: existing.created,
      updated: new Date().toISOString(),
    } as T;

    const validated = schema.parse(candidate);
    await table.put(validated);
    await this.logDiff(
      `${recordLabel}:${id}`,
      existing as unknown as Record<string, unknown>,
      validated as unknown as Record<string, unknown>,
    );
    return validated;
  }

  // --- Settings ---
  async getSettings(): Promise<StudioSettings> {
    await this.ensureSeeded();
    const s = await this.db.settings.get('default');
    if (!s) throw new Error('Studio settings missing.');

    const specVersion = getCurrentSpecVersion();
    const cartBudgetPaise =
      (getUnlockedVault()?.planDefaults.hardwareCartAllocatedBudgetInr ?? 0) * 100;
    const basePlan = s.planExtras ?? createDefaultPlanExtras();
    const mergedPlan = {
      ...basePlan,
      meritPoolPercent: basePlan.meritPoolPercent ?? 9,
      performanceTiers: basePlan.performanceTiers ?? DEFAULT_PERFORMANCE_TIERS,
      hardwareCartAllocatedBudget: basePlan.hardwareCartAllocatedBudget ?? cartBudgetPaise,
      specVersion,
    };

    const existingDir = s.employeeDirectory ?? createDefaultEmployeeDirectory();
    const mergedDirectory = {
      departments: { ...DEPT_CODES, ...existingDir.departments },
      roles: { ...ROLE_CODES, ...existingDir.roles },
    };

    const migratedStudioName =
      s.studioName === 'Dread Comrade Studios' || s.studioName === 'Black Tigers Wing'
        ? DEFAULT_STUDIO_NAME
        : s.studioName;
    const migratedPasscodeHash = s.passcodeHash;

    const normalized = studioSettingsSchema.parse({
      ...s,
      studioName: migratedStudioName,
      passcodeHash: migratedPasscodeHash,
      lastEmployeeSequence: s.lastEmployeeSequence ?? 0,
      employeeDirectory: mergedDirectory,
      planExtras: mergedPlan,
    });

    const missingNewRoles = Object.keys(ROLE_CODES).some(
      (role) => !s.employeeDirectory?.roles?.[role],
    );

    if (
      migratedStudioName !== s.studioName ||
      migratedPasscodeHash !== s.passcodeHash ||
      !s.employeeDirectory ||
      missingNewRoles ||
      s.lastEmployeeSequence === undefined ||
      !s.planExtras ||
      s.planExtras.meritPoolPercent === undefined ||
      s.planExtras.hardwareCartAllocatedBudget === undefined ||
      s.planExtras.specVersion !== specVersion
    ) {
      await this.db.settings.put(normalized);
    }
    return normalized;
  }

  async updateSettings(patch: Partial<StudioSettings>): Promise<StudioSettings> {
    await this.ensureSeeded();
    const existing = await this.getSettings();
    const next = studioSettingsSchema.parse({
      ...existing,
      ...patch,
      id: 'default',
    });
    await this.db.settings.put(next);
    await this.logDiff(
      'settings:default',
      existing as unknown as Record<string, unknown>,
      next as unknown as Record<string, unknown>,
    );
    return next;
  }

  // --- People ---
  async listPeople(includeArchived = false): Promise<Person[]> {
    await this.ensureSeeded();
    const all = await this.db.people.toArray();
    return includeArchived ? all : all.filter((p) => !p.archived);
  }

  async createPerson(
    data: Omit<Person, keyof BaseRecord> & Partial<BaseRecord>,
  ): Promise<Person> {
    await this.ensureSeeded();
    const allPeople = await this.db.people.toArray();
    if (allPeople.some((p) => p.employeeCode === data.employeeCode)) {
      throw new Error(`Duplicate employee ID "${data.employeeCode}" is not allowed.`);
    }
    if (ID_PATTERN.test(data.employeeCode)) {
      const check = isEligibleForOfficialId(data);
      if (!check.eligible) {
        throw new Error(check.reason ?? 'Person is not eligible for an official ID.');
      }
      const seq = extractSequenceNumber(data.employeeCode);
      const settings = await this.getSettings();
      if (seq > settings.lastEmployeeSequence) {
        await this.updateSettings({ lastEmployeeSequence: seq });
      }
    }
    return this.insertEntity(this.db.people, personSchema, 'per', 'person', data);
  }

  async updatePerson(id: string, patch: Partial<Person>): Promise<Person> {
    await this.ensureSeeded();
    const existing = await this.db.people.get(id);
    if (!existing) throw new Error(`person (${id}) not found.`);
    if (patch.employeeCode !== undefined && patch.employeeCode !== existing.employeeCode) {
      throw new Error(
        'Employee IDs cannot be typed or edited by hand. Use Issue Official ID when eligible.',
      );
    }
    return this.updateEntity(this.db.people, personSchema, 'person', id, patch);
  }

  async issueOfficialEmployeeId(
    personId: string,
    asOfDate: string = new Date().toISOString().slice(0, 10),
  ): Promise<{ person: Person; code: string }> {
    await this.ensureSeeded();
    const existing = await this.db.people.get(personId);
    if (!existing) throw new Error(`Person (${personId}) not found.`);
    if (ID_PATTERN.test(existing.employeeCode)) {
      throw new Error(`Official ID (${existing.employeeCode}) is already issued and cannot be changed.`);
    }

    const eligibility = isEligibleForOfficialId(existing, asOfDate);
    if (!eligibility.eligible) {
      throw new Error(eligibility.reason ?? 'Not eligible for an official ID.');
    }

    const settings = await this.getSettings();
    const allPeople = await this.db.people.toArray();
    const allCodes = allPeople.map((p) => p.employeeCode);

    const code = nextEmployeeId(
      allCodes,
      existing.department,
      existing.role,
      existing.joinDate,
      {
        directory: settings.employeeDirectory,
        minSequence: settings.lastEmployeeSequence,
      },
    );

    if (allCodes.includes(code)) {
      throw new Error(`Duplicate employee ID "${code}" detected.`);
    }

    const seq = extractSequenceNumber(code);
    await this.updateSettings({
      lastEmployeeSequence: Math.max(settings.lastEmployeeSequence, seq),
    });

    const updated = await this.updateEntity(
      this.db.people,
      personSchema,
      'person',
      personId,
      { employeeCode: code },
    );
    return { person: updated, code };
  }

  // --- Salary Changes ---
  async listSalaryChanges(personId?: string): Promise<SalaryChange[]> {
    await this.ensureSeeded();
    const all = await this.db.salaryChanges.toArray();
    return personId ? all.filter((s) => s.person === personId && !s.archived) : all.filter((s) => !s.archived);
  }

  async proposeSalaryChange(
    data: Omit<SalaryChange, keyof BaseRecord | 'status' | 'decidedOn'> & Partial<BaseRecord>,
  ): Promise<SalaryChange> {
    return this.insertEntity(
      this.db.salaryChanges,
      salaryChangeSchema,
      'sal',
      'salaryChange',
      {
        ...data,
        status: 'proposed',
        decidedOn: null,
      },
    );
  }

  async decideSalaryChange(
    id: string,
    decision: 'approved' | 'rejected',
    decidedOn: string = new Date().toISOString().slice(0, 10),
  ): Promise<SalaryChange> {
    await this.ensureSeeded();
    const existing = await this.db.salaryChanges.get(id);
    if (!existing) throw new Error(`Salary change (${id}) not found.`);
    if (existing.status !== 'proposed') {
      throw new Error(`Salary change (${id}) is already ${existing.status}.`);
    }

    const updated = await this.updateEntity(
      this.db.salaryChanges,
      salaryChangeSchema,
      'salaryChange',
      id,
      { status: decision, decidedOn },
    );

    // Note: if approved and effectiveDate is already current or past, update Person.monthlyGross
    // Future-dated raises do NOT alter earlier payslips; resolveEffectiveGrossForMonth handles month lookup.
    const currentMonth = decidedOn.slice(0, 7);
    if (decision === 'approved' && updated.effectiveDate.slice(0, 7) <= currentMonth) {
      await this.updatePerson(updated.person, { monthlyGross: updated.newGross });
    }

    return updated;
  }

  // --- Bonuses ---
  async listBonuses(): Promise<Bonus[]> {
    await this.ensureSeeded();
    return (await this.db.bonuses.toArray()).filter((b) => !b.archived);
  }

  async createBonus(
    data: Omit<Bonus, keyof BaseRecord> & Partial<BaseRecord>,
  ): Promise<Bonus> {
    return this.insertEntity(this.db.bonuses, bonusSchema, 'bon', 'bonus', data);
  }

  async updateBonus(id: string, patch: Partial<Bonus>): Promise<Bonus> {
    const existing = await this.db.bonuses.get(id);
    if (!existing) throw new Error(`Bonus (${id}) not found.`);
    if (existing.status === 'paid') {
      throw new Error('Paid bonus cannot be edited. Create a reversal/adjustment instead.');
    }
    return this.updateEntity(this.db.bonuses, bonusSchema, 'bonus', id, patch);
  }

  // --- Milestone Incentives ---
  async listIncentives(): Promise<Incentive[]> {
    await this.ensureSeeded();
    return (await this.db.incentives.toArray()).filter((i) => !i.archived);
  }

  async createIncentive(
    data: Omit<Incentive, keyof BaseRecord> & Partial<BaseRecord>,
  ): Promise<Incentive> {
    return this.insertEntity(this.db.incentives, incentiveSchema, 'inc', 'incentive', data);
  }

  async updateIncentive(id: string, patch: Partial<Incentive>): Promise<Incentive> {
    return this.updateEntity(this.db.incentives, incentiveSchema, 'incentive', id, patch);
  }

  async approveIncentiveToBonus(incentiveId: string): Promise<{ incentive: Incentive; bonus: Bonus }> {
    await this.ensureSeeded();
    const existing = await this.db.incentives.get(incentiveId);
    if (!existing) throw new Error(`Incentive (${incentiveId}) not found.`);
    if (existing.status === 'forfeited') {
      throw new Error('Forfeited incentive cannot be approved for payout.');
    }
    const incentive = await this.updateIncentive(incentiveId, { status: 'approved' });
    const bonus = await this.createBonus({
      person: incentive.person,
      amount: incentive.targetAmount,
      trigger: `${incentive.milestoneLabel} — ${incentive.trigger}`,
      payMonth: incentive.payMonth,
      status: 'approved',
      notes: `Issued from incentive tracker (${incentive.id})`,
    });
    return { incentive, bonus };
  }

  // --- Payroll Runs & Payslips (Safety rules enforced) ---
  async listPayrollRuns(): Promise<PayrollRun[]> {
    await this.ensureSeeded();
    return (await this.db.payrollRuns.toArray()).filter((r) => !r.archived);
  }

  async listPayslips(runId?: string): Promise<Payslip[]> {
    await this.ensureSeeded();
    const all = (await this.db.payslips.toArray()).filter((p) => !p.archived);
    return runId ? all.filter((p) => p.run === runId) : all;
  }

  async generatePayrollDraft(
    month: string,
    unpaidDaysByPerson: Record<string, number> = {},
    options?: { applyRetention?: boolean },
  ): Promise<{ run: PayrollRun; payslips: Payslip[] }> {
    await this.ensureSeeded();
    const existingRuns = await this.db.payrollRuns
      .where('month')
      .equals(month)
      .filter((r) => !r.archived && !r.reversedByRunId)
      .toArray();

    const lockedExisting = existingRuns.find((r) => isPayrollLocked(r));
    if (lockedExisting) {
      throw new Error(
        `Payroll for ${month} is already ${lockedExisting.status} and locked. Corrections require an adjustment entry.`,
      );
    }

    // Remove previous draft for this month if regenerating
    for (const draft of existingRuns) {
      const oldSlips = await this.db.payslips.where('run').equals(draft.id).toArray();
      for (const s of oldSlips) {
        await this.db.payslips.delete(s.id);
      }
      await this.db.payrollRuns.delete(draft.id);
    }

    const settings = await this.getSettings();
    const people = await this.listPeople();
    const salaryChanges = await this.listSalaryChanges();
    const bonuses = await this.listBonuses();
    const advances = await this.listAdvances();
    const { salaryDueDate } = getPayrollDueDates(month, settings.rates);

    const applyRetention = Boolean(options?.applyRetention);

    const run = await this.insertEntity(
      this.db.payrollRuns,
      payrollRunSchema,
      'run',
      'payrollRun',
      {
        month,
        status: 'draft',
        approvedOn: null,
        retentionApplied: applyRetention,
      },
    );

    const payslips: Payslip[] = [];
    for (const person of people) {
      if (person.status === 'exited' || person.status === 'planned') continue;

      const effectiveGross = resolveEffectiveGrossForMonth(person, salaryChanges, month);
      const bonus = bonuses
        .filter(
          (b) =>
            b.person === person.id &&
            b.payMonth === month &&
            (b.status === 'approved' || b.status === 'planned'),
        )
        .reduce((sum, b) => sum + b.amount, 0);

      const advanceRecovery = advances
        .filter((a) => a.person === person.id && a.balance > 0)
        .reduce((sum, a) => sum + Math.min(a.balance, a.monthlyRecovery), 0);

      const calc = calculatePayslip({
        person,
        month,
        rates: settings.rates,
        unpaidDays: unpaidDaysByPerson[person.id] ?? 0,
        bonus,
        advanceRecovery,
        effectiveMonthlyGross: effectiveGross,
        applyRetention,
      });

      if (calc.activeDays === 0) continue;

      const slip = await this.insertEntity(
        this.db.payslips,
        payslipSchema,
        'ps',
        'payslip',
        {
          run: run.id,
          person: person.id,
          monthlyGrossSnapshot: calc.monthlyGross,
          basicPercentSnapshot: calc.basicPercent,
          earnedGross: calc.earnedGross,
          bonus: calc.bonus,
          employeePF: calc.employeePF,
          employerPF: calc.employerPF,
          professionalTax: calc.professionalTax,
          TDS: calc.TDS,
          unpaidDays: calc.unpaidDays,
          daysInMonth: calc.daysInMonth,
          unpaidAmount: calc.unpaidAmount,
          advanceRecovery: calc.advanceRecovery,
          otherDeduction: calc.otherDeduction,
          retentionHoldback: calc.retentionHoldback,
          net: calc.net,
          dueDate: salaryDueDate,
          paidDate: null,
          paymentRef: null,
        },
      );

      payslips.push(slip);
    }

    return { run, payslips };
  }

  async updateDraftPayslip(
    payslipId: string,
    patch: Partial<
      Pick<
        Payslip,
        'unpaidDays' | 'bonus' | 'TDS' | 'advanceRecovery' | 'otherDeduction' | 'notes'
      >
    >,
  ): Promise<Payslip> {
    await this.ensureSeeded();
    const existing = await this.db.payslips.get(payslipId);
    if (!existing) throw new Error(`Payslip (${payslipId}) not found.`);

    const run = await this.db.payrollRuns.get(existing.run);
    if (!run) throw new Error(`Payroll run (${existing.run}) not found.`);

    if (isPayrollLocked(run) || existing.paidDate !== null) {
      throw new Error(
        'Approved or paid payslips cannot be edited or deleted. Create an adjustment entry instead.',
      );
    }

    const otherDeduction =
      patch.otherDeduction !== undefined ? patch.otherDeduction : existing.otherDeduction;
    if (otherDeduction && otherDeduction.amount !== 0) {
      if (!otherDeduction.type.trim() || !otherDeduction.reason.trim()) {
        throw new Error('Every deduction needs both a type and a reason.');
      }
    }

    const person = await this.db.people.get(existing.person);
    if (!person) throw new Error(`Person (${existing.person}) not found.`);
    const settings = await this.getSettings();

    const calc = calculatePayslip({
      person: {
        ...person,
        monthlyGross: existing.monthlyGrossSnapshot,
        basicPercent: existing.basicPercentSnapshot,
      },
      month: run.month,
      rates: settings.rates,
      unpaidDays: patch.unpaidDays ?? existing.unpaidDays,
      bonus: patch.bonus ?? existing.bonus,
      tdsOverride: patch.TDS ?? existing.TDS,
      advanceRecovery: patch.advanceRecovery ?? existing.advanceRecovery,
      otherDeduction,
      applyRetention: Boolean(run.retentionApplied) || (existing.retentionHoldback ?? 0) > 0,
    });

    return this.updateEntity(this.db.payslips, payslipSchema, 'payslip', payslipId, {
      unpaidDays: calc.unpaidDays,
      unpaidAmount: calc.unpaidAmount,
      earnedGross: calc.earnedGross,
      bonus: calc.bonus,
      employeePF: calc.employeePF,
      employerPF: calc.employerPF,
      professionalTax: calc.professionalTax,
      TDS: calc.TDS,
      advanceRecovery: calc.advanceRecovery,
      otherDeduction: calc.otherDeduction,
      retentionHoldback: calc.retentionHoldback,
      net: calc.net,
      notes: patch.notes ?? existing.notes,
    });
  }

  async deletePayslip(payslipId: string): Promise<void> {
    await this.ensureSeeded();
    const existing = await this.db.payslips.get(payslipId);
    if (!existing) throw new Error(`Payslip (${payslipId}) not found.`);
    const run = await this.db.payrollRuns.get(existing.run);
    if ((run && isPayrollLocked(run)) || existing.paidDate !== null) {
      throw new Error('Approved or paid payslips cannot be deleted.');
    }
    await this.db.payslips.delete(payslipId);
    await this.logChange(`payslip:${payslipId}`, 'delete', existing, 'deleted');
  }

  async approvePayrollRun(
    runId: string,
    approvedOn: string = new Date().toISOString().slice(0, 10),
  ): Promise<PayrollRun> {
    await this.ensureSeeded();
    const existing = await this.db.payrollRuns.get(runId);
    if (!existing) throw new Error(`Payroll run (${runId}) not found.`);
    if (existing.status !== 'draft') {
      throw new Error(`Payroll run (${runId}) is already ${existing.status}.`);
    }
    return this.updateEntity(this.db.payrollRuns, payrollRunSchema, 'payrollRun', runId, {
      status: 'approved',
      approvedOn,
    });
  }

  async markPayrollRunPaid(
    runId: string,
    paidDate: string,
    paymentRef: string,
  ): Promise<PayrollRun> {
    await this.ensureSeeded();
    const existing = await this.db.payrollRuns.get(runId);
    if (!existing) throw new Error(`Payroll run (${runId}) not found.`);
    if (existing.status !== 'approved') {
      throw new Error('Payroll run must be approved before marking as paid.');
    }
    if (!paymentRef.trim()) {
      throw new Error('Payment reference is required when marking payroll paid.');
    }

    const slips = await this.listPayslips(runId);
    for (const slip of slips) {
      await this.updateEntity(this.db.payslips, payslipSchema, 'payslip', slip.id, {
        paidDate,
        paymentRef,
      });

      if (slip.advanceRecovery > 0) {
        const personAdvances = (await this.listAdvances()).filter(
          (a) => a.person === slip.person && a.balance > 0,
        );
        let remainingToRecover = slip.advanceRecovery;
        for (const adv of personAdvances) {
          if (remainingToRecover <= 0) break;
          const deduct = Math.min(adv.balance, remainingToRecover);
          await this.updateEntity(this.db.advances, advanceSchema, 'advance', adv.id, {
            balance: adv.balance - deduct,
          });
          remainingToRecover -= deduct;
        }
      }
    }

    return this.updateEntity(this.db.payrollRuns, payrollRunSchema, 'payrollRun', runId, {
      status: 'paid',
    });
  }

  async createPayslipAdjustment(params: {
    adjustsPayslipId: string;
    reason: string;
    netDelta: number;
    earnedGrossDelta?: number;
    bonusDelta?: number;
    otherDeduction?: { type: string; reason: string; amount: number } | null;
    dueDate: string;
  }): Promise<Payslip> {
    await this.ensureSeeded();
    if (!params.reason.trim()) {
      throw new Error('Adjustment reason is required.');
    }
    const target = await this.db.payslips.get(params.adjustsPayslipId);
    if (!target) throw new Error(`Target payslip (${params.adjustsPayslipId}) not found.`);

    return this.insertEntity(this.db.payslips, payslipSchema, 'ps_adj', 'payslip', {
      run: target.run,
      person: target.person,
      monthlyGrossSnapshot: target.monthlyGrossSnapshot,
      basicPercentSnapshot: target.basicPercentSnapshot,
      earnedGross: params.earnedGrossDelta ?? 0,
      bonus: params.bonusDelta ?? 0,
      employeePF: 0,
      employerPF: 0,
      professionalTax: 0,
      TDS: 0,
      unpaidDays: 0,
      daysInMonth: target.daysInMonth,
      unpaidAmount: 0,
      advanceRecovery: 0,
      otherDeduction: params.otherDeduction ?? null,
      net: params.netDelta,
      dueDate: params.dueDate,
      paidDate: null,
      paymentRef: null,
      isAdjustment: true,
      adjustsPayslipId: target.id,
      adjustmentReason: params.reason,
      notes: `Adjustment for ${target.id}: ${params.reason}`,
    });
  }

  // --- Advances ---
  async listAdvances(): Promise<Advance[]> {
    await this.ensureSeeded();
    return (await this.db.advances.toArray()).filter((a) => !a.archived);
  }

  async createAdvance(
    data: Omit<Advance, keyof BaseRecord> & Partial<BaseRecord>,
  ): Promise<Advance> {
    return this.insertEntity(this.db.advances, advanceSchema, 'adv', 'advance', data);
  }

  // --- Income ---
  async listIncomes(includeArchived = false): Promise<Income[]> {
    await this.ensureSeeded();
    const all = await this.db.incomes.toArray();
    return includeArchived ? all : all.filter((i) => !i.archived);
  }

  async createIncome(
    data: Omit<Income, keyof BaseRecord> & Partial<BaseRecord>,
  ): Promise<Income> {
    return this.insertEntity(this.db.incomes, incomeSchema, 'inc', 'income', data);
  }

  async updateIncome(id: string, patch: Partial<Income>): Promise<Income> {
    return this.updateEntity(this.db.incomes, incomeSchema, 'income', id, patch);
  }

  // --- Expenses (Paid expense cannot be edited/deleted, only reversed with reason) ---
  async listExpenses(includeArchived = false): Promise<Expense[]> {
    await this.ensureSeeded();
    const all = await this.db.expenses.toArray();
    return includeArchived ? all : all.filter((e) => !e.archived);
  }

  async createExpense(
    data: Omit<Expense, keyof BaseRecord> & Partial<BaseRecord>,
  ): Promise<Expense> {
    return this.insertEntity(this.db.expenses, expenseSchema, 'exp', 'expense', data);
  }

  async updateExpense(id: string, patch: Partial<Expense>): Promise<Expense> {
    await this.ensureSeeded();
    const existing = await this.db.expenses.get(id);
    if (!existing) throw new Error(`Expense (${id}) not found.`);
    if (existing.paidDate !== null) {
      throw new Error('Paid expenses cannot be edited or deleted. Reverse with a reason instead.');
    }
    return this.updateEntity(this.db.expenses, expenseSchema, 'expense', id, patch);
  }

  async reverseExpense(id: string, reason: string, date: string): Promise<Expense> {
    await this.ensureSeeded();
    if (!reason.trim()) {
      throw new Error('Reversal reason is required.');
    }
    const existing = await this.db.expenses.get(id);
    if (!existing) throw new Error(`Expense (${id}) not found.`);

    return this.insertEntity(this.db.expenses, expenseSchema, 'exp_rev', 'expense', {
      date,
      amount: -existing.amount,
      GST: -existing.GST,
      category: existing.category,
      vendor: existing.vendor,
      paymentMethod: existing.paymentMethod,
      invoiceNo: existing.invoiceNo ? `REV-${existing.invoiceNo}` : 'REVERSAL',
      paidDate: existing.paidDate ? date : null,
      stage: existing.stage ?? null,
      runningCostId: existing.runningCostId ?? null,
      reversedExpenseId: existing.id,
      reversalReason: reason,
      notes: `Reversal of ${existing.id}: ${reason}`,
    });
  }

  // --- Running Costs ---
  async listRunningCosts(includeArchived = false): Promise<RunningCost[]> {
    await this.ensureSeeded();
    const all = await this.db.runningCosts.toArray();
    return includeArchived ? all : all.filter((r) => !r.archived);
  }

  async createRunningCost(
    data: Omit<RunningCost, keyof BaseRecord> & Partial<BaseRecord>,
  ): Promise<RunningCost> {
    return this.insertEntity(
      this.db.runningCosts,
      runningCostSchema,
      'rc',
      'runningCost',
      data,
    );
  }

  async updateRunningCost(id: string, patch: Partial<RunningCost>): Promise<RunningCost> {
    return this.updateEntity(this.db.runningCosts, runningCostSchema, 'runningCost', id, patch);
  }

  // --- Assets ---
  async listAssets(includeArchived = false): Promise<Asset[]> {
    await this.ensureSeeded();
    const all = await this.db.assets.toArray();
    return includeArchived ? all : all.filter((a) => !a.archived);
  }

  async createAsset(
    data: Omit<Asset, keyof BaseRecord> & Partial<BaseRecord>,
  ): Promise<Asset> {
    return this.insertEntity(this.db.assets, assetSchema, 'ast', 'asset', data);
  }

  async updateAsset(id: string, patch: Partial<Asset>): Promise<Asset> {
    return this.updateEntity(this.db.assets, assetSchema, 'asset', id, patch);
  }

  // --- Price Quotes ---
  async listPriceQuotes(): Promise<PriceQuote[]> {
    await this.ensureSeeded();
    return (await this.db.priceQuotes.toArray()).filter((q) => !q.archived);
  }

  async createPriceQuote(
    data: Omit<PriceQuote, keyof BaseRecord> & Partial<BaseRecord>,
  ): Promise<PriceQuote> {
    return this.insertEntity(
      this.db.priceQuotes,
      priceQuoteSchema,
      'q',
      'priceQuote',
      data,
    );
  }

  // --- Hardware Procurement Cart ---
  async listHardwareCartItems(): Promise<HardwareCartItem[]> {
    await this.ensureSeeded();
    return (await this.db.hardwareCartItems.toArray()).filter((c) => !c.archived);
  }

  async createHardwareCartItem(
    data: Omit<HardwareCartItem, keyof BaseRecord> & Partial<BaseRecord>,
  ): Promise<HardwareCartItem> {
    return this.insertEntity(
      this.db.hardwareCartItems,
      hardwareCartItemSchema,
      'cart',
      'hardwareCartItem',
      data,
    );
  }

  async updateHardwareCartItem(
    id: string,
    patch: Partial<HardwareCartItem>,
  ): Promise<HardwareCartItem> {
    return this.updateEntity(
      this.db.hardwareCartItems,
      hardwareCartItemSchema,
      'hardwareCartItem',
      id,
      patch,
    );
  }

  /**
   * Adds any missing brand-specific baseline parts into Procurement Cart without
   * overwriting items the owner already edited, unless upgradeUneditedStarter is true.
   */
  async syncBaselineHardwareCart(upgradeUneditedStarter = false): Promise<number> {
    const baseline = createBaselineHardwareCartItems();
    const existing = await this.db.hardwareCartItems.toArray();
    const byId = new Map(existing.map((c) => [c.id, c]));
    const toPut: HardwareCartItem[] = [];

    for (const item of baseline) {
      const cur = byId.get(item.id);
      if (!cur) {
        toPut.push(item);
      } else if (
        upgradeUneditedStarter &&
        cur.status === 'draft' &&
        !cur.productLink &&
        !cur.vendorName
      ) {
        // Only backfill link & vendor if user hasn't entered one, preserving user prices/notes/qty
        toPut.push({
          ...cur,
          vendorName: item.vendorName,
          productLink: item.productLink,
          notes:
            cur.notes.startsWith('[LOCKED Cat') && item.notes.includes('http')
              ? item.notes
              : cur.notes,
        });
      } else if (!cur.productLink.trim() && item.productLink) {
        toPut.push({
          ...cur,
          vendorName: cur.vendorName || item.vendorName,
          productLink: item.productLink,
        });
      }
    }

    if (toPut.length > 0) {
      await this.db.hardwareCartItems.bulkPut(toPut);
    }
    return toPut.length;
  }

  async transitionHardwareCartStatus(
    id: string,
    nextStatus: HardwareCartStatus,
    receivedDate: string = new Date().toISOString().slice(0, 10),
  ): Promise<{ item: HardwareCartItem; createdExpenseId: string | null }> {
    await this.ensureSeeded();
    const existing = await this.db.hardwareCartItems.get(id);
    if (!existing) throw new Error(`Cart item (${id}) not found.`);

    let linkedExpenseId = existing.linkedExpenseId ?? null;
    let createdExpenseId: string | null = null;

    if (nextStatus === 'received' && !linkedExpenseId) {
      const { lineSubtotalExGst: subtotalExGst, lineGst: gstAmount } =
        computeHardwareCartLineAmounts(existing);
      const expense = await this.createExpense({
        date: receivedDate,
        vendor: existing.vendorName.trim() || 'Hardware Vendor',
        category: 'Hardware & Peripherals',
        amount: subtotalExGst,
        GST: gstAmount,
        paymentMethod: 'Bank Transfer',
        invoiceNo: `CART-${existing.id.toUpperCase()}`,
        paidDate: receivedDate,
        stage: 'stg_01',
        notes: `Received from Hardware Cart: ${existing.componentName} (x${existing.quantity})`,
      });
      linkedExpenseId = expense.id;
      createdExpenseId = expense.id;
    }

    const item = await this.updateHardwareCartItem(id, {
      status: nextStatus,
      linkedExpenseId,
    });
    return { item, createdExpenseId };
  }

  // --- Defects ---
  async listDefects(): Promise<Defect[]> {
    await this.ensureSeeded();
    return (await this.db.defects.toArray()).filter((d) => !d.archived);
  }

  async createDefect(
    data: Omit<Defect, keyof BaseRecord> & Partial<BaseRecord>,
  ): Promise<Defect> {
    return this.insertEntity(this.db.defects, defectSchema, 'def', 'defect', data);
  }

  async updateDefect(id: string, patch: Partial<Defect>): Promise<Defect> {
    return this.updateEntity(this.db.defects, defectSchema, 'defect', id, patch);
  }

  // --- Stages ---
  async listStages(): Promise<Stage[]> {
    await this.ensureSeeded();
    return (await this.db.stages.toArray()).filter((s) => !s.archived);
  }

  async updateStage(id: string, patch: Partial<Stage>): Promise<Stage> {
    return this.updateEntity(this.db.stages, stageSchema, 'stage', id, patch);
  }

  // --- ChangeLogs ---
  async listChangeLogs(limit = 200): Promise<ChangeLog[]> {
    await this.ensureSeeded();
    const logs = await this.db.changeLogs.orderBy('time').reverse().limit(limit).toArray();
    return logs;
  }

  // --- Backup & Restore ---
  async exportBackup(): Promise<StudioBackupPayload> {
    await this.ensureSeeded();
    const settings = await this.getSettings();
    const exportedAt = new Date().toISOString();

    const payload: StudioBackupPayload = {
      version: 1,
      exportedAt,
      settings: { ...settings, lastBackupAt: exportedAt },
      people: await this.db.people.toArray(),
      salaryChanges: await this.db.salaryChanges.toArray(),
      bonuses: await this.db.bonuses.toArray(),
      incentives: await this.db.incentives.toArray(),
      payrollRuns: await this.db.payrollRuns.toArray(),
      payslips: await this.db.payslips.toArray(),
      advances: await this.db.advances.toArray(),
      incomes: await this.db.incomes.toArray(),
      expenses: await this.db.expenses.toArray(),
      runningCosts: await this.db.runningCosts.toArray(),
      assets: await this.db.assets.toArray(),
      priceQuotes: await this.db.priceQuotes.toArray(),
      hardwareCartItems: await this.db.hardwareCartItems.toArray(),
      defects: await this.db.defects.toArray(),
      stages: await this.db.stages.toArray(),
      changeLogs: await this.db.changeLogs.toArray(),
    };

    await this.db.settings.put({ ...settings, lastBackupAt: exportedAt });
    return payload;
  }

  async restoreBackup(payload: StudioBackupPayload, confirmRestore: boolean): Promise<void> {
    if (!confirmRestore) {
      throw new Error('Restore cancelled: confirmation is required before overwriting studio data.');
    }
    if (payload.version !== 1) {
      throw new Error('Unsupported backup file version.');
    }
    const parsedSettings = studioSettingsSchema.parse(payload.settings);
    const existingSettings = await this.db.settings.get('default');
    const existingPeople = await this.db.people.toArray();
    const preservedSeq = Math.max(
      existingSettings?.lastEmployeeSequence ?? 0,
      maxSequenceInCodes(existingPeople.map((p) => p.employeeCode)),
      parsedSettings.lastEmployeeSequence ?? 0,
      maxSequenceInCodes((payload.people ?? []).map((p) => p.employeeCode)),
    );
    const mergedSettings: StudioSettings = {
      ...parsedSettings,
      lastEmployeeSequence: preservedSeq,
    };

    await this.db.transaction(
      'rw',
      [
        this.db.settings,
        this.db.people,
        this.db.salaryChanges,
        this.db.bonuses,
        this.db.incentives,
        this.db.payrollRuns,
        this.db.payslips,
        this.db.advances,
        this.db.incomes,
        this.db.expenses,
        this.db.runningCosts,
        this.db.assets,
        this.db.priceQuotes,
        this.db.hardwareCartItems,
        this.db.defects,
        this.db.stages,
        this.db.changeLogs,
      ],
      async () => {
        await Promise.all([
          this.db.settings.clear(),
          this.db.people.clear(),
          this.db.salaryChanges.clear(),
          this.db.bonuses.clear(),
          this.db.incentives.clear(),
          this.db.payrollRuns.clear(),
          this.db.payslips.clear(),
          this.db.advances.clear(),
          this.db.incomes.clear(),
          this.db.expenses.clear(),
          this.db.runningCosts.clear(),
          this.db.assets.clear(),
          this.db.priceQuotes.clear(),
          this.db.hardwareCartItems.clear(),
          this.db.defects.clear(),
          this.db.stages.clear(),
          this.db.changeLogs.clear(),
        ]);

        await this.db.settings.put(mergedSettings);
        if (payload.people.length) await this.db.people.bulkPut(payload.people);
        if (payload.salaryChanges.length) await this.db.salaryChanges.bulkPut(payload.salaryChanges);
        if (payload.bonuses.length) await this.db.bonuses.bulkPut(payload.bonuses);
        if (payload.incentives?.length) await this.db.incentives.bulkPut(payload.incentives);
        if (payload.payrollRuns.length) await this.db.payrollRuns.bulkPut(payload.payrollRuns);
        if (payload.payslips.length) await this.db.payslips.bulkPut(payload.payslips);
        if (payload.advances.length) await this.db.advances.bulkPut(payload.advances);
        if (payload.incomes.length) await this.db.incomes.bulkPut(payload.incomes);
        if (payload.expenses.length) await this.db.expenses.bulkPut(payload.expenses);
        if (payload.runningCosts.length) await this.db.runningCosts.bulkPut(payload.runningCosts);
        if (payload.assets.length) await this.db.assets.bulkPut(payload.assets);
        if (payload.priceQuotes.length) await this.db.priceQuotes.bulkPut(payload.priceQuotes);
        if (payload.hardwareCartItems?.length) await this.db.hardwareCartItems.bulkPut(payload.hardwareCartItems);
        if (payload.defects.length) await this.db.defects.bulkPut(payload.defects);
        if (payload.stages.length) await this.db.stages.bulkPut(payload.stages);
        if (payload.changeLogs.length) await this.db.changeLogs.bulkPut(payload.changeLogs);
      },
    );
    await this.logChange('system:backup', 'restore', 'previous', payload.exportedAt);
    this.initialized = true;
  }

  /**
   * Read-only deep snapshot for Simulator (never writes back to IndexedDB).
   */
  async createReadOnlySnapshot(): Promise<StudioBackupPayload> {
    await this.ensureSeeded();
    const settings = await this.getSettings();
    return structuredClone({
      version: 1 as const,
      exportedAt: new Date().toISOString(),
      settings,
      people: await this.db.people.toArray(),
      salaryChanges: await this.db.salaryChanges.toArray(),
      bonuses: await this.db.bonuses.toArray(),
      incentives: await this.db.incentives.toArray(),
      payrollRuns: await this.db.payrollRuns.toArray(),
      payslips: await this.db.payslips.toArray(),
      advances: await this.db.advances.toArray(),
      incomes: await this.db.incomes.toArray(),
      expenses: await this.db.expenses.toArray(),
      runningCosts: await this.db.runningCosts.toArray(),
      assets: await this.db.assets.toArray(),
      priceQuotes: await this.db.priceQuotes.toArray(),
      hardwareCartItems: await this.db.hardwareCartItems.toArray(),
      defects: await this.db.defects.toArray(),
      stages: await this.db.stages.toArray(),
      changeLogs: [],
    });
  }
}

export const studioDb = new StudioDatabase(activeDbName());

export interface DraftChange {
  key: string;
  table: (typeof PUSH_TABLES)[number];
  record: any;
  before: any;
  blocked: string | null;
}

const strip = (r: any) => {
  const { updated, created, ...rest } = r ?? {};
  return JSON.stringify(rest);
};

const PUSH_TABLE_SCHEMAS: Record<(typeof PUSH_TABLES)[number], z.ZodTypeAny> = {
  people: personSchema,
  salaryChanges: salaryChangeSchema,
  bonuses: bonusSchema,
  incentives: incentiveSchema,
  advances: advanceSchema,
  incomes: incomeSchema,
  expenses: expenseSchema,
  runningCosts: runningCostSchema,
  assets: assetSchema,
  priceQuotes: priceQuoteSchema,
  hardwareCartItems: hardwareCartItemSchema,
  defects: defectSchema,
  stages: stageSchema,
};

const TABLE_FRIENDLY_LABELS: Record<(typeof PUSH_TABLES)[number], string> = {
  people: 'Team Members',
  salaryChanges: 'Salary Changes',
  bonuses: 'Bonuses',
  incentives: 'Milestone Incentives',
  advances: 'Advances',
  incomes: 'Income',
  expenses: 'Expenses',
  runningCosts: 'Running Costs',
  assets: 'Hardware & Assets',
  priceQuotes: 'Price Quotes',
  hardwareCartItems: 'Hardware Procurement Cart',
  defects: 'Defects',
  stages: 'Funding Stages',
};

export interface AiExportPayload {
  version: 1;
  exportedAt: string;
  salariesHidden: boolean;
  people: Person[];
  salaryChanges: SalaryChange[];
  bonuses: Bonus[];
  incentives: Incentive[];
  advances: Advance[];
  incomes: Income[];
  expenses: Expense[];
  runningCosts: RunningCost[];
  assets: Asset[];
  priceQuotes: PriceQuote[];
  hardwareCartItems: HardwareCartItem[];
  defects: Defect[];
  stages: Stage[];
}

export function buildAiExportPayload(
  snapshot: StudioBackupPayload,
  options: { hideSalaries: boolean },
): AiExportPayload {
  const people = snapshot.people.map((p) => ({
    ...p,
    bankRefLast4: '',
    ...(options.hideSalaries
      ? { monthlyGross: 0, tdsMonthly: 0, basicPercent: 50 }
      : {}),
  }));

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    salariesHidden: options.hideSalaries,
    people,
    salaryChanges: options.hideSalaries ? [] : snapshot.salaryChanges,
    bonuses: options.hideSalaries ? [] : snapshot.bonuses,
    incentives: options.hideSalaries ? [] : snapshot.incentives ?? [],
    advances: options.hideSalaries ? [] : snapshot.advances,
    incomes: snapshot.incomes,
    expenses: snapshot.expenses,
    runningCosts: snapshot.runningCosts,
    assets: snapshot.assets,
    priceQuotes: snapshot.priceQuotes,
    hardwareCartItems: snapshot.hardwareCartItems ?? [],
    defects: snapshot.defects,
    stages: snapshot.stages,
  };
}

export function validateAiImportPayload(
  rawData: unknown,
  currentDraft: StudioBackupPayload,
): { ok: true; sanitized: Record<(typeof PUSH_TABLES)[number], any[]>; warnings: string[] } | { ok: false; errors: string[] } {
  if (!rawData || typeof rawData !== 'object' || Array.isArray(rawData)) {
    return { ok: false, errors: ['AI file must be a JSON object.'] };
  }

  const obj = rawData as Record<string, unknown>;
  const errors: string[] = [];
  const warnings: string[] = [];

  for (const protectedKey of ['payrollRuns', 'payslips', 'settings', 'changeLogs'] as const) {
    if (obj[protectedKey] !== undefined) {
      warnings.push(
        `Protected section "${protectedKey}" in the file was ignored (cannot be changed by AI import).`,
      );
    }
  }

  const salariesHidden = obj.salariesHidden === true;
  const existingPersonById = new Map(currentDraft.people.map((p) => [p.id, p]));
  const sanitized = {} as Record<(typeof PUSH_TABLES)[number], any[]>;

  for (const table of PUSH_TABLES) {
    if (
      salariesHidden &&
      ['salaryChanges', 'bonuses', 'incentives', 'advances'].includes(table)
    ) {
      sanitized[table] = [...((currentDraft[table] as any[]) ?? [])];
      continue;
    }

    const rawList = obj[table];
    if (rawList === undefined) {
      sanitized[table] = [...((currentDraft[table] as any[]) ?? [])];
      continue;
    }
    if (!Array.isArray(rawList)) {
      errors.push(`${TABLE_FRIENDLY_LABELS[table]} must be a list.`);
      continue;
    }

    const schema = PUSH_TABLE_SCHEMAS[table];
    const validRows: any[] = [];
    const seenIds = new Set<string>();
    const seenCodes = new Set<string>();

    rawList.forEach((item, idx) => {
      let candidate = item;
      if (
        table === 'people' &&
        salariesHidden &&
        item &&
        typeof item === 'object' &&
        'id' in item
      ) {
        const orig = existingPersonById.get(String((item as any).id));
        if (orig && (item as any).monthlyGross === 0 && (item as any).tdsMonthly === 0) {
          candidate = {
            ...(item as Record<string, unknown>),
            monthlyGross: orig.monthlyGross,
            tdsMonthly: orig.tdsMonthly,
            basicPercent: orig.basicPercent,
          };
        }
      }

      const res = schema.safeParse(candidate);
      if (!res.success) {
        const nameHint =
          item && typeof item === 'object'
            ? (item as any).name || (item as any).title || (item as any).vendor || (item as any).tag || (item as any).id || ''
            : '';
        const prefix = `${TABLE_FRIENDLY_LABELS[table]} #${idx + 1}${nameHint ? ` (${nameHint})` : ''}`;
        for (const issue of res.error.issues) {
          errors.push(`${prefix}: ${issue.path.join('.') || 'record'} — ${issue.message}`);
        }
        return;
      }

      const parsed = res.data as any;
      if (seenIds.has(parsed.id)) {
        errors.push(`${TABLE_FRIENDLY_LABELS[table]} #${idx + 1}: duplicate record ID "${parsed.id}".`);
        return;
      }
      seenIds.add(parsed.id);

      if (table === 'people') {
        if (seenCodes.has(parsed.employeeCode)) {
          errors.push(
            `Team Members #${idx + 1} (${parsed.name}): duplicate employee code "${parsed.employeeCode}".`,
          );
          return;
        }
        seenCodes.add(parsed.employeeCode);
      }

      validRows.push(parsed);
    });

    sanitized[table] = validRows;
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, sanitized, warnings };
}

export async function importAiIntoDraft(
  draftDbName: string,
  rawJsonText: string,
): Promise<{ importedCounts: number; warnings: string[] }> {
  if (draftDbName === MAIN_DB) {
    throw new Error('Open a draft workspace first. AI files cannot be imported into Main.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJsonText);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }

  const draftDb = new StudioDatabase(draftDbName);
  const currentSnap = await draftDb.createReadOnlySnapshot();
  const validation = validateAiImportPayload(parsed, currentSnap);

  if (!validation.ok) {
    throw new Error(
      `Import stopped — ${validation.errors.length} problem(s) found:\n• ${validation.errors.slice(0, 12).join('\n• ')}`,
    );
  }

  const dexie = new StudioDexieDB(draftDbName);
  let totalCount = 0;
  await dexie.transaction(
    'rw',
    PUSH_TABLES.map((t) => dexie.table(t)),
    async () => {
      for (const table of PUSH_TABLES) {
        await dexie.table(table).clear();
        const rows = validation.sanitized[table];
        if (rows.length > 0) {
          await dexie.table(table).bulkPut(rows);
          totalCount += rows.length;
        }
      }
    },
  );

  return { importedCounts: totalCount, warnings: validation.warnings };
}

export async function createDraft(name: string): Promise<void> {
  const snap: any = await new StudioDatabase(MAIN_DB).createReadOnlySnapshot();
  const id = `DCS-draft-${Date.now()}`;
  await new StudioDatabase(id).restoreBackup(snap, true);
  const base: Record<string, string> = {};
  for (const t of PUSH_TABLES) for (const r of snap[t]) base[`${t}:${r.id}`] = strip(r);
  saveDrafts([...listDrafts(), { id, name, created: new Date().toISOString(), base }]);
}

export async function diffDraft(draft: Draft): Promise<DraftChange[]> {
  if (isLeanWorkspace(draft.id)) {
    throw new Error('Lean Plan is an isolated scenario workspace and cannot push to Main.');
  }
  const mine: any = await new StudioDatabase(draft.id).createReadOnlySnapshot();
  const main: any = await new StudioDatabase(MAIN_DB).createReadOnlySnapshot();
  const out: DraftChange[] = [];
  for (const table of PUSH_TABLES) {
    // Deletions are never pushed: only iterate records currently in the draft
    for (const record of mine[table]) {
      const key = `${table}:${record.id}`;
      if (draft.base[key] === strip(record)) continue; // not edited in this draft
      const before = main[table].find((r: any) => r.id === record.id) ?? null;
      if (before && strip(before) === strip(record)) continue; // already in Main
      let blocked: string | null = null;
      if (before && draft.base[key] !== strip(before)) {
        blocked = 'Main changed after this draft was made';
      }
      if (before && table === 'expenses' && before.paidDate) {
        blocked = 'Paid records are locked';
      }
      out.push({ key, table, record, before, blocked });
    }
  }
  return out;
}

export async function getLastPushBackup(): Promise<PushBackupRecord | null> {
  const main = new StudioDexieDB(MAIN_DB);
  const rec = await main.meta.get('lastPushBackup');
  return rec ?? null;
}

export async function pushDraft(
  changes: DraftChange[],
  draftName = 'Draft workspace',
  draftId?: string,
): Promise<number> {
  if (
    (draftId && isLeanWorkspace(draftId)) ||
    isLeanWorkspace(activeDbName()) ||
    draftId === LEAN_DB
  ) {
    throw new Error('Lean Plan is an isolated scenario workspace and cannot push to Main.');
  }
  const ok = changes.filter((c) => !c.blocked);
  if (ok.length === 0) return 0;

  const mainGateway = new StudioDatabase(MAIN_DB);
  const prePushSnapshot = await mainGateway.createReadOnlySnapshot();

  const main = new StudioDexieDB(MAIN_DB);
  await main.transaction(
    'rw',
    [...PUSH_TABLES.map((t) => main.table(t)), main.settings, main.changeLogs, main.meta],
    async () => {
      await main.meta.put({
        key: 'lastPushBackup',
        pushedAt: new Date().toISOString(),
        draftName,
        pushedKeys: ok.map((c) => ({ table: c.table, id: c.record.id })),
        snapshot: prePushSnapshot,
      });

      const settings = await main.settings.get('default');
      let lastSeq = settings?.lastEmployeeSequence ?? 0;
      const peopleInMain = await main.people.toArray();
      const codes: string[] = peopleInMain.map((p) => p.employeeCode);

      for (const c of ok) {
        const record = { ...c.record };
        if (c.table === 'people') {
          if (!c.before && ID_PATTERN.test(record.employeeCode)) {
            record.employeeCode = nextEmployeeId(
              codes,
              record.department,
              record.role,
              record.joinDate,
              {
                directory: settings?.employeeDirectory,
                minSequence: lastSeq,
              },
            );
            lastSeq = Math.max(lastSeq, extractSequenceNumber(record.employeeCode));
            codes.push(record.employeeCode);
          } else if (!c.before && codes.includes(record.employeeCode)) {
            throw new Error(`Duplicate employee ID "${record.employeeCode}" cannot be pushed.`);
          } else if (c.before && c.before.employeeCode !== record.employeeCode) {
            // Protect official IDs from manual edits via draft push
            record.employeeCode = c.before.employeeCode;
          }
        }
        PUSH_TABLE_SCHEMAS[c.table].parse(record);
        await main.table(c.table).put(record);
        await main.changeLogs.add({
          id: createId('log'),
          record: c.key,
          field: 'push from draft',
          oldValue: JSON.stringify(c.before),
          newValue: JSON.stringify(record),
          time: new Date().toISOString(),
        });
      }

      if (settings && lastSeq !== settings.lastEmployeeSequence) {
        await main.settings.put({ ...settings, lastEmployeeSequence: lastSeq });
      }
    },
  );
  return ok.length;
}

export async function undoLastPush(): Promise<{ restoredFrom: string; draftName: string }> {
  const main = new StudioDexieDB(MAIN_DB);
  const backup = await main.meta.get('lastPushBackup');
  if (!backup) {
    throw new Error('There is no recent push to undo.');
  }

  const mainGateway = new StudioDatabase(MAIN_DB);
  await mainGateway.restoreBackup(backup.snapshot, true);
  await main.changeLogs.add({
    id: createId('log'),
    record: 'system:push',
    field: 'undo last push',
    oldValue: backup.draftName,
    newValue: backup.pushedAt,
    time: new Date().toISOString(),
  });
  await main.meta.delete('lastPushBackup');

  return { restoredFrom: backup.pushedAt, draftName: backup.draftName };
}
