// Draft & scenario workspaces: separate IndexedDB databases. Nothing reaches Main unless explicitly pushed from a draft.
export const MAIN_DB = 'DreadComradeStudioDB';
export const LEAN_DB = 'BlackTigersWing_LeanPlanDB';

export interface Draft {
  id: string;
  name: string;
  created: string;
  base: Record<string, string>;
}

export const PUSH_TABLES = [
  'people',
  'salaryChanges',
  'bonuses',
  'incentives',
  'advances',
  'incomes',
  'expenses',
  'runningCosts',
  'assets',
  'priceQuotes',
  'hardwareCartItems',
  'defects',
  'stages',
] as const;

const store = () => (typeof localStorage === 'undefined' ? null : localStorage);

export const listDrafts = (): Draft[] => JSON.parse(store()?.getItem('dcs.drafts') ?? '[]');
export const saveDrafts = (d: Draft[]) => store()?.setItem('dcs.drafts', JSON.stringify(d));
export const activeDbName = (): string => store()?.getItem('dcs.active') || MAIN_DB;

export function isLeanWorkspace(dbName = activeDbName()): boolean {
  return dbName === LEAN_DB;
}

export function getWorkspaceProfileKey(dbName = activeDbName()): 'main' | 'lean' {
  return dbName === LEAN_DB ? 'lean' : 'main';
}

type WorkspaceSwitcherFn = (dbName: string) => Promise<void> | void;
let liveSwitcher: WorkspaceSwitcherFn | null = null;

export function registerWorkspaceSwitcher(fn: WorkspaceSwitcherFn | null): void {
  liveSwitcher = fn;
}

export function switchTo(dbName: string): void {
  store()?.setItem('dcs.active', dbName);
  if (liveSwitcher) {
    void liveSwitcher(dbName);
    return;
  }
  if (typeof location !== 'undefined') {
    location.reload();
  }
}
