'use client';

import { useTranslations } from 'next-intl';
import type { ActivityEntry } from '@/core/domain';
import { useAppData } from '@/components/providers/app-data';
import { IconTile } from '@/components/ui/display';
import { useFormat } from '@/hooks/use-format';
import { useLabels } from '@/hooks/use-labels';
import { cn } from '@/lib/utils';

/** One line in the activity feed, shared by the full history and the dashboard card. */
export function ActivityRow({ entry }: { entry: ActivityEntry }) {
  const t = useTranslations('activity');
  const tTransactions = useTranslations('transactions');
  const labels = useLabels();
  const format = useFormat();
  const { groupsById } = useAppData();

  const icon =
    entry.entity === 'transactions'
      ? entry.transactionType === 'transfer'
        ? 'arrow-left-right'
        : labels.categoryIcon(entry.categoryId)
      : entry.entity === 'sharedExpenses'
        ? 'users'
        : 'hand-heart';
  const color =
    entry.entity === 'transactions'
      ? entry.transactionType === 'transfer'
        ? 'slate'
        : labels.categoryColor(entry.categoryId)
      : entry.entity === 'sharedExpenses'
        ? 'violet'
        : 'sky';

  const fallbackTitle =
    entry.entity === 'transactions'
      ? entry.transactionType === 'transfer'
        ? tTransactions('types.transfer')
        : entry.categoryId
          ? labels.category(entry.categoryId)
          : entry.transactionType
            ? tTransactions(`types.${entry.transactionType}`)
            : t('fallbackTitle')
      : entry.entity === 'settlements'
        ? entry.personIds.map((id) => labels.person(id)).join(' → ')
        : t('sharedExpense');
  const title = entry.title || fallbackTitle;
  const group = entry.groupId ? groupsById.get(entry.groupId)?.name : undefined;
  const action = t(`actions.${entry.action}`);
  const entityLabel = t(`entities.${entry.entity}`);
  const subtitle = `${t('line', { action, entity: entityLabel })}${group ? ` · ${group}` : ''}`;

  const amount =
    entry.amount === null || entry.currency === null
      ? null
      : entry.entity === 'transactions' && entry.transactionType === 'expense'
        ? format.money(-entry.amount, entry.currency)
        : format.money(entry.amount, entry.currency);

  return (
    <li className="flex items-center gap-3 py-2.5">
      <IconTile icon={icon} color={color} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{title}</p>
        <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
      </div>
      <div className="shrink-0 text-end">
        {amount ? (
          <p
            className={cn(
              'tabular text-sm font-semibold',
              entry.entity === 'transactions' &&
                entry.transactionType === 'expense' &&
                'text-negative',
              entry.entity === 'transactions' &&
                entry.transactionType === 'income' &&
                'text-positive',
            )}
          >
            {amount}
          </p>
        ) : null}
        <time dateTime={entry.createdAt} className="block text-[11px] text-muted-foreground">
          {format.instant(entry.createdAt, { hour: 'numeric', minute: '2-digit' })}
        </time>
      </div>
    </li>
  );
}
