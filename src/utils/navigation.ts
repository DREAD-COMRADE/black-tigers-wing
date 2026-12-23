export type SectionId = 'public' | 'home' | 'money' | 'team' | 'assets' | 'insights' | 'system';

export type TabId =
  | 'public'
  | 'public-allocations'
  | 'overview'
  | 'ledger'
  | 'expenses'
  | 'running-costs'
  | 'funding'
  | 'allocations'
  | 'people'
  | 'payroll'
  | 'raises'
  | 'hardware'
  | 'defects'
  | 'analytics'
  | 'simulator'
  | 'workspaces'
  | 'settings';

export interface NavTab {
  id: TabId;
  label: string;
}

export interface NavSection {
  id: SectionId;
  label: string;
  tabs: NavTab[];
}

export interface NavRoute {
  section: SectionId;
  tab: TabId;
}

export const NAV_SECTIONS: NavSection[] = [
  {
    id: 'public',
    label: 'Public',
    tabs: [
      { id: 'public', label: 'Overview' },
      { id: 'public-allocations', label: 'Allocations (%)' },
    ],
  },
  {
    id: 'home',
    label: 'Home',
    tabs: [{ id: 'overview', label: 'Overview' }],
  },
  {
    id: 'money',
    label: 'Money',
    tabs: [
      { id: 'ledger', label: 'Ledger' },
      { id: 'expenses', label: 'Expenses' },
      { id: 'running-costs', label: 'Running Costs' },
      { id: 'funding', label: 'Funding Plan' },
      { id: 'allocations', label: 'Allocations (%)' },
    ],
  },
  {
    id: 'team',
    label: 'Team',
    tabs: [
      { id: 'people', label: 'People' },
      { id: 'payroll', label: 'Payroll' },
      { id: 'raises', label: 'Raises and Bonus' },
    ],
  },
  {
    id: 'assets',
    label: 'Assets',
    tabs: [
      { id: 'hardware', label: 'Hardware' },
      { id: 'defects', label: 'Defects' },
    ],
  },
  {
    id: 'insights',
    label: 'Insights',
    tabs: [
      { id: 'analytics', label: 'Analytics' },
      { id: 'simulator', label: 'Simulator' },
    ],
  },
  {
    id: 'system',
    label: 'System',
    tabs: [
      { id: 'workspaces', label: 'Drafts (AI)' },
      { id: 'settings', label: 'Settings' },
    ],
  },
];

export const DEFAULT_ROUTE: NavRoute = { section: 'public', tab: 'public' };
const STORAGE_KEY = 'dcs.nav.v1';

export function getSection(sectionId: SectionId): NavSection {
  return NAV_SECTIONS.find((s) => s.id === sectionId) ?? NAV_SECTIONS[0]!;
}

export function resolveTabRoute(target: string): NavRoute {
  // Handle aliases from older internal screen names
  const normalized = target === 'money' ? 'ledger' : target === 'home' ? 'overview' : target;
  for (const sec of NAV_SECTIONS) {
    const match = sec.tabs.find((t) => t.id === normalized);
    if (match) {
      return { section: sec.id, tab: match.id };
    }
    if (sec.id === target) {
      return { section: sec.id, tab: sec.tabs[0]!.id };
    }
  }
  return DEFAULT_ROUTE;
}

export function isValidRoute(section: string, tab: string): section is SectionId {
  const sec = NAV_SECTIONS.find((s) => s.id === section);
  return Boolean(sec && sec.tabs.some((t) => t.id === tab));
}

export function parseHashRoute(hash: string): NavRoute | null {
  const cleaned = hash.replace(/^#\/?/, '').trim();
  if (!cleaned) return null;
  const [sec, tab] = cleaned.split('/');
  if (sec && tab && isValidRoute(sec, tab)) {
    return { section: sec, tab: tab as TabId };
  }
  if (sec) {
    const foundSec = NAV_SECTIONS.find((s) => s.id === sec);
    if (foundSec) {
      return { section: foundSec.id, tab: foundSec.tabs[0]!.id };
    }
  }
  return null;
}

export function loadSavedRoute(): NavRoute {
  if (typeof window !== 'undefined') {
    const fromHash = parseHashRoute(window.location.hash);
    if (fromHash) return fromHash;
  }
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<NavRoute>;
        if (parsed.section && parsed.tab && isValidRoute(parsed.section, parsed.tab)) {
          return { section: parsed.section, tab: parsed.tab };
        }
      }
    } catch {
      // Ignore corrupt storage and fall back to default
    }
  }
  return DEFAULT_ROUTE;
}

export function persistRoute(route: NavRoute): void {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(route));
    } catch {
      // Ignore storage quota errors
    }
  }
  if (typeof window !== 'undefined') {
    const nextHash = `#${route.section}/${route.tab}`;
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', nextHash);
    }
  }
}
