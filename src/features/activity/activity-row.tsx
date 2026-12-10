'use client';

import { MoreHorizontal, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ActivityEntry } from '@/core/domain';
import { useAppData } from '@/components/providers/app-data';
import { Button } from '@/components/ui/button';
import { IconTile } from '@/components/ui/display';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/overlays';
import { useFormat } from '@/hooks/use-format';
import { useLabels } from '@/hooks/use-labels';
import { cn } from '@/lib/utils';

/** One line in the activity feed, shared by the full history and the dashboard card. */
export function ActivityRow({
  entry,
  onDelete,
}: {
  entry: ActivityEntry;
  /** When set, the row offers a confirmed "remove from history" action. */
  onDelete?: () => void;
}) {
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
    <li className="flex min-w-0 items-start gap-3 py-2.5">
      <IconTile icon={icon} color={color} size="sm" />
      <div className="min-w-0 flex-1">
        <p
          className="text-sm font-semibold [overflow-wrap:anywhere] whitespace-pre-wrap"
          dir="auto"
        >
          {title}
        </p>
        <p className="text-xs [overflow-wrap:anywhere] text-muted-foreground">{subtitle}</p>
        <time
          dateTime={entry.createdAt}
          title={format.timestamp(entry.createdAt)}
          className="mt-1 block text-xs text-muted-foreground"
        >
          {format.instant(entry.createdAt, {
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
            timeZoneName: 'short',
          })}
        </time>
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
        {onDelete ? (
          <Menu>
            <MenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="mt-1 text-muted-foreground"
                aria-label={`${t('remove')}: ${title}`}
              >
                <MoreHorizontal />
              </Button>
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem destructive onSelect={onDelete}>
                <Trash2 />
                {t('remove')}
              </MenuItem>
            </MenuContent>
          </Menu>
        ) : null}
      </div>
    </li>
  );
}
