'use client';

import {
  addDays,
  addMonthsToKey,
  diffInDays,
  monthKey,
  type IsoDate,
  type MonthKey,
  type Statement,
} from '@/core/domain';
import { useTranslations } from 'next-intl';
import { useFormat } from '@/hooks/use-format';
import { useLabels } from '@/hooks/use-labels';
import { toneColor } from '@/lib/colors';

interface TrendPoint {
  key: string;
  label: string;
  income: number;
  expense: number;
}

/** Daily bars for short ranges, monthly bars for long ones, built from the frozen lines. */
function trendPoints(
  statement: Statement,
  dailyLabel: (date: IsoDate) => string,
  monthLabel: (month: MonthKey) => string,
): TrendPoint[] {
  const days = diffInDays(statement.from, statement.to) + 1;
  if (days <= 62) {
    const points: TrendPoint[] = [];
    for (let index = 0; index < days; index += 1) {
      const date = addDays(statement.from, index);
      points.push({ key: date, label: dailyLabel(date), income: 0, expense: 0 });
    }
    const byDate = new Map(points.map((point) => [point.key, point]));
    for (const line of statement.lines) {
      const point = byDate.get(line.date);
      if (!point) continue;
      if (line.kind === 'income') point.income += line.amount;
      else point.expense += line.amount;
    }
    return points;
  }

  const points: TrendPoint[] = [];
  const byMonth = new Map<string, TrendPoint>();
  let month = monthKey(statement.from);
  while (month <= monthKey(statement.to)) {
    const point = { key: month, label: monthLabel(month), income: 0, expense: 0 };
    byMonth.set(month, point);
    points.push(point);
    month = addMonthsToKey(month, 1);
  }
  for (const line of statement.lines) {
    const point = byMonth.get(monthKey(line.date));
    if (!point) continue;
    if (line.kind === 'income') point.income += line.amount;
    else point.expense += line.amount;
  }
  return points;
}

/** Compact income/expense column chart drawn with HTML bars, so phone text and PDFs stay readable. */
export function StatementTrend({ statement }: { statement: Statement }) {
  const t = useTranslations('statements');
  const format = useFormat();
  const points = trendPoints(
    statement,
    (date) => format.date(date, { day: 'numeric' }),
    (month) => format.month(month, { month: 'short' }),
  );
  if (points.length === 0) return null;

  const max = Math.max(1, ...points.map((point) => Math.max(point.income, point.expense)));
  const labelEvery = Math.max(1, Math.ceil(points.length / 8));

  return (
    <figure
      className="mt-6"
      role="img"
      aria-label={`${t('trend')}: ${t('moneyIn')} ${format.money(statement.income, statement.currency)}, ${t('moneyOut')} ${format.money(statement.expense, statement.currency)}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
          {t('trend')}
        </h3>
        <div className="flex items-center gap-3 text-[11px] font-medium text-slate-500">
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-emerald-600" />
            {t('moneyIn')}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-rose-600" />
            {t('moneyOut')}
          </span>
        </div>
      </div>
      <div className="relative mt-2 h-28 border-b border-slate-300" aria-hidden="true">
        {[0, 25, 50, 75].map((percent) => (
          <span
            key={percent}
            className="absolute inset-x-0 border-t border-dashed border-slate-200"
            style={{ top: `${percent}%` }}
          />
        ))}
        <div className="relative flex h-full items-end gap-px">
          {points.map((point) => (
            <div key={point.key} className="flex h-full flex-1 items-end justify-center gap-px">
              <span
                className="w-2/5 rounded-t-sm bg-emerald-700"
                style={{
                  height: `${(point.income / max) * 100}%`,
                  minHeight: point.income > 0 ? 2 : 0,
                }}
              />
              <span
                className="w-2/5 rounded-t-sm bg-rose-700"
                style={{
                  height: `${(point.expense / max) * 100}%`,
                  minHeight: point.expense > 0 ? 2 : 0,
                }}
              />
            </div>
          ))}
        </div>
      </div>
      <div className="mt-1 flex gap-px text-[10px] leading-tight text-slate-500" aria-hidden="true">
        {points.map((point, index) => (
          <span key={point.key} className="min-w-0 flex-1 text-center">
            {index % labelEvery === 0 ? (
              <span className="inline-block whitespace-nowrap">{point.label}</span>
            ) : null}
          </span>
        ))}
      </div>
    </figure>
  );
}

/** One stacked bar showing each category's share of spending. */
export function CategoryShareBar({ statement, label }: { statement: Statement; label: string }) {
  const labels = useLabels();
  if (statement.categories.length === 0) return null;
  return (
    <div
      role="img"
      aria-label={label}
      className="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
    >
      {statement.categories.map((row) => (
        <span
          key={row.categoryId ?? 'none'}
          style={{
            width: `${(row.amount / Math.max(1, statement.expense)) * 100}%`,
            backgroundColor: toneColor(
              row.categoryId ? labels.categoryColor(row.categoryId) : 'slate',
            ),
          }}
        />
      ))}
    </div>
  );
}
