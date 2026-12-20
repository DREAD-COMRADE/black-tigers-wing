export function getDaysInMonth(yearMonth: string): number {
  const [yStr, mStr] = yearMonth.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (!year || !month || month < 1 || month > 12) {
    throw new Error(`Invalid YYYY-MM month: ${yearMonth}`);
  }
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function getMonthNumber(yearMonth: string): number {
  const [, mStr] = yearMonth.split('-');
  const month = Number(mStr);
  if (!month || month < 1 || month > 12) {
    throw new Error(`Invalid YYYY-MM month: ${yearMonth}`);
  }
  return month;
}

export function addMonths(yearMonth: string, delta: number): string {
  const [yStr, mStr] = yearMonth.split('-');
  const year = Number(yStr);
  const month = Number(mStr) - 1;
  const date = new Date(Date.UTC(year, month + delta, 1));
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function toIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function getLastWorkingDayOfMonth(yearMonth: string): string {
  const [yStr, mStr] = yearMonth.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  let day = getDaysInMonth(yearMonth);

  while (day > 1) {
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    if (weekday !== 0 && weekday !== 6) {
      break;
    }
    day -= 1;
  }

  return toIsoDate(year, month, day);
}

export function getFinancialYear(isoDateOrMonth: string): string {
  const [yStr, mStr] = isoDateOrMonth.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (month >= 4) {
    const nextShort = String((year + 1) % 100).padStart(2, '0');
    return `FY ${year}-${nextShort}`;
  }
  const currShort = String(year % 100).padStart(2, '0');
  return `FY ${year - 1}-${currShort}`;
}

export function daysBetweenIso(startIso: string, endIso: string): number {
  const start = Date.parse(`${startIso}T00:00:00Z`);
  const end = Date.parse(`${endIso}T00:00:00Z`);
  return Math.round((end - start) / 86_400_000);
}
