import type { Person } from '../types/models';
import { onVaultHydrate } from '../vault/runtimeVault';

export let ART_MONTHLY_POOL_INR = 0;

export const ART_SPECIALIZATION_TAGS = [
  'Organic Modeling',
  'HSM',
  'Texturing',
  'Material Creation',
  'UV Mapping',
  'Rigging',
  'Animation',
  'Lighting',
  'VFX',
] as const;

export type ArtSpecializationTag = (typeof ART_SPECIALIZATION_TAGS)[number];

export interface ArtSpecializationSpec {
  id: number;
  tag: ArtSpecializationTag;
  shortLabel: string;
  fullName: string;
  scope: string;
}

export const ART_SPECIALIZATION_MASTER_LIST: ArtSpecializationSpec[] = [
  {
    id: 1,
    tag: 'Organic Modeling',
    shortLabel: 'Organic Modeling',
    fullName: 'Organic Modeling',
    scope: 'Characters, gear, foliage, organic terrain',
  },
  {
    id: 2,
    tag: 'HSM',
    shortLabel: 'HSM',
    fullName: 'HSM (Hard Surface Modeling)',
    scope: 'Weapons, vehicles, architecture, modular props',
  },
  {
    id: 3,
    tag: 'Texturing',
    shortLabel: 'Texturing',
    fullName: 'Texturing',
    scope: 'PBR texture painting, baking, wear/detail passes',
  },
  {
    id: 4,
    tag: 'Material Creation',
    shortLabel: 'Material Creation',
    fullName: 'Material Creation',
    scope: 'Procedural materials, trim sheets, master engine shaders',
  },
  {
    id: 5,
    tag: 'UV Mapping',
    shortLabel: 'UV Mapping',
    fullName: 'UV Mapping',
    scope: 'Clean unwrapping, texel density consistency, lightmap UVs (Studio Baseline)',
  },
  {
    id: 6,
    tag: 'Rigging',
    shortLabel: 'Rigging',
    fullName: 'Rigging',
    scope: 'Mechanical rigs, character skeletons, weight painting/skinning',
  },
  {
    id: 7,
    tag: 'Animation',
    shortLabel: 'Animation',
    fullName: 'Animation',
    scope: 'First-person & character motion, physics cleanup',
  },
  {
    id: 8,
    tag: 'Lighting',
    shortLabel: 'Lighting',
    fullName: 'Lighting',
    scope: 'Scene atmosphere, baked/dynamic lighting, probes, post-processing',
  },
  {
    id: 9,
    tag: 'VFX',
    shortLabel: 'VFX',
    fullName: 'VFX',
    scope: 'Impacts, smoke, particles, environmental effects',
  },
];

export interface RebalancedArtSeatTemplate {
  personId: string;
  seatCode: string;
  legacyRole: string;
  unifiedRole: 'Senior 3D Generalist' | '3D Generalist';
  monthlyGrossInr: number;
  primarySpecializations: ArtSpecializationTag[];
  supportSpecializations: ArtSpecializationTag[];
  specializationNotes: string;
}

export const REBALANCED_3D_GENERALIST_SEATS: RebalancedArtSeatTemplate[] = [];
export const REBALANCED_ART_BY_PERSON_ID = new Map<string, RebalancedArtSeatTemplate>();

onVaultHydrate((vault) => {
  ART_MONTHLY_POOL_INR = vault ? vault.artMonthlyPoolInr : 0;
  REBALANCED_3D_GENERALIST_SEATS.splice(
    0,
    REBALANCED_3D_GENERALIST_SEATS.length,
    ...(vault
      ? vault.rebalancedArtSeats.map((s) => ({
          ...s,
          primarySpecializations: [...s.primarySpecializations],
          supportSpecializations: [...s.supportSpecializations],
        }))
      : []),
  );
  REBALANCED_ART_BY_PERSON_ID.clear();
  for (const s of REBALANCED_3D_GENERALIST_SEATS) {
    REBALANCED_ART_BY_PERSON_ID.set(s.personId, s);
  }
});

export const ART_CANDIDATE_RULES = [
  {
    id: 1,
    title: 'Rule 1 — Primary Specializations (Select 1–2)',
    prompt: 'Which 1 or 2 tags can you own at production quality without supervision?',
  },
  {
    id: 2,
    title: 'Rule 2 — Secondary / Working Knowledge (Select 2–4)',
    prompt: 'Which additional tags can you execute for supporting tasks or asset cleanup?',
  },
  {
    id: 3,
    title: 'Rule 3 — Baseline Requirement',
    prompt:
      'Every candidate must demonstrate clean UV Mapping and engine-ready export/import workflow during their portfolio review or test.',
  },
] as const;

export function isArtGeneralistSeat(person: Pick<Person, 'department' | 'role'>): boolean {
  const dept = person.department.trim().toLowerCase();
  const role = person.role.trim().toLowerCase();
  return (
    dept === 'art' ||
    role.includes('3d generalist') ||
    role.includes('artist')
  );
}

