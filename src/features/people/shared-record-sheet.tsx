'use client';

import { Pencil, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { detectPreset, expenseDebts } from '@/core/services/splits';
import { useAppData } from '@/components/providers/app-data';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/display';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useFormat } from '@/hooks/use-format';
import { useLabels } from '@/hooks/use-labels';
import { useLiveQuery } from '@/hooks/use-live-query';
import type { SharedRecordTarget } from '@/lib/stores/ui';
import { SharedDeleteDialog, type SharedDeleteTarget } from './shared-delete-dialog';
import { SharedExpenseSheet } from './shared-expense-sheet';
import { SplitBreakdown } from './split-breakdown';

export function SharedRecordSheet({
  target,
  onClose,
}: {
  target: SharedRecordTarget;
  onClose: () => void;
}) {
  const t = useTranslations('splits');
  const common = useTranslations('common');
  const people = useTranslations('people');
  const format = useFormat();
  const labels = useLabels();
  const { groupsById, selfIds } = useAppData();
  const [view, setView] = useState(target.view ?? 'detail');
  const data = useLiveQuery<SharedDeleteTarget | null>(
    async (svc) => {
      if (target.kind === 'expense') {
        const expense = await svc.repos.sharedExpenses.get(target.id);
        return expense && !expense.deletedAt ? { kind: 'expense', expense } : null;
      }
      const settlement = await svc.repos.settlements.get(target.id);
      return settlement && !settlement.deletedAt ? { kind: 'settlement', settlement } : null;
    },
    [target.kind, target.id],
  );
  const expense = data?.kind === 'expense' ? data.expense : null;
  const settlement = data?.kind === 'settlement' ? data.settlement : null;
  const record = expense ?? settlement;
  const group = record?.groupId ? groupsById.get(record.groupId) : null;

  if (view === 'edit' && expense)
    return (
      <SharedExpenseSheet
        open
        expense={expense}
        group={group}
        onOpenChange={(open) => {
          if (!open) setView('detail');
        }}
      />
    );
  if (view === 'delete' && data)
    return (
      <SharedDeleteDialog
        target={data}
        onClose={(deleted) => {
          if (deleted) onClose();
          else setView('detail');
        }}
      />
    );

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        size="lg"
        title={
          expense?.description ??
          (settlement?.note ||
            (target.kind === 'expense' ? t('expenseDetails') : people('settleUp')))
        }
        description={group?.name}
        footer={
          record ? (
            <div className="flex gap-2">
              {expense ? (
                <Button variant="gradient" className="flex-1" onClick={() => setView('edit')}>
                  <Pencil />
                  {common('edit')}
                </Button>
              ) : null}
              <Button
                variant="destructive-soft"
                className="flex-1"
                onClick={() => setView('delete')}
              >
                <Trash2 />
                {common('delete')}
              </Button>
            </div>
          ) : undefined
        }
      >
        {data === undefined ? (
          <Skeleton className="h-48" />
        ) : !record ? (
          <p role="status">{t('recordMissing')}</p>
        ) : (
          <div className="grid gap-4">
            <div className="grid gap-1 rounded-2xl bg-primary-soft p-4">
              <span className="text-xs text-muted-foreground">
                {expense ? t('totalAmount') : common('amount')}
              </span>
              <p className="tabular text-3xl font-bold" dir="auto">
                {format.money(expense?.totalAmount ?? settlement?.amount ?? 0, record.currency)}
              </p>
              <p className="text-sm text-muted-foreground">{format.date(record.date)}</p>
            </div>
            {expense ? (
              <>
                <p className="text-sm">
                  <span className="text-muted-foreground">{t('mode')}: </span>
                  {detectPreset(expense)?.kind === 'full'
                    ? t('fullMode')
                    : t(`modes.${expense.splitMode}`)}
                </p>
                <SplitBreakdown
                  personIds={expense.splitInputs.map((input) => input.personId)}
                  payers={expense.payers}
                  splits={expense.splits}
                  currency={expense.currency}
                />
                <section className="grid gap-2">
                  <h3 className="text-sm font-semibold">{t('expenseDebts')}</h3>
                  <ul className="grid gap-1 text-sm">
                    {expenseDebts(expense).map((debt) => (
                      <li key={`${debt.from}-${debt.to}`} dir="auto">
                        {selfIds.has(debt.from)
                          ? t('debtFromYou', {
                              name: labels.person(debt.to),
                              amount: format.money(debt.amount, expense.currency),
                            })
                          : selfIds.has(debt.to)
                            ? t('debtToYou', {
                                name: labels.person(debt.from),
                                amount: format.money(debt.amount, expense.currency),
                              })
                            : t('debtLine', {
                                from: labels.person(debt.from),
                                to: labels.person(debt.to),
                                amount: format.money(debt.amount, expense.currency),
                              })}
                      </li>
                    ))}
                  </ul>
                  {expense.groupId ? (
                    <p className="text-xs text-muted-foreground">{t('groupDebtHint')}</p>
                  ) : null}
                </section>
                {expense.notes ? (
                  <p
                    className="min-w-0 text-sm [overflow-wrap:anywhere] whitespace-pre-wrap"
                    dir="auto"
                  >
                    {expense.notes}
                  </p>
                ) : null}
              </>
            ) : settlement ? (
              <p dir="auto">
                {people('settlementLine', {
                  from: labels.person(settlement.fromPersonId),
                  to: labels.person(settlement.toPersonId),
                  amount: format.money(settlement.amount, settlement.currency),
                })}
              </p>
            ) : null}
            <dl className="grid gap-2 border-t border-border/60 pt-3 text-sm">
              {expense?.createdBy ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{t('addedBy')}</dt>
                  <dd dir="auto">{labels.person(expense.createdBy)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{t('addedAt')}</dt>
                <dd>
                  <time dateTime={record.createdAt}>{format.timestamp(record.createdAt)}</time>
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{t('updatedAt')}</dt>
                <dd>
                  <time dateTime={record.updatedAt}>{format.timestamp(record.updatedAt)}</time>
                </dd>
              </div>
            </dl>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
