import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ROUTE,
  NAV_SECTIONS,
  parseHashRoute,
  resolveTabRoute,
} from '../utils/navigation';

describe('Phase 1 — Section & Tab Navigation', () => {
  it('defines the 7 sidebar sections (Public + 6 admin) and all 17 tabs', () => {
    expect(DEFAULT_ROUTE).toEqual({ section: 'public', tab: 'public' });
    expect(NAV_SECTIONS.map((s) => s.label)).toEqual([
      'Public',
      'Home',
      'Money',
      'Team',
      'Assets',
      'Insights',
      'System',
    ]);
    expect(NAV_SECTIONS.flatMap((s) => s.tabs.map((t) => t.label))).toEqual([
      'Overview',
      'Allocations (%)',
      'Overview',
      'Ledger',
      'Expenses',
      'Running Costs',
      'Funding Plan',
      'Allocations (%)',
      'People',
      'Payroll',
      'Raises and Bonus',
      'Hardware',
      'Defects',
      'Analytics',
      'Simulator',
      'Drafts (AI)',
      'Settings',
    ]);
  });

  it('parses URL hash routes and falls back cleanly on unknown values', () => {
    expect(parseHashRoute('#public/public')).toEqual({
      section: 'public',
      tab: 'public',
    });
    expect(parseHashRoute('#public/public-allocations')).toEqual({
      section: 'public',
      tab: 'public-allocations',
    });
    expect(parseHashRoute('#money/expenses')).toEqual({
      section: 'money',
      tab: 'expenses',
    });
    expect(parseHashRoute('#money/allocations')).toEqual({
      section: 'money',
      tab: 'allocations',
    });
    expect(parseHashRoute('#team')).toEqual({
      section: 'team',
      tab: 'people',
    });
    expect(parseHashRoute('#invalid/nope')).toBeNull();
    expect(resolveTabRoute('payroll')).toEqual({
      section: 'team',
      tab: 'payroll',
    });
    expect(resolveTabRoute('unknown')).toEqual(DEFAULT_ROUTE);
  });
});
