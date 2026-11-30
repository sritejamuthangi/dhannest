'use client';

import { Delete } from 'lucide-react';
import { currencySymbol, type CurrencyCode } from '@/core/domain';
import { formatKeypadValue, type KeypadKey } from '@/lib/money-input';
import { cn } from '@/lib/utils';

const KEYS: KeypadKey[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'backspace'];

export function AmountKeypad({
  value,
  currency,
  locale,
  exponent,
  onPress,
  labels,
  className,
}: {
  value: string;
  currency: CurrencyCode;
  locale: string;
  exponent: number;
  onPress: (key: KeypadKey) => void;
  labels: { keypad: string; backspace: string; decimal: string };
  className?: string;
}) {
  return (
    <div className={cn('grid gap-3', className)}>
      <div
        className="flex min-h-16 items-baseline justify-center gap-1.5 rounded-2xl bg-surface/60 px-4 py-3 shadow-press"
        aria-live="polite"
      >
        <span className="text-2xl font-semibold text-muted-foreground">
          {currencySymbol(currency, locale)}
        </span>
        <span className="tabular text-[42px] leading-none font-bold tracking-tight">
          {formatKeypadValue(value, locale) || '0'}
        </span>
      </div>
      <div role="group" aria-label={labels.keypad} className="grid grid-cols-3 gap-1.5">
        {KEYS.map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => onPress(key)}
            aria-label={
              key === 'backspace' ? labels.backspace : key === '.' ? labels.decimal : undefined
            }
            disabled={key === '.' && exponent === 0}
            className={cn(
              'grid h-12 place-items-center rounded-xl text-xl font-semibold transition-colors',
              'bg-surface/70 text-foreground shadow-press hover:bg-accent active:scale-[0.97] disabled:opacity-30',
              'focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none',
              key === 'backspace' && 'text-muted-foreground',
            )}
          >
            {key === 'backspace' ? <Delete className="size-5" /> : key === '.' ? '·' : key}
          </button>
        ))}
      </div>
    </div>
  );
}
