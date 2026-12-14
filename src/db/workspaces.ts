// Draft workspaces: separate databases. Nothing reaches Main until you push it.
export const MAIN_DB = 'DreadComradeStudioDB';
export interface Draft { id: string; name: string; created: string; base: Record<string, string> }
export const PUSH_TABLES = ['people', 'salaryChanges', 'bonuses', 'incentives', 'advances', 'incomes', 'expenses',
  'runningCosts', 'assets', 'priceQuotes', 'hardwareCartItems', 'defects', 'stages'] as const;

const store = () => (typeof localStorage === 'undefined' ? null : localStorage);
export const listDrafts = (): Draft[] => JSON.parse(store()?.getItem('dcs.drafts') ?? '[]');
export const saveDrafts = (d: Draft[]) => store()?.setItem('dcs.drafts', JSON.stringify(d));
export const activeDbName = (): string => store()?.getItem('dcs.active') || MAIN_DB;
export function switchTo(dbName: string) {
  store()?.setItem('dcs.active', dbName);
  location.reload();
}
