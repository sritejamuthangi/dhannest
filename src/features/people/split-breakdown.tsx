'use client';

import { useTranslations } from 'next-intl';
import type { CurrencyCode, Payer, SplitShare } from '@/core/domain';
import { useAppData } from '@/components/providers/app-data';
import { Avatar } from '@/components/ui/display';
import { useFormat } from '@/hooks/use-format';
import { useLabels } from '@/hooks/use-labels';

/** The same paid/share breakdown in the editor preview and saved expense details. */
export function SplitBreakdown({
  personIds,
  payers,
  splits,
  currency,
}: {
  personIds: readonly string[];
  payers: readonly Payer[];
  splits: readonly SplitShare[];
  currency: CurrencyCode;
}) {
  const t = useTranslations('splits');
  const labels = useLabels();
  const format = useFormat();
  const { peopleById } = useAppData();
  const paid = new Map(payers.map((payer) => [payer.personId, payer.paidAmount]));
  const owed = new Map(splits.map((split) => [split.personId, split.owedAmount]));
  const ids = [...new Set([...personIds, ...paid.keys(), ...owed.keys()])];
  return (
    <div className="overflow-x-auto rounded-2xl border border-border/60 bg-surface/50">
      <table className="w-full text-sm">
        <caption className="sr-only">{t('breakdownTitle')}</caption>
        <thead className="text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="px-3 py-2 text-start font-medium">
              {t('person')}
            </th>
            <th scope="col" className="px-3 py-2 text-end font-medium">
              {t('paidAmount')}
            </th>
            <th scope="col" className="px-3 py-2 text-end font-medium">
              {t('share')}
            </th>
          </tr>
        </thead>
        <tbody>
          {ids.map((id) => (
            <tr key={id} className="border-t border-border/50">
              <th scope="row" className="px-3 py-2.5 text-start font-medium">
                <span className="flex items-center gap-2">
                  <span aria-hidden="true">
                    <Avatar
                      name={labels.person(id)}
                      color={peopleById.get(id)?.avatarColor ?? 'slate'}
                      size="sm"
                      className="size-7"
                    />
                  </span>
                  <span className="break-words">{labels.person(id)}</span>
                </span>
              </th>
              <td className="px-3 py-2.5 text-end tabular" dir="auto">
                {format.money(paid.get(id) ?? 0, currency)}
              </td>
              <td className="px-3 py-2.5 text-end tabular" dir="auto">
                {format.money(owed.get(id) ?? 0, currency)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
