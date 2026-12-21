export interface EmployeeDirectory {
  departments: Record<string, string>;
  roles: Record<string, string>;
}

// Official ID: BT-26-ART-EVA-007 (Black Tiger, joining year, department, job role, unique sequence)
export const DEPT_CODES: Record<string, string> = {
  Art: 'ART',
  Direction: 'DIR',
  Design: 'DES',
  Programming: 'PRG',
  Audio: 'AUD',
};

export const ROLE_CODES: Record<string, string> = {
  'Senior 3D Generalist': 'SGE',
  '3D Generalist': 'TDG',
  'Environment Artist': 'EVA',
  'Game Director': 'GDR',
  'Game Designer': 'GDS',
  'Level Designer': 'LVD',
  'Gameplay Programmer': 'GPR',
  'Lead Gameplay Programmer': 'GPR',
  'Mid Gameplay Programmer': 'GPR',
  'Junior Gameplay Programmer': 'GPR',
  'Character Artist': 'CHA',
  'Hard Surface Artist': 'HSA',
  'Rigging Artist': 'RGA',
  'Technical Artist': 'TEA',
  'Animator': 'ANM',
  'UI/UX Designer': 'UXD',
  'Sound Designer': 'SND',
};

export function createDefaultEmployeeDirectory(): EmployeeDirectory {
  return {
    departments: { ...DEPT_CODES },
    roles: { ...ROLE_CODES },
  };
}

export const ID_PATTERN = /^BT-(\d{2})-([A-Z]{3})-([A-Z]{3})-(\d{3})$/;
export const CODE_SEGMENT_PATTERN = /^[A-Z]{3}$/;
const KEY = 'dcs.lastSequence';

export function extractSequenceNumber(code: string): number {
  const match = ID_PATTERN.exec(code.trim());
  return match ? Number(match[4]) : 0;
}

export function maxSequenceInCodes(codes: string[]): number {
  return codes.reduce((max, c) => Math.max(max, extractSequenceNumber(c)), 0);
}

export function isEligibleForOfficialId(
  person: { name: string; status: string; joinDate: string },
  asOfDate: string = new Date().toISOString().slice(0, 10),
): { eligible: boolean; reason?: string } {
  if (!person.name.trim()) {
    return { eligible: false, reason: 'Cannot issue an official ID to an empty seat.' };
  }
  if (person.status === 'planned') {
    return {
      eligible: false,
      reason: 'Cannot issue an official ID to a planned seat before the person joins.',
    };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(person.joinDate)) {
    return { eligible: false, reason: 'A valid joining date is required before issuing an ID.' };
  }
  if (person.joinDate > asOfDate) {
    return {
      eligible: false,
      reason: `Cannot issue an official ID before the joining date (${person.joinDate}).`,
    };
  }
  return { eligible: true };
}

export function nextEmployeeId(
  existingCodes: string[],
  department: string,
  role: string,
  joinDate: string,
  options?: {
    directory?: EmployeeDirectory;
    minSequence?: number;
  },
): string {
  const deptMap = options?.directory?.departments ?? DEPT_CODES;
  const roleMap = options?.directory?.roles ?? ROLE_CODES;

  const dept = deptMap[department.trim()];
  const job = roleMap[role.trim()];
  if (!dept || !job) {
    throw new Error(
      `No official directory code for department "${department}" or role "${role}". Add it under Settings → Studio Directory first.`,
    );
  }
  if (!CODE_SEGMENT_PATTERN.test(dept) || !CODE_SEGMENT_PATTERN.test(job)) {
    throw new Error('Directory codes must be exactly 3 uppercase letters (A–Z).');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(joinDate)) {
    throw new Error('Invalid joining date; expected YYYY-MM-DD.');
  }

  const used = existingCodes.map(extractSequenceNumber);
  const stored =
    typeof localStorage === 'undefined' ? 0 : Number(localStorage.getItem(KEY) ?? 0);
  const seq = Math.max(stored, options?.minSequence ?? 0, 0, ...used) + 1;

  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(KEY, String(seq));
  }
  return `BT-${joinDate.slice(2, 4)}-${dept}-${job}-${String(seq).padStart(3, '0')}`;
}
