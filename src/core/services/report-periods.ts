import {
  addDays,
  addMonthsToKey,
  diffInDays,
  isMonthKey,
  isoDateSchema,
  monthEnd,
  monthKey,
  monthStart,
  parseIsoDate,
  type CurrencyCode,
  type DateRange,
  type IsoDate,
} from '@/core/domain';
import { dailyTotals, summarize, type SpendingItem } from './reports';

export type ReportPeriod = 'monthly' | 'yearly' | 'custom';
export type ReportSelection =
  | { period: 'monthly'; month: string }
  | { period: 'yearly'; year: string }
  | { period: 'custom'; from: string; to: string };

/** Invalid or unfinished controls never silently show a different period's totals. */
export function reportRange(selection: ReportSelection): DateRange | null {
  let range: DateRange;
  if (selection.period === 'monthly') {
    if (!isMonthKey(selection.month)) return null;
    range = { from: monthStart(selection.month), to: monthEnd(selection.month) };
  } else if (selection.period === 'yearly') {
    if (!/^[1-9]\d{3}$/.test(selection.year)) return null;
    range = { from: `${selection.year}-01-01`, to: `${selection.year}-12-31` };
  } else {
    range = { from: selection.from, to: selection.to };
  }
  if (
    !isoDateSchema.safeParse(range.from).success ||
    !isoDateSchema.safeParse(range.to).success ||
    range.from < '1000-01-01' ||
    range.to < range.from
  )
    return null;
  return range;
}

/** Current periods use elapsed calendar days; completed/future periods use their full length. */
export function reportDayCount(range: DateRange, today: IsoDate): number {
  const end = today >= range.from && today < range.to ? today : range.to;
  return diffInDays(range.from, end) + 1;
}

export interface ReportTrendPoint extends DateRange {
  unit: 'day' | 'month';
  income: number;
  expense: number;
}

/** Every point stays inside the selected range. Large custom ranges use at most 24 month buckets. */
export function reportTrend(
  items: readonly SpendingItem[],
  currency: CurrencyCode,
  range: DateRange,
): ReportTrendPoint[] {
  const days = diffInDays(range.from, range.to) + 1;
  if (days <= 62) {
    const totals = dailyTotals(items, currency, range.from, range.to);
    return Array.from({ length: days }, (_, index) => {
      const date = addDays(range.from, index);
      const { income = 0, expense = 0 } = totals.get(date) ?? {};
      return { from: date, to: date, unit: 'day', income, expense };
    });
  }
  const start = parseIsoDate(range.from);
  const end = parseIsoDate(range.to);
  const months = (end.year - start.year) * 12 + end.month - start.month + 1;
  const step = Math.ceil(months / 24);
  const points: ReportTrendPoint[] = [];
  for (let offset = 0; offset < months; offset += step) {
    const first = monthStart(addMonthsToKey(monthKey(range.from), offset));
    const last = monthEnd(
      addMonthsToKey(monthKey(range.from), Math.min(months - 1, offset + step - 1)),
    );
    const from = first < range.from ? range.from : first;
    const to = last > range.to ? range.to : last;
    points.push({ from, to, unit: 'month', ...summarize(items, currency, from, to) });
  }
  return points;
}
