'use client';

import { Check } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { CurrencyCode, IsoDate } from '@/core/domain';
import { COMMON_CURRENCIES, currencyName } from '@/core/domain';
import { ICONS, Icon } from '@/components/ui/icon';
import { NativeSelect } from '@/components/ui/form';
import { TONE_NAMES, toneStyle } from '@/lib/colors';
import { cn } from '@/lib/utils';

export function CurrencySelect({
  value,
  onChange,
  id,
  include,
  className,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
}: {
  value: CurrencyCode;
  onChange: (currency: CurrencyCode) => void;
  id?: string;
  include?: readonly CurrencyCode[];
  className?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}) {
  const locale = useLocale();
  const codes = [...new Set([...(include ?? []), ...COMMON_CURRENCIES, value])];
  return (
    <NativeSelect
      id={id}
      value={value}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      onChange={(event) => onChange(event.target.value)}
      className={className}
    >
      {codes.map((code) => (
        <option key={code} value={code}>
          {code} — {currencyName(code, locale)}
        </option>
      ))}
    </NativeSelect>
  );
}

export function ColorPicker({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (color: string) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {TONE_NAMES.map((tone) => (
        <button
          key={tone}
          type="button"
          role="radio"
          aria-checked={value === tone}
          aria-label={tone}
          onClick={() => onChange(tone)}
          style={toneStyle(tone)}
          className={cn(
            'grid size-9 place-items-center rounded-full tone-solid text-white shadow-[inset_0_-2px_5px_oklch(0_0_0/0.18)] transition-transform',
            'focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none',
            value === tone
              ? 'scale-110 ring-2 ring-foreground ring-offset-2 ring-offset-background'
              : 'hover:scale-105',
          )}
        >
          {value === tone ? <Check className="size-4" strokeWidth={3} /> : null}
        </button>
      ))}
    </div>
  );
}

export function IconPicker({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (icon: string) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-7 gap-1.5 sm:grid-cols-9">
      {Object.keys(ICONS).map((name) => (
        <button
          key={name}
          type="button"
          role="radio"
          aria-checked={value === name}
          aria-label={name}
          onClick={() => onChange(name)}
          className={cn(
            'grid aspect-square place-items-center rounded-xl text-muted-foreground transition-colors',
            'hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none',
            value === name && 'bg-primary-soft text-primary',
          )}
        >
          <Icon name={name} className="size-5" />
        </button>
      ))}
    </div>
  );
}

export function DateField({
  value,
  onChange,
  id,
  today,
  className,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
}: {
  value: IsoDate;
  onChange: (date: IsoDate) => void;
  id?: string;
  today: IsoDate;
  className?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}) {
  const t = useTranslations('common');
  const yesterday = new Date(`${today}T00:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const yesterdayIso = yesterday.toISOString().slice(0, 10);
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <input
        id={id}
        type="date"
        value={value}
        max="9999-12-31"
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        onChange={(event) => {
          if (event.target.value) onChange(event.target.value);
        }}
        className="h-11 min-w-0 flex-1 rounded-xl border border-input bg-surface/70 px-3.5 text-base text-foreground shadow-press outline-none focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-ring md:text-[15px]"
      />
      <button
        type="button"
        onClick={() => onChange(today)}
        className={cn(
          'h-9 shrink-0 rounded-full px-3 text-[13px] font-medium transition-colors',
          value === today
            ? 'bg-primary-soft text-primary'
            : 'bg-muted text-muted-foreground hover:text-foreground',
        )}
      >
        {t('today')}
      </button>
      <button
        type="button"
        onClick={() => onChange(yesterdayIso)}
        className={cn(
          'h-9 shrink-0 rounded-full px-3 text-[13px] font-medium transition-colors',
          value === yesterdayIso
            ? 'bg-primary-soft text-primary'
            : 'bg-muted text-muted-foreground hover:text-foreground',
        )}
      >
        {t('yesterday')}
      </button>
    </div>
  );
}
