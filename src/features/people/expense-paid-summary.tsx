'use client';

import { useTranslations } from 'next-intl';
import type { SharedExpense } from '@/core/domain';
import { useAppData } from '@/components/providers/app-data';
import { useFormat } from '@/hooks/use-format';
import { useLabels } from '@/hooks/use-labels';

export function ExpensePaidSummary({ expense }: { expense: SharedExpense }) {
  const t = useTranslations('people');
  const splits = useTranslations('splits');
  const { selfIds } = useAppData();
  const labels = useLabels();
  const format = useFormat();
  const share = expense.splits
    .filter((row) => selfIds.has(row.personId))
    .reduce((sum, row) => sum + row.owedAmount, 0);
  return (
    <span className="mt-0.5 block text-xs text-muted-foreground" dir="auto">
      {expense.payers
        .map((payer) =>
          selfIds.has(payer.personId)
            ? t('youPaid', { amount: format.money(payer.paidAmount, expense.currency) })
            : t('expensePaidBy', {
                name: labels.person(payer.personId),
                amount: format.money(payer.paidAmount, expense.currency),
              }),
        )
        .join(' · ')}
      {' · '}
      {splits('yourShareAmount', { amount: format.money(share, expense.currency) })}
    </span>
  );
}
