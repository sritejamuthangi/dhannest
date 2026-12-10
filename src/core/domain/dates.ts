/**
 * Calendar dates are stored as `YYYY-MM-DD` strings (no time zone). They are interpreted as
 * the user's local calendar day. All arithmetic here is done in UTC on those strings so results
 * never shift with the device time zone or DST.
 */

export type IsoDate = string; // YYYY-MM-DD
export type MonthKey = string; // YYYY-MM

export interface DateRange {
  from: IsoDate;
  to: IsoDate;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_RE = /^(\d{4})-(\d{2})$/;

export function isIsoDate(value: string): boolean {
  const match = DATE_RE.exec(value);
  if (!match) return false;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (m < 1 || m > 12 || d < 1) return false;
  return d <= daysInMonth(y, m);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0');
}

export function toIsoDate(year: number, month: number, day: number): IsoDate {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

export function parseIsoDate(value: IsoDate): { year: number; month: number; day: number } {
  const match = DATE_RE.exec(value);
  if (!match) throw new RangeError(`Invalid ISO date: ${value}`);
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

/** Today's local calendar date (device time zone). */
export function todayIsoDate(now: Date = new Date()): IsoDate {
  return toIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** A UTC Date at midnight for formatting a calendar date with `timeZone: 'UTC'`. */
export function isoDateToUtcDate(value: IsoDate): Date {
  const { year, month, day } = parseIsoDate(value);
  return new Date(Date.UTC(year, month - 1, day));
}

function fromUtcDate(date: Date): IsoDate {
  return toIsoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

export function addDays(value: IsoDate, days: number): IsoDate {
  const date = isoDateToUtcDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return fromUtcDate(date);
}

/**
 * Adds months keeping the anchor day, clamped to the month length:
 * addMonths('2026-01-31', 1) → '2026-02-28'; addMonths('2026-01-31', 2, 31) → '2026-03-31'.
 */
export function addMonths(value: IsoDate, months: number, anchorDay?: number): IsoDate {
  const { year, month, day } = parseIsoDate(value);
  const index = year * 12 + (month - 1) + months;
  const newYear = Math.floor(index / 12);
  const newMonth = (index % 12) + 1;
  const wanted = anchorDay ?? day;
  return toIsoDate(newYear, newMonth, Math.min(wanted, daysInMonth(newYear, newMonth)));
}

export function addYears(value: IsoDate, years: number, anchorDay?: number): IsoDate {
  return addMonths(value, years * 12, anchorDay);
}

export function compareIsoDate(a: IsoDate, b: IsoDate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function diffInDays(from: IsoDate, to: IsoDate): number {
  return Math.round(
    (isoDateToUtcDate(to).getTime() - isoDateToUtcDate(from).getTime()) / 86_400_000,
  );
}

export function monthKey(value: IsoDate): MonthKey {
  return value.slice(0, 7);
}

export function isMonthKey(value: string): boolean {
  const match = MONTH_RE.exec(value);
  return !!match && Number(match[2]) >= 1 && Number(match[2]) <= 12;
}

export function monthStart(key: MonthKey): IsoDate {
  return `${key}-01`;
}

export function monthEnd(key: MonthKey): IsoDate {
  const [year, month] = key.split('-').map(Number) as [number, number];
  return toIsoDate(year, month, daysInMonth(year, month));
}

export function addMonthsToKey(key: MonthKey, months: number): MonthKey {
  return monthKey(addMonths(monthStart(key), months));
}

/** Inclusive list of month keys between two keys (ascending). */
export function monthRange(from: MonthKey, to: MonthKey): MonthKey[] {
  const out: MonthKey[] = [];
  let cursor = from;
  let guard = 0;
  while (cursor <= to && guard++ < 1200) {
    out.push(cursor);
    cursor = addMonthsToKey(cursor, 1);
  }
  return out;
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(value: IsoDate): number {
  return isoDateToUtcDate(value).getUTCDay();
}

/** Start of the week containing `value`, for a configurable first day of week (0 = Sunday). */
export function startOfWeek(value: IsoDate, firstDayOfWeek: number): IsoDate {
  const offset = (weekday(value) - firstDayOfWeek + 7) % 7;
  return addDays(value, -offset);
}

/** Calendar grid (weeks × 7 days) covering a month, padded with adjacent-month days. */
export function monthGrid(key: MonthKey, firstDayOfWeek: number): IsoDate[][] {
  const first = monthStart(key);
  const last = monthEnd(key);
  let cursor = startOfWeek(first, firstDayOfWeek);
  const weeks: IsoDate[][] = [];
  while (cursor <= last || weeks.length === 0) {
    const week: IsoDate[] = [];
    for (let i = 0; i < 7; i++) {
      week.push(cursor);
      cursor = addDays(cursor, 1);
    }
    weeks.push(week);
  }
  return weeks;
}

export function isoNow(now: Date = new Date()): string {
  return now.toISOString();
}
