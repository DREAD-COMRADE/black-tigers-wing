import { createContext, useContext } from 'react';

export interface ThemeTokens {
  dark: boolean;
  page: string;
  surface: string;
  surfaceMuted: string;
  subtlePanel: string;
  card: string;
  border: string;
  text: string;
  muted: string;
  hoverRow: string;
  btnPrimary: string;
  btnSecondary: string;
  btnDanger: string;
  tabActive: string;
  tabInactive: string;
  input: string;
  badge: string;
  badgeStrong: string;
  badgeSuccess: string;
  badgeWarning: string;
  badgeDanger: string;
  badgeInfo: string;
  badgeBrand: string;
  textSuccess: string;
  textWarning: string;
  textDanger: string;
  textInfo: string;
  textBrand: string;
  bannerWarning: string;
  bannerDanger: string;
  tableHeader: string;
  chartGrid: string;
  chartAxis: string;
  chartPrimary: string;
  chartSecondary: string;
  chartTertiary: string;
  chartPositive: string;
  chartNegative: string;
}

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400';

const buttonMotion =
  'inline-flex items-center justify-center gap-1.5 rounded-lg transition-all duration-150 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none';

const badgeBase =
  'inline-flex items-center whitespace-nowrap leading-tight rounded-md font-medium border';

