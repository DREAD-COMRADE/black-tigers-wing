import 'fake-indexeddb/auto';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { StudioDatabase, StudioDexieDB } from '../db/studioDb';
import { MAIN_DB } from '../db/workspaces';
import {
  ART_MONTHLY_POOL_INR,
  ART_SPECIALIZATION_MASTER_LIST,
  REBALANCED_3D_GENERALIST_SEATS,
  evaluateArtCoverage,
  validateArtCandidateSelection,
} from '../utils/artSpecializations';
import { inrToPaise } from '../utils/format';
import { hydrateRuntimeVault } from '../vault/runtimeVault';
import { createSyntheticFixtureVault } from './fixtureVault';

describe('3D Generalist Art Team Structure & 9-Tag Specialization Matrix', () => {
  beforeAll(() => {
    hydrateRuntimeVault(createSyntheticFixtureVault());
  });

  beforeEach(async () => {
    hydrateRuntimeVault(createSyntheticFixtureVault());
    const main = new StudioDatabase(MAIN_DB);
    await main.resetToBaseline(true);
  });

  it('seeds the 5 rebalanced T-shaped 3D Generalist seats and 100% 9-tag coverage', async () => {
    const db = new StudioDatabase(MAIN_DB);
    const people = await db.listPeople();

    expect(ART_SPECIALIZATION_MASTER_LIST).toHaveLength(9);
    expect(REBALANCED_3D_GENERALIST_SEATS).toHaveLength(5);

    const coverage = evaluateArtCoverage(people);
    expect(coverage.artPeople).toHaveLength(5);
    expect(coverage.monthlyPoolPaise).toBe(inrToPaise(ART_MONTHLY_POOL_INR));
    expect(coverage.coveredTagsCount).toBe(9);
    expect(coverage.uvBaselineArtistsCount).toBe(5);
    expect(coverage.gatePassed).toBe(true);

    const byId = new Map(people.map((p) => [p.id, p]));
    expect(byId.get('per_03')!.role).toBe('Senior 3D Generalist');
    expect(byId.get('per_03')!.legacyRole).toBe('Technical Artist');
    expect(byId.get('per_03')!.monthlyGross).toBe(inrToPaise(55000));
    expect(byId.get('per_03')!.primarySpecializations).toEqual([
      'Lighting',
      'VFX',
      'Material Creation',
    ]);

    expect(byId.get('per_04')!.role).toBe('3D Generalist');
    expect(byId.get('per_04')!.legacyRole).toBe('Character Artist');
    expect(byId.get('per_04')!.monthlyGross).toBe(inrToPaise(40000));

    expect(byId.get('per_08')!.role).toBe('3D Generalist');
    expect(byId.get('per_08')!.legacyRole).toBe('Environment Artist');
    expect(byId.get('per_08')!.monthlyGross).toBe(inrToPaise(40000));

    expect(byId.get('per_09')!.role).toBe('3D Generalist');
    expect(byId.get('per_09')!.legacyRole).toBe('Hard Surface Artist');
    expect(byId.get('per_09')!.monthlyGross).toBe(inrToPaise(40000));

    expect(byId.get('per_10')!.role).toBe('3D Generalist');
    expect(byId.get('per_10')!.legacyRole).toBe('Rigging Artist');
    expect(byId.get('per_10')!.monthlyGross).toBe(inrToPaise(40000));

    expect(byId.get('per_01')!.name).toBe('Game Director');
    expect(byId.get('per_01')!.monthlyGross).toBe(inrToPaise(80000));
    expect(byId.get('per_05')!.monthlyGross).toBe(inrToPaise(45000));
    expect(byId.get('per_06')!.monthlyGross).toBe(inrToPaise(36000));
  });

  it('enforces Candidate Application Form Rules 1, 2, and 3 and updates Coverage Gate live', async () => {
    const db = new StudioDatabase(MAIN_DB);

    expect(
      validateArtCandidateSelection({
        primary: ['HSM', 'Texturing'],
        support: ['UV Mapping', 'Material Creation'],
      }).validForCandidate,
    ).toBe(true);

    const tooManyPrimary = validateArtCandidateSelection({
      primary: ['HSM', 'Texturing', 'Lighting'],
      support: ['UV Mapping', 'VFX'],
    });
    expect(tooManyPrimary.validForCandidate).toBe(false);
    expect(tooManyPrimary.primaryOk).toBe(false);

    const missingUvAndSupport = validateArtCandidateSelection({
      primary: ['HSM'],
      support: ['Lighting'],
    });
    expect(missingUvAndSupport.validForCandidate).toBe(false);
    expect(missingUvAndSupport.supportOk).toBe(false);
    expect(missingUvAndSupport.uvBaselineOk).toBe(false);

    await db.updatePerson('per_03', {
      primarySpecializations: ['Lighting', 'Material Creation'],
    });
    const afterGap = evaluateArtCoverage(await db.listPeople());
    expect(afterGap.gatePassed).toBe(false);
    const vfxRow = afterGap.rows.find((r) => r.spec.tag === 'VFX')!;
    expect(vfxRow.status).toBe('missing_primary');
  });

  it('auto-upgrades untouched older baseline DBs and adds SGE/TDG official directory codes', async () => {
    const dexie = new StudioDexieDB(MAIN_DB);
    const oldSettings = (await dexie.settings.get('default'))!;
    await dexie.settings.put({
      ...oldSettings,
      planExtras: {
        ...oldSettings.planExtras,
        specVersion: '2026-12-14-v2',
      },
      employeeDirectory: {
        departments: oldSettings.employeeDirectory.departments,
        roles: {
          'Environment Artist': 'EVA',
          'Game Director': 'GDR',
        },
      },
    });
    await dexie.people.update('per_03', {
      role: 'Technical Artist',
      monthlyGross: inrToPaise(65000),
      primarySpecializations: [],
      notes: 'Legacy seat note',
    });

    const upgradedDb = new StudioDatabase(MAIN_DB);
    const settings = await upgradedDb.getSettings();
    const people = await upgradedDb.listPeople();

    expect(settings.planExtras.specVersion).toBe('2026-12-19-funding-890cr');
    expect(settings.employeeDirectory.roles['Senior 3D Generalist']).toBe('SGE');
    expect(settings.employeeDirectory.roles['3D Generalist']).toBe('TDG');
    expect(people.find((p) => p.id === 'per_03')!.role).toBe('Senior 3D Generalist');
    expect(people.find((p) => p.id === 'per_03')!.monthlyGross).toBe(inrToPaise(55000));
  });
});
