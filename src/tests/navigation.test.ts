import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ROUTE,
  NAV_SECTIONS,
  parseHashRoute,
  resolveTabRoute,
} from '../utils/navigation';

describe('Phase 1 — Section & Tab Navigation', () => {
  it('defines the 6 sidebar sections and all 14 tabs', () => {
    expect(NAV_SECTIONS.map((s) => s.label)).toEqual([
      'Home',
      'Money',
      'Team',
      'Assets',
      'Insights',
      'System',
    ]);
    expect(NAV_SECTIONS.flatMap((s) => s.tabs.map((t) => t.label))).toEqual([
      'Overview',
      'Ledger',
      'Expenses',
      'Running Costs',
      'Funding Plan',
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
    expect(parseHashRoute('#money/expenses')).toEqual({
      section: 'money',
      tab: 'expenses',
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