export function getThemeTokens(dark: boolean): ThemeTokens {
  if (dark) {
    return {
      dark: true,
      page: 'bg-zinc-950 text-zinc-100',
      surface: 'bg-zinc-900/95 border-zinc-800 text-zinc-100',
      surfaceMuted: 'bg-zinc-950/70 border-zinc-800/90 text-zinc-300',
      subtlePanel: 'bg-zinc-950/50 border border-zinc-800/80 rounded-lg text-zinc-300',
      card: 'bg-zinc-900/90 border border-zinc-800/90 rounded-xl p-4 sm:p-5 text-zinc-100 shadow-xs',
      border: 'border-zinc-800',
      text: 'text-zinc-100',
      muted: 'text-zinc-400',
      hoverRow: 'hover:bg-zinc-800/45 transition-colors',
      btnPrimary: `bg-zinc-100 text-zinc-950 hover:bg-white border border-zinc-100 font-medium shadow-xs ${buttonMotion} ${focusRing}`,
      btnSecondary: `bg-zinc-900 text-zinc-200 hover:bg-zinc-800 hover:text-white border border-zinc-700/90 font-medium ${buttonMotion} ${focusRing}`,
      btnDanger: `bg-zinc-950 text-zinc-100 hover:bg-zinc-800 border border-zinc-500 font-medium ${buttonMotion} ${focusRing}`,
      tabActive: `bg-zinc-800 text-zinc-100 border border-zinc-600 font-medium ${buttonMotion} ${focusRing}`,
      tabInactive: `bg-transparent text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60 border border-zinc-800 ${buttonMotion} ${focusRing}`,
      input:
        'bg-zinc-950/90 border border-zinc-700/90 text-zinc-100 placeholder-zinc-500 rounded-lg transition-colors focus:outline-none focus:border-zinc-300 focus:ring-2 focus:ring-zinc-400/25',
      badge: `${badgeBase} bg-zinc-800/80 text-zinc-300 border-zinc-700`,
      badgeStrong: `${badgeBase} bg-zinc-700 text-zinc-100 border-zinc-500`,
      badgeSuccess: `${badgeBase} bg-emerald-950/60 text-emerald-300/90 border-emerald-800/60`,
      badgeWarning: `${badgeBase} bg-zinc-800/80 text-zinc-200 border-zinc-600`,
      badgeDanger: `${badgeBase} bg-zinc-900 text-zinc-100 border-zinc-500`,
      badgeInfo: `${badgeBase} bg-zinc-800/80 text-zinc-300 border-zinc-700`,
      badgeBrand: `${badgeBase} bg-zinc-800 text-zinc-100 border-zinc-600`,
      textSuccess: 'text-emerald-400/90',
      textWarning: 'text-zinc-300',
      textDanger: 'text-zinc-100',
      textInfo: 'text-zinc-300',
      textBrand: 'text-zinc-100',
      bannerWarning: 'bg-zinc-950/80 border-zinc-700 text-zinc-200',
      bannerDanger: 'bg-zinc-950 border-zinc-500 text-zinc-100',
      tableHeader:
        'border-b border-zinc-800 bg-zinc-950/40 text-[11px] uppercase tracking-wider font-medium text-zinc-400',
      chartGrid: '#27272a',
      chartAxis: '#a1a1aa',
      chartPrimary: '#5d9b7f',
      chartSecondary: '#71717a',
      chartTertiary: '#d4d4d8',
      chartPositive: '#5d9b7f',
      chartNegative: '#71717a',
    };
  }

  return {
    dark: false,
    page: 'bg-zinc-50 text-zinc-950',
    surface: 'bg-white border-zinc-200 text-zinc-950',
    surfaceMuted: 'bg-zinc-100/80 border-zinc-200 text-zinc-700',
    subtlePanel: 'bg-zinc-50 border border-zinc-200/90 rounded-lg text-zinc-700',
    card: 'bg-white border border-zinc-200/90 rounded-xl p-4 sm:p-5 text-zinc-950 shadow-xs',
    border: 'border-zinc-200',
    text: 'text-zinc-950',
    muted: 'text-zinc-600',
    hoverRow: 'hover:bg-zinc-100/80 transition-colors',
    btnPrimary: `bg-zinc-950 text-white hover:bg-zinc-800 border border-zinc-950 font-medium shadow-xs ${buttonMotion} ${focusRing}`,
    btnSecondary: `bg-white text-zinc-900 hover:bg-zinc-100 border border-zinc-300 font-medium ${buttonMotion} ${focusRing}`,
    btnDanger: `bg-white text-zinc-950 hover:bg-zinc-100 border border-zinc-500 font-medium ${buttonMotion} ${focusRing}`,
    tabActive: `bg-zinc-200 text-zinc-950 border border-zinc-400 font-medium ${buttonMotion} ${focusRing}`,
    tabInactive: `bg-transparent text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 border border-zinc-200 ${buttonMotion} ${focusRing}`,
    input:
      'bg-white border border-zinc-300 text-zinc-950 placeholder-zinc-400 rounded-lg transition-colors focus:outline-none focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/15',
    badge: `${badgeBase} bg-zinc-100 text-zinc-700 border-zinc-300`,
    badgeStrong: `${badgeBase} bg-zinc-200 text-zinc-950 border-zinc-400`,
    badgeSuccess: `${badgeBase} bg-emerald-50 text-emerald-800 border-emerald-200`,
    badgeWarning: `${badgeBase} bg-zinc-100 text-zinc-800 border-zinc-300`,
    badgeDanger: `${badgeBase} bg-zinc-200 text-zinc-950 border-zinc-500`,
    badgeInfo: `${badgeBase} bg-zinc-100 text-zinc-700 border-zinc-300`,
    badgeBrand: `${badgeBase} bg-zinc-200 text-zinc-950 border-zinc-400`,
    textSuccess: 'text-emerald-700',
    textWarning: 'text-zinc-700',
    textDanger: 'text-zinc-950',
    textInfo: 'text-zinc-700',
    textBrand: 'text-zinc-950',
    bannerWarning: 'bg-zinc-100 border-zinc-300 text-zinc-800',
    bannerDanger: 'bg-zinc-200 border-zinc-500 text-zinc-950',
    tableHeader:
      'border-b border-zinc-200 bg-zinc-50/80 text-[11px] uppercase tracking-wider font-medium text-zinc-600',
    chartGrid: '#e4e4e7',
    chartAxis: '#52525b',
    chartPrimary: '#3d7a5e',
    chartSecondary: '#71717a',
    chartTertiary: '#18181b',
    chartPositive: '#3d7a5e',
    chartNegative: '#71717a',
  };
}

export const ThemeContext = createContext<ThemeTokens>(getThemeTokens(true));

export function useTheme(): ThemeTokens {
  return useContext(ThemeContext);
}
