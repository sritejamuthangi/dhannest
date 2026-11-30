'use client';

import { useTranslations } from 'next-intl';
import type { CurrencyCode } from '@/core/domain';
import { useFormat } from '@/hooks/use-format';
import { cn } from '@/lib/utils';

/** A stack of per-currency amounts, with a zero fallback in the primary currency. */
export function AmountList({
  amounts,
  fallbackCurrency,
  className,
}: {
  amounts: ReadonlyMap<CurrencyCode, number>;
  fallbackCurrency: CurrencyCode;
  className?: string;
}) {
  const format = useFormat();
  const entries = [...amounts.entries()];
  if (entries.length === 0) {
    return (
      <span dir="auto" className={cn('tabular', className)}>
        {format.money(0, fallbackCurrency, { trimZeroFraction: true })}
      </span>
    );
  }
  return (
    <span className={cn('tabular', className)}>
      {entries.map(([currency, amount]) => (
        <span key={currency} dir="auto" className="block">
          {format.money(amount, currency, { trimZeroFraction: true })}
        </span>
      ))}
    </span>
  );
}

/** "Owes you ₹X" / "You owe ₹X" lines for one friend, or "Settled up". */
export function PersonBalance({
  amounts,
  size = 'sm',
  className,
}: {
  amounts: ReadonlyMap<CurrencyCode, number>;
  size?: 'sm' | 'lg';
  className?: string;
}) {
  const t = useTranslations('people');
  const format = useFormat();
  const entries = [...amounts.entries()];
  if (entries.length === 0) {
    return (
      <span
        className={cn(
          'block text-muted-foreground',
          size === 'lg' ? 'text-lg font-semibold' : 'text-xs',
          className,
        )}
      >
        {t('settledUp')}
      </span>
    );
  }
  return (
    <span className={cn('grid gap-0.5', className)}>
      {entries.map(([currency, amount]) => (
        <span
          key={currency}
          dir="auto"
          className={cn(
            'tabular font-semibold',
            size === 'lg' ? 'text-xl font-bold sm:text-2xl' : 'text-sm',
            amount < 0 ? 'text-negative' : 'text-positive',
          )}
        >
          {amount < 0
            ? t('youOwe', {
                amount: format.money(-amount, currency, { trimZeroFraction: true }),
              })
            : t('owesYou', {
                amount: format.money(amount, currency, { trimZeroFraction: true }),
              })}
        </span>
      ))}
    </span>
  );
}
