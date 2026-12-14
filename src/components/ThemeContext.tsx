import { createContext, useContext } from 'react';

export interface ThemeTokens {
  dark: boolean;
  page: string;
  surface: string;
  surfaceMuted: string;
  card: string;
  border: string;
  text: string;
  muted: string;
  btnPrimary: string;
  btnSecondary: string;
  btnDanger: string;
  tabActive: string;
  tabInactive: string;
  input: string;
  badge: string;
  badgeStrong: string;
  tableHeader: string;
  chartGrid: string;
  chartAxis: string;
  chartPrimary: string;
  chartSecondary: string;
  chartTertiary: string;
}

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400';

export function getThemeTokens(dark: boolean): ThemeTokens {
  if (dark) {
    return {
      dark: true,
      page: 'bg-zinc-950 text-zinc-100',
      surface: 'bg-zinc-900 border-zinc-800 text-zinc-100',
      surfaceMuted: 'bg-zinc-950/70 border-zinc-800 text-zinc-300',
      card: 'bg-zinc-900 border border-zinc-800 rounded p-4 text-zinc-100',
      border: 'border-zinc-800',
      text: 'text-zinc-100',
      muted: 'text-zinc-400',
      btnPrimary: `bg-zinc-100 text-zinc-950 hover:bg-white border border-zinc-100 font-medium ${focusRing}`,
      btnSecondary: `bg-zinc-900 text-zinc-200 hover:bg-zinc-800 border border-zinc-700 font-medium ${focusRing}`,
      btnDanger: `bg-zinc-950 text-zinc-100 hover:bg-zinc-800 border border-zinc-500 font-medium ${focusRing}`,
      tabActive: `bg-zinc-800 text-zinc-100 border border-zinc-600 font-medium ${focusRing}`,
      tabInactive: `bg-transparent text-zinc-400 hover:text-zinc-200 border border-zinc-800 ${focusRing}`,
      input:
        'bg-zinc-950 border border-zinc-700 text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-zinc-300',
      badge: 'bg-zinc-800/80 text-zinc-300 border border-zinc-700',
      badgeStrong: 'bg-zinc-700 text-zinc-100 border border-zinc-500 font-medium',
      tableHeader: 'border-b border-zinc-800 text-xs font-medium text-zinc-400',
      chartGrid: '#27272a',
      chartAxis: '#a1a1aa',
      chartPrimary: '#f4f4f5',
      chartSecondary: '#71717a',
      chartTertiary: '#3f3f46',
    };
  }

  return {
    dark: false,
    page: 'bg-zinc-50 text-zinc-950',
    surface: 'bg-white border-zinc-200 text-zinc-950',
    surfaceMuted: 'bg-zinc-100/70 border-zinc-200 text-zinc-700',
    card: 'bg-white border border-zinc-200 rounded p-4 text-zinc-950',
    border: 'border-zinc-200',
    text: 'text-zinc-950',
    muted: 'text-zinc-600',
    btnPrimary: `bg-zinc-950 text-white hover:bg-zinc-800 border border-zinc-950 font-medium ${focusRing}`,
    btnSecondary: `bg-white text-zinc-900 hover:bg-zinc-100 border border-zinc-300 font-medium ${focusRing}`,
    btnDanger: `bg-white text-zinc-950 hover:bg-zinc-100 border border-zinc-500 font-medium ${focusRing}`,
    tabActive: `bg-zinc-200 text-zinc-950 border border-zinc-400 font-medium ${focusRing}`,
    tabInactive: `bg-transparent text-zinc-600 hover:text-zinc-950 border border-zinc-200 ${focusRing}`,
    input:
      'bg-white border border-zinc-300 text-zinc-950 placeholder-zinc-400 focus:outline-none focus:border-zinc-900',
    badge: 'bg-zinc-100 text-zinc-700 border border-zinc-300',
    badgeStrong: 'bg-zinc-200 text-zinc-950 border border-zinc-400 font-medium',
    tableHeader: 'border-b border-zinc-200 text-xs font-medium text-zinc-600',
    chartGrid: '#e4e4e7',
    chartAxis: '#52525b',
    chartPrimary: '#18181b',
    chartSecondary: '#71717a',
    chartTertiary: '#d4d4d8',
  };
}

export const ThemeContext = createContext<ThemeTokens>(getThemeTokens(true));

export function useTheme(): ThemeTokens {
  return useContext(ThemeContext);
}
