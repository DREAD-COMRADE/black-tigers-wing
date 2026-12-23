import 'fake-indexeddb/auto';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { nextEmployeeId } from '../utils/employeeId';
import {
  StudioDatabase,
  StudioDexieDB,
  buildAiExportPayload,
  createDraft,
  diffDraft,
  getLastPushBackup,
  importAiIntoDraft,
  pushDraft,
  undoLastPush,
} from '../db/studioDb';
import { DEFAULT_STUDIO_NAME } from '../db/seedData';
import { LEAN_DB, MAIN_DB, listDrafts, saveDrafts } from '../db/workspaces';
import { inrToPaise } from '../utils/format';
import { getActiveVaultProfile, hydrateRuntimeVault, setActiveVaultProfile } from '../vault/runtimeVault';
import { createSyntheticFixtureVault } from './fixtureVault';

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => mem.set(k, v),
};

describe('IDs and drafts (Synthetic Fixture)', () => {
  beforeAll(() => {
    hydrateRuntimeVault(createSyntheticFixtureVault());
  });

  beforeEach(async () => {
    hydrateRuntimeVault(createSyntheticFixtureVault());
    mem.clear();
    const main = new StudioDatabase(MAIN_DB);
    await main.resetToBaseline(true);
    saveDrafts([]);
  });

  it('formats IDs and never goes back', () => {
    expect(
      nextEmployeeId(['BT-26-ART-EVA-006'], 'Art', 'Environment Artist', '2026-12-14'),
    ).toBe('BT-26-ART-EVA-007');
    expect(
      nextEmployeeId([], 'Art', 'Environment Artist', '2027-01-01'),
    ).toBe('BT-27-ART-EVA-008');
  });

  it('keeps Main unchanged until push, takes auto backup, and supports Undo Last Push', async () => {
    const main = new StudioDatabase(MAIN_DB);
    const firstBefore = (await main.listPeople())[0]!;
    const originalName = firstBefore.name;

    await createDraft('test-push-undo');
    const draft = listDrafts()[0]!;
    const work = new StudioDatabase(draft.id);
    const p = (await work.listPeople())[0]!;
    await work.updatePerson(p.id, { name: 'Changed In Draft' });

    const readName = async () =>
      (await main.listPeople()).find((x) => x.id === p.id)!.name;

    expect(await readName()).toBe(originalName);
    const changes = await diffDraft(draft);
    expect(changes).toHaveLength(1);

    await pushDraft(changes, draft.name);
    expect(await readName()).toBe('Changed In Draft');

    const backup = await getLastPushBackup();
    expect(backup).not.toBeNull();
    expect(backup!.draftName).toBe('test-push-undo');

    await undoLastPush();
    expect(await readName()).toBe(originalName);
    expect(await getLastPushBackup()).toBeNull();
  });

  it('never pushes deletions from a draft to Main', async () => {
    const main = new StudioDatabase(MAIN_DB);
    const initialCount = (await main.listPeople()).length;

    await createDraft('delete-test');
    const draft = listDrafts()[0]!;
    const draftDexie = new StudioDexieDB(draft.id);
    const doomed = (await draftDexie.people.toArray())[0]!;
    await draftDexie.people.delete(doomed.id);

    const changes = await diffDraft(draft);
    expect(changes).toHaveLength(0);
    expect((await main.listPeople()).length).toBe(initialCount);
  });

  it('validates whole AI file on import, protects payroll/settings/logs, and strips bank digits & salaries on export', async () => {
    const main = new StudioDatabase(MAIN_DB);
    const { run } = await main.generatePayrollDraft('2026-12');
    await main.approvePayrollRun(run.id, '2026-12-29');

    await createDraft('ai-import-test');
    const draft = listDrafts()[0]!;
    const work = new StudioDatabase(draft.id);
    await work.updatePerson('per_01', { bankRefLast4: '9876' });

    const snap = await work.createReadOnlySnapshot();
    const aiExport = buildAiExportPayload(snap, { hideSalaries: true });
    expect(aiExport.people[0]!.bankRefLast4).toBe('');
    expect(aiExport.people[0]!.monthlyGross).toBe(0);
    expect(aiExport.salaryChanges).toEqual([]);

    const badFile = JSON.stringify({
      ...aiExport,
      people: [{ ...aiExport.people[0]!, monthlyGross: -500 }],
    });
    await expect(importAiIntoDraft(draft.id, badFile)).rejects.toThrow(/Import stopped/i);
    expect(await work.listPeople()).toHaveLength(10);

    const tamperedFile = JSON.stringify({
      ...aiExport,
      salariesHidden: true,
      people: aiExport.people.map((p) =>
        p.id === 'per_02' ? { ...p, notes: 'AI updated note' } : p,
      ),
      payrollRuns: [],
      payslips: [],
      settings: { ...snap.settings, studioName: 'HACKED' },
      changeLogs: [],
    });

    const result = await importAiIntoDraft(draft.id, tamperedFile);
    expect(result.warnings.length).toBeGreaterThan(0);

    const updatedLead = (await work.listPeople()).find((p) => p.id === 'per_02')!;
    expect(updatedLead.notes).toBe('AI updated note');
    expect(updatedLead.monthlyGross).toBe(inrToPaise(60000));
    expect((await work.getSettings()).studioName).toBe(DEFAULT_STUDIO_NAME);
    expect(await work.listPayrollRuns()).toHaveLength(1);
    expect(await work.listPayslips()).toHaveLength(10);
  });

  it('stores official ID sequence in DB/backups, blocks manual edits/duplicates/planned/future hires, and never reuses numbers', async () => {
    const main = new StudioDatabase(MAIN_DB);
    const oldBackup = await main.exportBackup();

    const artist = (await main.listPeople()).find((p) => p.role === '3D Generalist')!;
    await main.updatePerson(artist.id, { joinDate: '2026-12-01' });

    const { code: issued1 } = await main.issueOfficialEmployeeId(artist.id, '2026-12-14');
    expect(issued1).toBe('BT-26-ART-TDG-001');
    expect((await main.getSettings()).lastEmployeeSequence).toBe(1);

    await expect(
      main.updatePerson(artist.id, { employeeCode: 'BT-26-ART-TDG-999' }),
    ).rejects.toThrow(/cannot be typed or edited by hand/i);

    await expect(
      main.createPerson({
        employeeCode: issued1,
        name: 'Clone',
        role: '3D Generalist',
        department: 'Art',
        joinDate: '2026-12-01',
        exitDate: null,
        status: 'active',
        monthlyGross: inrToPaise(40000),
        basicPercent: 50,
        tdsMonthly: 0,
        bankRefLast4: '',
        pcAsset: null,
      }),
    ).rejects.toThrow(/Duplicate employee ID/i);

    const plannedSeat = await main.createPerson({
      employeeCode: 'SEAT-PLAN-01',
      name: 'Future Artist',
      role: '3D Generalist',
      department: 'Art',
      joinDate: '2027-02-01',
      exitDate: null,
      status: 'planned',
      monthlyGross: inrToPaise(40000),
      basicPercent: 50,
      tdsMonthly: 0,
      bankRefLast4: '',
      pcAsset: null,
    });
    await expect(
      main.issueOfficialEmployeeId(plannedSeat.id, '2026-12-14'),
    ).rejects.toThrow(/planned seat/i);

    await main.updatePerson(plannedSeat.id, { status: 'active' });
    await expect(
      main.issueOfficialEmployeeId(plannedSeat.id, '2026-12-14'),
    ).rejects.toThrow(/before the joining date/i);

    await main.resetToBaseline(true);
    expect((await main.getSettings()).lastEmployeeSequence).toBe(1);

    await main.restoreBackup(oldBackup, true);
    expect((await main.getSettings()).lastEmployeeSequence).toBe(1);

    const artistAfterRestore = (await main.listPeople()).find(
      (p) => p.role === '3D Generalist',
    )!;
    const { code: issued2 } = await main.issueOfficialEmployeeId(
      artistAfterRestore.id,
      '2026-12-14',
    );
    expect(issued2).toBe('BT-26-ART-TDG-002');
  });

  it('migrates legacy settings records missing employeeDirectory or lastEmployeeSequence without crashing', async () => {
    const dexie = new StudioDexieDB(MAIN_DB);
    const current = (await dexie.settings.get('default'))!;
    const legacy: any = { ...current };
    delete legacy.employeeDirectory;
    delete legacy.lastEmployeeSequence;
    await dexie.settings.put(legacy);

    const gateway = new StudioDatabase(MAIN_DB);
    const migrated = await gateway.getSettings();
    expect(migrated.employeeDirectory.departments.Art).toBe('ART');
    expect(migrated.employeeDirectory.roles['3D Generalist']).toBe('TDG');
    expect(migrated.employeeDirectory.roles['Senior 3D Generalist']).toBe('SGE');
    expect(migrated.employeeDirectory.roles['Environment Artist']).toBe('EVA');
    expect(migrated.lastEmployeeSequence).toBe(0);
  });

  it('switches cleanly between Main and isolated Lean Plan profile and blocks pushing Lean to Main', async () => {
    const gateway = new StudioDatabase(MAIN_DB);
    await gateway.resetToBaseline(true);
    expect((await gateway.listPeople())).toHaveLength(10);
    expect(getActiveVaultProfile()).toBe('main');

    // Switch to Lean Plan profile & isolated DB
    gateway.switchDatabase(LEAN_DB);
    expect(getActiveVaultProfile()).toBe('lean');
    await gateway.resetToBaseline(true);
    const leanPeople = await gateway.listPeople();
    const leanCart = await gateway.listHardwareCartItems();
    expect(leanPeople).toHaveLength(12);
    expect(leanPeople.some((p) => p.role === 'Animator')).toBe(true);
    // 0-qty cut item (line 50) is excluded from hardware cart
    expect(leanCart.every((item) => item.quantity > 0)).toBe(true);
    expect(leanCart.some((item) => item.id === 'cart_50')).toBe(false);
    // Milestone bonus pool is 0% in Lean Plan
    expect(await gateway.listIncentives()).toHaveLength(0);

    // Block pushing Lean Plan to Main
    await expect(
      diffDraft({ id: LEAN_DB, name: 'Lean Plan', created: '2026-12-21', base: {} }),
    ).rejects.toThrow(/cannot push to Main/i);
    await expect(pushDraft([], 'Lean Plan', LEAN_DB)).rejects.toThrow(/cannot push to Main/i);

    // Switch back to Main — untouched
    gateway.switchDatabase(MAIN_DB);
    setActiveVaultProfile('main');
    expect((await gateway.listPeople())).toHaveLength(10);
  });
});