export interface CandidateRuleValidation {
  validForCandidate: boolean;
  primaryOk: boolean;
  supportOk: boolean;
  uvBaselineOk: boolean;
  overlapTags: string[];
  warnings: string[];
}

export function validateArtCandidateSelection(input: {
  primary: string[];
  support: string[];
  isSenior?: boolean;
}): CandidateRuleValidation {
  const primarySet = Array.from(new Set(input.primary));
  const supportSet = Array.from(new Set(input.support));
  const overlapTags = primarySet.filter((tag) => supportSet.includes(tag));

  const maxPrimary = input.isSenior ? 3 : 2;
  const primaryOk = primarySet.length >= 1 && primarySet.length <= maxPrimary;
  const supportOk = supportSet.length >= 2 && supportSet.length <= 4;
  const uvBaselineOk =
    primarySet.includes('UV Mapping') || supportSet.includes('UV Mapping');

  const warnings: string[] = [];
  if (!primaryOk) {
    warnings.push(
      input.isSenior
        ? `Select 1–3 Primary specializations (currently ${primarySet.length}).`
        : `Rule 1: Select 1–2 Primary specializations (currently ${primarySet.length}).`,
    );
  }
  if (!supportOk) {
    warnings.push(
      `Rule 2: Select 2–4 Secondary / Working Knowledge tags (currently ${supportSet.length}).`,
    );
  }
  if (!uvBaselineOk) {
    warnings.push('Rule 3: Every artist must include UV Mapping as a baseline skill.');
  }
  if (overlapTags.length > 0) {
    warnings.push(
      `Tags listed in both Primary and Support: ${overlapTags.join(', ')}.`,
    );
  }

  return {
    validForCandidate: warnings.length === 0,
    primaryOk,
    supportOk,
    uvBaselineOk,
    overlapTags,
    warnings,
  };
}

export interface TagCoverageRow {
  spec: ArtSpecializationSpec;
  primaryHolders: Person[];
  supportHolders: Person[];
  isUvBaseline: boolean;
  uvMissingCount: number;
  status: 'covered' | 'baseline_gap' | 'missing_primary';
  statusLabel: string;
}

export interface ArtCoverageGateSummary {
  artPeople: Person[];
  rows: TagCoverageRow[];
  monthlyPoolPaise: number;
  coveredTagsCount: number;
  uvBaselineArtistsCount: number;
  gatePassed: boolean;
}

export function evaluateArtCoverage(people: Person[]): ArtCoverageGateSummary {
  const artPeople = people.filter(
    (p) => !p.archived && p.status !== 'exited' && isArtGeneralistSeat(p),
  );

  const uvMissing = artPeople.filter((p) => {
    const prim = p.primarySpecializations ?? [];
    const sup = p.supportSpecializations ?? [];
    return !prim.includes('UV Mapping') && !sup.includes('UV Mapping');
  });

  const rows: TagCoverageRow[] = ART_SPECIALIZATION_MASTER_LIST.map((spec) => {
    const primaryHolders = artPeople.filter((p) =>
      (p.primarySpecializations ?? []).includes(spec.tag),
    );
    const supportHolders = artPeople.filter((p) =>
      (p.supportSpecializations ?? []).includes(spec.tag),
    );
    const isUvBaseline = spec.tag === 'UV Mapping';

    let status: TagCoverageRow['status'] = 'covered';
    let statusLabel = `${primaryHolders.length} Primary${
      supportHolders.length > 0 ? ` + ${supportHolders.length} Support` : ''
    }`;

    if (isUvBaseline) {
      if (artPeople.length === 0 || uvMissing.length > 0) {
        status = 'baseline_gap';
        statusLabel = `UV Baseline Gap (${artPeople.length - uvMissing.length}/${artPeople.length})`;
      } else {
        status = 'covered';
        statusLabel = `All Artists (${artPeople.length}/${artPeople.length} Baseline)`;
      }
    } else if (primaryHolders.length === 0) {
      status = 'missing_primary';
      statusLabel =
        supportHolders.length > 0
          ? `No Primary (${supportHolders.length} Support)`
          : 'Uncovered';
    }

    return {
      spec,
      primaryHolders,
      supportHolders,
      isUvBaseline,
      uvMissingCount: isUvBaseline ? uvMissing.length : 0,
      status,
      statusLabel,
    };
  });

  const monthlyPoolPaise = artPeople.reduce((s, p) => s + p.monthlyGross, 0);
  const coveredTagsCount = rows.filter((r) => r.status === 'covered').length;
  const uvBaselineArtistsCount = artPeople.length - uvMissing.length;
  const gatePassed = artPeople.length > 0 && rows.every((r) => r.status === 'covered');

  return {
    artPeople,
    rows,
    monthlyPoolPaise,
    coveredTagsCount,
    uvBaselineArtistsCount,
    gatePassed,
  };
}
