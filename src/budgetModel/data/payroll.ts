import type { PayrollRoleLocked } from './types';

export const PAYROLL_ROLES_LOCKED: PayrollRoleLocked[] = [
  { id: 'role_01', role: 'Game Director (founder)', isDirector: true, hardwareTier: '3A Direction & Design', monthlyGrossInr: 100000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
  { id: 'role_02', role: 'Lead Gameplay Programmer', isDirector: false, hardwareTier: '2 Gameplay Programming', monthlyGrossInr: 90000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
  { id: 'role_03', role: 'Technical Artist', isDirector: false, hardwareTier: '1 Heavy 3D & Level', monthlyGrossInr: 80000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
  { id: 'role_04', role: 'Character Artist', isDirector: false, hardwareTier: '1 Heavy 3D & Level', monthlyGrossInr: 70000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
  { id: 'role_05', role: 'Mid Gameplay Programmer', isDirector: false, hardwareTier: '2 Gameplay Programming', monthlyGrossInr: 50000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
  { id: 'role_06', role: 'Junior Gameplay Programmer', isDirector: false, hardwareTier: '2 Gameplay Programming', monthlyGrossInr: 40000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
  { id: 'role_07', role: 'Game Designer', isDirector: false, hardwareTier: '3A Direction & Design', monthlyGrossInr: 40000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
  { id: 'role_08', role: 'Environment Artist', isDirector: false, hardwareTier: '1 Heavy 3D & Level', monthlyGrossInr: 35000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
  { id: 'role_09', role: 'Hard Surface Artist', isDirector: false, hardwareTier: '1 Heavy 3D & Level', monthlyGrossInr: 35000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
  { id: 'role_10', role: 'Rigging Artist', isDirector: false, hardwareTier: '1 Heavy 3D & Level', monthlyGrossInr: 35000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
  { id: 'role_11', role: 'Level Designer', isDirector: false, hardwareTier: '1 Heavy 3D & Level', monthlyGrossInr: 30000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
  { id: 'role_12', role: 'UI/UX Designer', isDirector: false, hardwareTier: '3B UI/UX & Audio', monthlyGrossInr: 30000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
  { id: 'role_13', role: 'Sound Designer', isDirector: false, hardwareTier: '3B UI/UX & Audio', monthlyGrossInr: 30000, basicPct: 50, hraPctOfBasic: 40, source: 'LOCKED' },
];

export const LOCKED_INCREMENT_POLICY_NOTES: string[] = [
  'Increments are discretionary and tied to performance and company finances; a freeze is allowed, a pay cut generally needs written consent.',
  'Each level should have a salary band with a ceiling; staff at the top get promotion or one-time bonus, not a base rise.',
  'Where a seat needs mid-level experience, budget ₹6–8L for it, not ₹4L. Roles at ₹3.6–4.8L CTC suit juniors with 0–2 years.',
  'Market reference points cited earlier: India Inc increments around 9% in 2026 (Deloitte ~9.1%, Mercer ~9%, Aon juniors ~9.6%, tech/IT services ~6.8%).',
];

export const ROLE_TO_HARDWARE_TIERS = [
  { tier: '1 Heavy 3D & Level', seats: 6, roles: 'Environment, Character, Hard Surface, Rigging, Technical Artist, Level Designer', gpu: 'RTX 5060 Ti 16GB', cpuRam: 'Ryzen 7 9700X / 64GB DDR5-6000', storage: '2TB WD_BLACK SN850X' },
  { tier: '2 Gameplay Programming', seats: 3, roles: '3 Gameplay Programmers (Lead, Mid, Junior)', gpu: 'RTX 5060 8GB', cpuRam: 'Ryzen 9 9900X / 64GB', storage: '2TB SN850X' },
  { tier: '3A Direction & Design', seats: 2, roles: 'Game Director, Game Designer', gpu: 'RTX 5060 8GB', cpuRam: 'Ryzen 5 9600X / 32GB', storage: '2TB WD Blue SN580' },
  { tier: '3B UI/UX & Audio', seats: 2, roles: 'UI/UX Designer, Sound Designer', gpu: 'RTX 3050 6GB', cpuRam: 'Ryzen 5 9600X / 32GB', storage: '2TB SN580' },
];
