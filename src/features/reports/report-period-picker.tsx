'use client';

import { useTranslations } from 'next-intl';
import { monthKey, monthStart, monthEnd, type IsoDate } from '@/core/domain';
import type { ReportSelection } from '@/core/services';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { MonthStepper } from '@/components/ui/month-stepper';
import { SegmentedControl } from '@/components/ui/segmented-control';

export function ReportPeriodPicker({
  value,
  onChange,
  today,
  valid,
}: {
  value: ReportSelection;
  onChange: (value: ReportSelection) => void;
  today: IsoDate;
  valid: boolean;
}) {
  const t = useTranslations('reports');
  const common = useTranslations('common');
  return (
    <div className="mb-4 grid min-w-0 gap-3 rounded-2xl border border-border/60 bg-surface/40 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <SegmentedControl
          value={value.period}
          onChange={(period) =>
            onChange(
              period === 'monthly'
                ? { period, month: monthKey(today) }
                : period === 'yearly'
                  ? { period, year: today.slice(0, 4) }
                  : { period, from: monthStart(monthKey(today)), to: monthEnd(monthKey(today)) },
            )
          }
          label={t('period')}
          className="w-full sm:w-auto"
          options={[
            { value: 'monthly', label: t('monthly') },
            { value: 'yearly', label: t('yearly') },
            { value: 'custom', label: t('custom') },
          ]}
        />
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onChange({ period: 'monthly', month: monthKey(today) })}
        >
          {t('thisMonth')}
        </Button>
      </div>
      {value.period === 'monthly' ? (
        <MonthStepper
          month={value.month}
          onChange={(month) => onChange({ ...value, month })}
          previousLabel={t('previousMonth')}
          nextLabel={t('nextMonth')}
        />
      ) : value.period === 'yearly' ? (
        <Field label={t('year')} className="max-w-48">
          {(props) => (
            <Input
              {...props}
              type="text"
              className="max-w-full min-w-0"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={4}
              placeholder="2026"
              value={value.year}
              onChange={(event) =>
                onChange({ ...value, year: event.target.value.replace(/\D/g, '').slice(0, 4) })
              }
            />
          )}
        </Field>
      ) : (
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <Field label={common('from')} className="min-w-0">
            {(props) => (
              <Input
                {...props}
                type="date"
                className="max-w-full min-w-0"
                min="1000-01-01"
                max={value.to || '9999-12-31'}
                value={value.from}
                onChange={(event) => onChange({ ...value, from: event.target.value })}
              />
            )}
          </Field>
          <Field label={common('to')} className="min-w-0">
            {(props) => (
              <Input
                {...props}
                type="date"
                className="max-w-full min-w-0"
                min={value.from || '1000-01-01'}
                max="9999-12-31"
                value={value.to}
                onChange={(event) => onChange({ ...value, to: event.target.value })}
              />
            )}
          </Field>
        </div>
      )}
      {!valid ? (
        <p role="alert" className="text-sm text-destructive">
          {value.period === 'yearly' ? t('invalidYear') : t('invalidRange')}
        </p>
      ) : null}
    </div>
  );
}
