'use client';

import {
  ArrowLeftRight,
  ArrowRight,
  MoreHorizontal,
  Pencil,
  Plus,
  Share2,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import {
  todayIsoDate,
  type CurrencyCode,
  type Group,
  type Settlement,
  type SharedExpense,
} from '@/core/domain';
import {
  expenseNets,
  groupDebts,
  netsByCurrency,
  selfCanonicalizer,
  type CurrencyBalances,
  type Debt,
} from '@/core/services';
import { PageHeader } from '@/components/layout/page-header';
import { useAppData } from '@/components/providers/app-data';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Avatar, EmptyState, IconTile, Skeleton } from '@/components/ui/display';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/components/ui/overlays';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useFormat } from '@/hooks/use-format';
import { useLabels } from '@/hooks/use-labels';
import { useLiveQuery, useServices } from '@/hooks/use-live-query';
import { useUndoDelete } from '@/hooks/use-undo-delete';
import { useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { useUiStore } from '@/lib/stores/ui';
import { ShareGroupSheet } from '@/features/sharing/share-group-sheet';
import { LiveGroupBar } from '@/features/sharing/live-group-bar';
import { ExpensePaidSummary } from './expense-paid-summary';
import { AmountList } from './amount-list';
import { GroupSheet } from './group-sheet';
import { SettleSheet, type SettlePreset } from './settle-sheet';
import { SharedDeleteDialog, type SharedDeleteTarget } from './shared-delete-dialog';
import { SharedExpenseSheet } from './shared-expense-sheet';

type Activity =
  | { kind: 'expense'; date: string; createdAt: string; expense: SharedExpense }
  | { kind: 'settlement'; date: string; createdAt: string; settlement: Settlement };

export function GroupDetail({ groupId }: { groupId: string }) {
  const t = useTranslations('people');
  const tCommon = useTranslations('common');
  const { groupsById } = useAppData();
  const router = useRouter();
  const group = groupsById.get(groupId);

  if (!group || group.deletedAt) {
    return (
      <>
        <PageHeader title={t('groups')} backHref="/app/people" />
        <EmptyState
          icon={<Users />}
          title={t('notFound')}
          action={
            <Button variant="secondary" onClick={() => router.push('/app/people')}>
              {tCommon('back')}
            </Button>
          }
        />
      </>
    );
  }
  return <GroupDetailView group={group} />;
}

function GroupDetailView({ group }: { group: Group }) {
  const t = useTranslations('people');
  const tCommon = useTranslations('common');
  const tShared = useTranslations('sharedGroups');
  const { peopleById, selfIds } = useAppData();
  const services = useServices();
  const showError = useErrorToast();
  const undo = useUndoDelete();
  const format = useFormat();
  const labels = useLabels();
  const router = useRouter();

  const data = useLiveQuery(
    async (svc) => {
      const [expenses, settlements] = await Promise.all([
        svc.repos.sharedExpenses.listByGroup(group.id),
        svc.repos.settlements.listByGroup(group.id),
      ]);
      return { expenses, settlements };
    },
    [group.id],
  );

  const [expenseOpen, setExpenseOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<SharedExpense | null>(null);
  const [settleOpen, setSettleOpen] = useState(false);
  const [settlePreset, setSettlePreset] = useState<SettlePreset | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SharedDeleteTarget | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const view = useMemo(() => {
    if (!data) return undefined;
    const canonical = selfCanonicalizer(selfIds);
    const nets = netsByCurrency(data.expenses, data.settlements, canonical);
    const debts = groupDebts(data.expenses, data.settlements, canonical);
    const totals: CurrencyBalances = new Map();
    for (const expense of data.expenses) {
      totals.set(expense.currency, (totals.get(expense.currency) ?? 0) + expense.totalAmount);
    }
    const mine: CurrencyBalances = new Map();
    for (const [currency, byPerson] of nets) {
      let value = 0;
      for (const [personId, net] of byPerson) if (selfIds.has(personId)) value += net;
      if (value !== 0) mine.set(currency, value);
    }
    // Members first (in group order), then anyone else with a balance (e.g. removed members).
    const memberIds = [...new Set(group.memberIds.map(canonical))];
    for (const byPerson of nets.values()) {
      for (const [personId, net] of byPerson) {
        if (net !== 0 && !memberIds.includes(personId)) memberIds.push(personId);
      }
    }
    const memberNets = memberIds.map((personId) => {
      const amounts: CurrencyBalances = new Map();
      for (const [currency, byPerson] of nets) {
        const value = byPerson.get(personId) ?? 0;
        if (value !== 0) amounts.set(currency, value);
      }
      return { personId, amounts };
    });
    const activity: Activity[] = [
      ...data.expenses.map((expense): Activity => ({
        kind: 'expense',
        date: expense.date,
        createdAt: expense.createdAt,
        expense,
      })),
      ...data.settlements.map((settlement): Activity => ({
        kind: 'settlement',
        date: settlement.date,
        createdAt: settlement.createdAt,
        settlement,
      })),
    ].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
    return { debts, totals, mine, memberNets, activity };
  }, [data, selfIds, group.memberIds]);

  function openAddExpense() {
    setEditingExpense(null);
    setExpenseOpen(true);
  }

  function openSettle(preset: SettlePreset | null) {
    setSettlePreset(preset);
    setSettleOpen(true);
  }

  async function confirmDeleteGroup() {
    setBusy(true);
    try {
      const receipt = await services.people.removeGroup(group.id);
      undo(t('groupDeleted'), receipt);
      router.push('/app/people');
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  const memberCount = group.memberIds.filter((id) => {
    const person = peopleById.get(id);
    return person && !person.deletedAt;
  }).length;
  const debtRows = view
    ? [...view.debts.entries()].flatMap(([currency, debts]) =>
        debts.map((debt) => ({ currency, debt })),
      )
    : [];

  return (
    <>
      <PageHeader
        title={group.name}
        backHref="/app/people"
        subtitle={
          <span dir="auto">
            {t('membersCount', { count: memberCount })} · {group.currency}
          </span>
        }
        actions={
          <>
            <Button
              variant="glass"
              size="icon-sm"
              aria-label={tShared('share')}
              title={tShared('share')}
              onClick={() => setShareOpen(true)}
            >
              <Share2 />
            </Button>
            <Menu>
              <MenuTrigger asChild>
                <Button variant="glass" size="icon-sm" aria-label={tCommon('more')}>
                  <MoreHorizontal />
                </Button>
              </MenuTrigger>
              <MenuContent align="end">
                <MenuItem onSelect={() => setEditOpen(true)}>
                  <Pencil />
                  {t('editGroup')}
                </MenuItem>
                <MenuItem onSelect={() => setShareOpen(true)}>
                  <Share2 />
                  {tShared('share')}
                </MenuItem>
                <MenuSeparator />
                <MenuItem destructive onSelect={() => setDeleteOpen(true)}>
                  <Trash2 />
                  {tCommon('delete')}
                </MenuItem>
              </MenuContent>
            </Menu>
          </>
        }
      />

      <LiveGroupBar group={group} />

      {view === undefined ? (
        <div className="grid grid-cols-1 gap-3">
          <Skeleton className="h-40" />
          <Skeleton className="h-48" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start">
          <div className="grid min-w-0 grid-cols-1 gap-5 lg:sticky lg:top-6">
            <Card className="overflow-hidden">
              <div className="flex items-center gap-4 p-4">
                <IconTile icon={group.icon || 'users'} color={group.color} size="lg" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-muted-foreground">{t('yourBalance')}</p>
                  {view.mine.size === 0 ? (
                    <p className="text-lg font-semibold text-muted-foreground">{t('settledUp')}</p>
                  ) : (
                    [...view.mine.entries()].map(([currency, amount]) => (
                      <p
                        key={currency}
                        dir="auto"
                        className={cn(
                          'tabular text-xl font-bold sm:text-2xl',
                          amount > 0 ? 'text-positive' : 'text-negative',
                        )}
                      >
                        {amount > 0
                          ? t('owesYou', {
                              amount: format.money(amount, currency, { trimZeroFraction: true }),
                            })
                          : t('youOwe', {
                              amount: format.money(-amount, currency, { trimZeroFraction: true }),
                            })}
                      </p>
                    ))
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-border/60 px-4 py-3 text-sm">
                <span className="text-muted-foreground">{t('totalSpent')}</span>
                <AmountList
                  amounts={view.totals}
                  fallbackCurrency={group.currency}
                  className="text-end font-semibold"
                />
              </div>
              <div className="grid grid-cols-2 gap-2 px-4 pb-4">
                <Button variant="gradient" size="sm" onClick={openAddExpense}>
                  <Plus />
                  {t('addExpense')}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => openSettle(null)}
                  disabled={memberCount < 2}
                >
                  <ArrowLeftRight />
                  {t('settleUp')}
                </Button>
              </div>
            </Card>

            <section className="grid grid-cols-1 gap-2">
              <h2 className="text-sm font-semibold text-muted-foreground">{t('groupBalances')}</h2>
              <ul className="grid grid-cols-1 gap-1.5 rounded-3xl border border-border/60 bg-surface/50 p-2">
                {view.memberNets.map(({ personId, amounts }) => {
                  const person = peopleById.get(personId);
                  const name = labels.person(personId);
                  return (
                    <li key={personId} className="flex items-center gap-3 rounded-2xl p-2">
                      <Avatar
                        name={name}
                        color={person?.avatarColor ?? 'slate'}
                        size="sm"
                        label={name}
                      />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
                      {amounts.size === 0 ? (
                        <span className="text-xs text-muted-foreground">{t('settledUp')}</span>
                      ) : (
                        <span className="grid grid-cols-1 gap-0.5 text-end">
                          {[...amounts.entries()].map(([currency, amount]) => (
                            <span
                              key={currency}
                              dir="auto"
                              className={cn(
                                'tabular text-sm font-semibold',
                                amount > 0 ? 'text-positive' : 'text-negative',
                              )}
                            >
                              {amount > 0
                                ? t('getsBack', {
                                    amount: format.money(amount, currency, {
                                      trimZeroFraction: true,
                                    }),
                                  })
                                : t('owesAmount', {
                                    amount: format.money(-amount, currency, {
                                      trimZeroFraction: true,
                                    }),
                                  })}
                            </span>
                          ))}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="grid grid-cols-1 gap-2">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
                <Sparkles className="size-4" aria-hidden="true" />
                {t('simplify')}
              </h2>
              <p className="text-xs text-muted-foreground">{t('simplifyHint')}</p>
              {debtRows.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-border p-3 text-sm text-muted-foreground">
                  {t('allSettled')}
                </p>
              ) : (
                <ul className="grid grid-cols-1 gap-1.5">
                  {debtRows.map(({ currency, debt }) => (
                    <SuggestedPayment
                      key={`${currency}-${debt.from}-${debt.to}`}
                      currency={currency}
                      debt={debt}
                      onSettle={openSettle}
                    />
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className="grid min-w-0 grid-cols-1 gap-2">
            <h2 className="text-sm font-semibold text-muted-foreground">{t('activity')}</h2>
            {view.activity.length === 0 ? (
              <EmptyState
                icon={<Users />}
                title={t('noExpenses')}
                body={t('noExpensesBody')}
                className="rounded-3xl border border-dashed border-border"
                action={
                  <Button variant="gradient" onClick={openAddExpense}>
                    <Plus />
                    {t('addExpense')}
                  </Button>
                }
              />
            ) : (
              <ul className="grid grid-cols-1 gap-1.5">
                {view.activity.map((item) =>
                  item.kind === 'expense' ? (
                    <ExpenseRow
                      key={`e-${item.expense.id}`}
                      expense={item.expense}
                      onEdit={() => {
                        setEditingExpense(item.expense);
                        setExpenseOpen(true);
                      }}
                      onDelete={() => setDeleteTarget({ kind: 'expense', expense: item.expense })}
                    />
                  ) : (
                    <SettlementRow
                      key={`s-${item.settlement.id}`}
                      settlement={item.settlement}
                      onDelete={() =>
                        setDeleteTarget({ kind: 'settlement', settlement: item.settlement })
                      }
                    />
                  ),
                )}
              </ul>
            )}
            <p className="text-xs text-muted-foreground">{t('byCurrency')}</p>
          </section>
        </div>
      )}

      <SharedExpenseSheet
        open={expenseOpen}
        onOpenChange={setExpenseOpen}
        group={group}
        expense={editingExpense}
      />
      <SettleSheet
        key={settlePreset ? `${settlePreset.personId}-${settlePreset.currency}` : 'manual'}
        open={settleOpen}
        onOpenChange={setSettleOpen}
        group={group}
        preset={settlePreset}
      />
      <GroupSheet open={editOpen} onOpenChange={setEditOpen} group={group} />
      <ShareGroupSheet open={shareOpen} onOpenChange={setShareOpen} group={group} />
      {deleteTarget ? (
        <SharedDeleteDialog target={deleteTarget} onClose={() => setDeleteTarget(null)} />
      ) : null}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={t('groupDeleteTitle', { name: group.name })}
        description={t('groupDeleteBody')}
        confirmLabel={tCommon('delete')}
        destructive
        busy={busy}
        onConfirm={confirmDeleteGroup}
      />
    </>
  );
}

function SuggestedPayment({
  currency,
  debt,
  onSettle,
}: {
  currency: CurrencyCode;
  debt: Debt;
  onSettle: (preset: SettlePreset) => void;
}) {
  const t = useTranslations('people');
  const format = useFormat();
  const labels = useLabels();
  const { peopleById, selfIds } = useAppData();
  const fromSelf = selfIds.has(debt.from);
  const toSelf = selfIds.has(debt.to);
  const other = fromSelf ? debt.to : toSelf ? debt.from : null;
  const from = peopleById.get(debt.from);
  const to = peopleById.get(debt.to);
  const amount = format.money(debt.amount, currency, { trimZeroFraction: true });
  return (
    <li className="flex items-center gap-3 rounded-2xl border border-border/60 bg-surface/50 p-3">
      <span className="flex shrink-0 items-center gap-1" aria-hidden="true">
        <Avatar
          name={labels.person(debt.from)}
          color={from?.avatarColor ?? 'slate'}
          size="sm"
          className="size-7"
        />
        <ArrowRight className="size-3.5 text-muted-foreground rtl:rotate-180" />
        <Avatar
          name={labels.person(debt.to)}
          color={to?.avatarColor ?? 'slate'}
          size="sm"
          className="size-7"
        />
      </span>
      <p dir="auto" className="min-w-0 flex-1 text-sm">
        {fromSelf
          ? t('suggestedYouPay', { to: labels.person(debt.to), amount })
          : toSelf
            ? t('suggestedPaysYou', { from: labels.person(debt.from), amount })
            : t('suggestedPayment', {
                from: labels.person(debt.from),
                to: labels.person(debt.to),
                amount,
              })}
      </p>
      {other ? (
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            onSettle({
              personId: other,
              currency,
              amount: debt.amount,
              direction: fromSelf ? 'iPaid' : 'theyPaid',
            })
          }
        >
          {t('settleUp')}
        </Button>
      ) : null}
    </li>
  );
}

function ExpenseRow({
  expense,
  onEdit,
  onDelete,
}: {
  expense: SharedExpense;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations('people');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const labels = useLabels();
  const { selfIds } = useAppData();
  const money = (value: number) =>
    format.money(value, expense.currency, { trimZeroFraction: true });

  const openSharedRecord = useUiStore((state) => state.openSharedRecord);

  let mine = 0;
  for (const [personId, net] of expenseNets(expense)) if (selfIds.has(personId)) mine += net;
  const involved = [...expense.payers, ...expense.splits].some((entry) =>
    selfIds.has(entry.personId),
  );
  const effect = !involved
    ? t('notInvolved')
    : mine > 0
      ? t('youLent', { amount: money(mine) })
      : mine < 0
        ? t('youBorrowed', { amount: money(-mine) })
        : t('noBalanceChange');

  return (
    <li className="flex items-center gap-3 rounded-2xl border border-border/60 bg-surface/50 p-3">
      <button
        type="button"
        onClick={() => openSharedRecord({ kind: 'expense', id: expense.id })}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl text-start focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
      >
        <IconTile
          icon={labels.categoryIcon(expense.categoryId)}
          color={labels.categoryColor(expense.categoryId)}
          size="sm"
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold [overflow-wrap:anywhere]" dir="auto">
            {expense.description}
          </p>
          <p className="mt-0.5 truncate text-xs text-muted-foreground" dir="auto">
            {format.day(expense.date, todayIsoDate(), {
              today: tCommon('today'),
              yesterday: tCommon('yesterday'),
            })}{' '}
          </p>
          <ExpensePaidSummary expense={expense} />
        </div>
        <div className="shrink-0 text-end">
          <p className="tabular text-sm font-semibold" dir="auto">
            {money(expense.totalAmount)}
          </p>
          <p
            dir="auto"
            className={cn(
              'mt-0.5 text-[11px] font-medium',
              mine > 0 ? 'text-positive' : mine < 0 ? 'text-negative' : 'text-muted-foreground',
            )}
          >
            {effect}
          </p>
        </div>
      </button>
      <Menu>
        <MenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={tCommon('more')}
            className="text-muted-foreground"
          >
            <MoreHorizontal />
          </Button>
        </MenuTrigger>
        <MenuContent align="end">
          <MenuItem onSelect={onEdit}>
            <Pencil />
            {tCommon('edit')}
          </MenuItem>
          <MenuSeparator />
          <MenuItem destructive onSelect={onDelete}>
            <Trash2 />
            {tCommon('delete')}
          </MenuItem>
        </MenuContent>
      </Menu>
    </li>
  );
}

function SettlementRow({ settlement, onDelete }: { settlement: Settlement; onDelete: () => void }) {
  const t = useTranslations('people');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const labels = useLabels();
  const { selfIds } = useAppData();
  const amount = format.money(settlement.amount, settlement.currency, { trimZeroFraction: true });
  const line = selfIds.has(settlement.fromPersonId)
    ? t('settlementFromYou', { name: labels.person(settlement.toPersonId), amount })
    : selfIds.has(settlement.toPersonId)
      ? t('settlementToYou', { from: labels.person(settlement.fromPersonId), amount })
      : t('settlementLine', {
          from: labels.person(settlement.fromPersonId),
          to: labels.person(settlement.toPersonId),
          amount,
        });
  return (
    <li className="flex items-center gap-3 rounded-2xl border border-border/60 bg-surface/50 p-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
        <ArrowLeftRight className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p
          className="text-sm font-semibold [overflow-wrap:anywhere] whitespace-pre-wrap"
          dir="auto"
        >
          {settlement.note || t('settleUp')}
        </p>
        <p className="mt-0.5 truncate text-xs text-muted-foreground" dir="auto">
          {format.day(settlement.date, todayIsoDate(), {
            today: tCommon('today'),
            yesterday: tCommon('yesterday'),
          })}{' '}
          · {line}
        </p>
      </div>
      <p className="shrink-0 tabular text-sm font-semibold" dir="auto">
        {amount}
      </p>
      <Menu>
        <MenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={tCommon('more')}
            className="text-muted-foreground"
          >
            <MoreHorizontal />
          </Button>
        </MenuTrigger>
        <MenuContent align="end">
          <MenuItem destructive onSelect={onDelete}>
            <Trash2 />
            {tCommon('delete')}
          </MenuItem>
        </MenuContent>
      </Menu>
    </li>
  );
}
