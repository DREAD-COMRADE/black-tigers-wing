import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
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
import { MAIN_DB, listDrafts, saveDrafts } from '../db/workspaces';
import { inrToPaise } from '../utils/format';

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => mem.set(k, v),
};

describe('IDs and drafts', () => {
  beforeEach(async () => {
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

    // Invalid AI file fails whole import and writes nothing
    const badFile = JSON.stringify({
      ...aiExport,
      people: [
        { ...aiExport.people[0]!, monthlyGross: -500 }, // invalid negative paise
      ],
    });
    await expect(importAiIntoDraft(draft.id, badFile)).rejects.toThrow(/Import stopped/i);
    // Draft still has original 13 people unchanged
    expect((await work.listPeople())).toHaveLength(13);

    // Import cannot modify payrollRuns, payslips, settings, or changeLogs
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

    // Salaries preserved because salariesHidden=true, notes updated, protected tables untouched
    const updatedLead = (await work.listPeople()).find((p) => p.id === 'per_02')!;
    expect(updatedLead.notes).toBe('AI updated note');
    expect(updatedLead.monthlyGross).toBe(inrToPaise(90000));
    expect((await work.getSettings()).studioName).toBe('Dread Comrade Studios');
    expect((await work.listPayrollRuns())).toHaveLength(1);
    expect((await work.listPayslips())).toHaveLength(13);
  });

  it('stores official ID sequence in DB/backups, blocks manual edits/duplicates/planned/future hires, and never reuses numbers', async () => {
    const main = new StudioDatabase(MAIN_DB);
    const oldBackup = await main.exportBackup();

    // Update directory & issue ID to 3D Generalist (TDG)
    const artist = (await main.listPeople()).find((p) => p.role === '3D Generalist')!;
    await main.updatePerson(artist.id, { joinDate: '2026-12-01' });

    const { code: issued1 } = await main.issueOfficialEmployeeId(artist.id, '2026-12-14');
    expect(issued1).toBe('BT-26-ART-TDG-001');
    expect((await main.getSettings()).lastEmployeeSequence).toBe(1);

    // Manual edit of employeeCode is blocked
    await expect(
      main.updatePerson(artist.id, { employeeCode: 'BT-26-ART-TDG-999' }),
    ).rejects.toThrow(/cannot be typed or edited by hand/i);

    // Duplicate employeeCode is blocked on createPerson
    await expect(
      main.createPerson({
        employeeCode: issued1,
        name: 'Clone',
        role: '3D Generalist',
        department: 'Art',
        joinDate: '2026-12-01',
        exitDate: null,
        status: 'active',
        monthlyGross: inrToPaise(45000),
        basicPercent: 50,
        tdsMonthly: 0,
        bankRefLast4: '',
        pcAsset: null,
      }),
    ).rejects.toThrow(/Duplicate employee ID/i);

    // Planned seat or future join date cannot be issued an official ID
    const plannedSeat = await main.createPerson({
      employeeCode: 'SEAT-PLAN-01',
      name: 'Future Artist',
      role: '3D Generalist',
      department: 'Art',
      joinDate: '2027-02-01',
      exitDate: null,
      status: 'planned',
      monthlyGross: inrToPaise(45000),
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

    // Sequence is never reused after reset or restoring an older backup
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
});
