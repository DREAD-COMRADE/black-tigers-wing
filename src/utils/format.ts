import type { Paise } from '../types/models';

const MONTH_ABBR = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function inrToPaise(inr: number): Paise {
  return Math.round(inr * 100);
}

export function paiseToInr(paise: Paise): number {
  return paise / 100;
}

export function formatINR(
  paise: Paise,
  options: { showDecimals?: 'auto' | 'always' | 'never' } = {},
): string {
  const { showDecimals = 'auto' } = options;
  const sign = paise < 0 ? '-' : '';
  const absPaise = Math.abs(paise);
  const inr = absPaise / 100;
  const hasFraction = absPaise % 100 !== 0;

  const fractionDigits =
    showDecimals === 'always' || (showDecimals === 'auto' && hasFraction) ? 2 : 0;

  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(inr);

  return `${sign}₹${formatted}`;
}

export function formatINRCompact(paise: Paise): string {
  const sign = paise < 0 ? '-' : '';
  const absInr = Math.abs(paise) / 100;

  if (absInr >= 1_00_00_000) {
    return `${sign}₹${(absInr / 1_00_00_000).toFixed(2)} Cr`;
  }
  if (absInr >= 1_00_000) {
    return `${sign}₹${(absInr / 1_00_000).toFixed(2)} L`;
  }
  return formatINR(paise);
}

export function formatDateDDMMMYYYY(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) return isoDate;
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  const day = match[3];
  const monthName = MONTH_ABBR[monthIdx];
  if (!monthName) return isoDate;
  return `${day} ${monthName} ${year}`;
}

export function formatMonthMMMYYYY(yearMonth: string | null | undefined): string {
  if (!yearMonth) return '—';
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth);
  if (!match) return yearMonth;
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  const monthName = MONTH_ABBR[monthIdx];
  if (!monthName) return yearMonth;
  return `${monthName} ${year}`;
}
