'use client';

import { useId } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { CurrencyCode } from '@/core/domain';
import { useFormat } from '@/hooks/use-format';

export interface TrendDatum {
  label: string;
  income: number;
  expense: number;
}

export interface DonutDatum {
  name: string;
  value: number;
  color: string;
}

const tooltipStyle = {
  borderRadius: 12,
  border: '1px solid var(--border)',
  background: 'var(--popover)',
  color: 'var(--popover-foreground)',
  fontSize: 12,
  boxShadow: '0 12px 30px -18px oklch(0 0 0 / 0.5)',
} as const;

/** Income vs expenses inside the selected date range (lazy-loaded with Recharts). */
export function TrendChart({
  data,
  currency,
  incomeLabel,
  expenseLabel,
  ariaLabel,
}: {
  data: readonly TrendDatum[];
  currency: CurrencyCode;
  incomeLabel: string;
  expenseLabel: string;
  ariaLabel: string;
}) {
  const format = useFormat();
  const rawId = useId();
  const id = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const compact = (value: number) =>
    format.money(value, currency, { compact: true, trimZeroFraction: true });

  return (
    <div role="img" aria-label={ariaLabel} className="h-60 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={[...data]} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={`${id}-income`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--positive)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--positive)" stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id={`${id}-expense`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--negative)" stopOpacity={0.3} />
              <stop offset="100%" stopColor="var(--negative)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
            dy={6}
          />
          <YAxis
            width={54}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
            tickFormatter={(value) => compact(Number(value))}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            labelStyle={{ color: 'var(--muted-foreground)', fontWeight: 600 }}
            formatter={(value) => format.money(Number(value), currency, { trimZeroFraction: true })}
          />
          <Area
            type="monotone"
            dataKey="income"
            name={incomeLabel}
            stroke="var(--positive)"
            strokeWidth={2.5}
            fill={`url(#${id}-income)`}
            dot={false}
            activeDot={{ r: 4, strokeWidth: 0 }}
          />
          <Area
            type="monotone"
            dataKey="expense"
            name={expenseLabel}
            stroke="var(--negative)"
            strokeWidth={2.5}
            fill={`url(#${id}-expense)`}
            dot={false}
            activeDot={{ r: 4, strokeWidth: 0 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Category share donut with the total in the middle (lazy-loaded with Recharts). */
export function CategoryDonut({
  data,
  total,
  currency,
  centerLabel,
  ariaLabel,
}: {
  data: readonly DonutDatum[];
  total: number;
  currency: CurrencyCode;
  centerLabel: string;
  ariaLabel: string;
}) {
  const format = useFormat();
  return (
    <div role="img" aria-label={ariaLabel} className="relative h-60 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={[...data]}
            dataKey="value"
            nameKey="name"
            innerRadius="64%"
            outerRadius="88%"
            paddingAngle={2}
            stroke="var(--background)"
            strokeWidth={2}
          >
            {data.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(value) => format.money(Number(value), currency, { trimZeroFraction: true })}
          />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        <div className="text-center">
          <p className="text-[11px] font-medium text-muted-foreground">{centerLabel}</p>
          <p className="tabular text-lg font-bold tracking-tight">
            {format.money(total, currency, { compact: true, trimZeroFraction: true })}
          </p>
        </div>
      </div>
    </div>
  );
}
