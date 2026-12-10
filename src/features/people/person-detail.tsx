'use client';

import {
  ArrowLeftRight,
  ChevronRight,
  MoreHorizontal,
  Pencil,
  Plus,
  Share2,
  Sparkles,
  Trash2,
  UserX,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState, type ReactNode } from 'react';
import {
  todayIsoDate,
  type CurrencyCode,
  type Person,
  type Settlement,
  type SharedExpense,
} from '@/core/domain';
import {
  balancesWithSelfByContext,
  NO_GROUP,
  personLedger,
  type CurrencyBalances,
  type LedgerEntry,
  type LedgerSummary,
} from '@/core/services';
import { PageHeader } from '@/components/layout/page-header';
import { useAppData } from '@/components/providers/app-data';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Avatar, Badge, EmptyState, IconTile, Skeleton } from '@/components/ui/display';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/components/ui/overlays';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useFormat } from '@/hooks/use-format';
import { useLabels } from '@/hooks/use-labels';
import { useLiveQuery, useServices } from '@/hooks/use-live-query';
import { useUndoDelete } from '@/hooks/use-undo-delete';
import { Link, useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { useUiStore } from '@/lib/stores/ui';
import { ExpensePaidSummary } from './expense-paid-summary';
import { PersonBalance } from './amount-list';
import { PersonSheet } from './person-sheet';
import { SettleSheet } from './settle-sheet';
import { ShareSummarySheet } from './share-summary-sheet';
import { SharedDeleteDialog, type SharedDeleteTarget } from './shared-delete-dialog';
import { SharedExpenseSheet } from './shared-expense-sheet';

export function PersonDetail({ personId }: { personId: string }) {
  const t = useTranslations('people');
  const tCommon = useTranslations('common');
  const { peopleById } = useAppData();
  const router = useRouter();
  const person = peopleById.get(personId);

  if (!person || person.deletedAt || person.isSelf) {
    return (
      <>
        <PageHeader title={t('title')} backHref="/app/people" />
        <EmptyState
          icon={<UserX />}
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
  return <PersonDetailView person={person} />;
}

function PersonDetailView({ person }: { person: Person }) {
  const t = useTranslations('people');
  const tCommon = useTranslations('common');
  const { selfIds, groupsById } = useAppData();
  const services = useServices();
  const showError = useErrorToast();
  const undo = useUndoDelete();
  const format = useFormat();
  const labels = useLabels();
  const router = useRouter();
  const name = labels.person(person.id);

  const data = useLiveQuery(async (svc) => {
    const [expenses, settlements] = await Promise.all([
      svc.repos.sharedExpenses.list(),
      svc.repos.settlements.list(),
    ]);
    return { expenses, settlements };
  }, []);

  const [expenseOpen, setExpenseOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<SharedExpense | null>(null);
  const [settleOpen, setSettleOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [personEditOpen, setPersonEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SharedDeleteTarget | null>(null);
  const [busy, setBusy] = useState(false);

  const view = useMemo(() => {
    if (!data) return undefined;
    const ledger = personLedger(selfIds, person.id, data.expenses, data.settlements);
    const contexts =
      balancesWithSelfByContext(selfIds, data.expenses, data.settlements).get(person.id) ??
      new Map<string, CurrencyBalances>();
    const balance: CurrencyBalances = new Map();
    for (const amounts of contexts.values()) {
      for (const [currency, value] of amounts) {
        balance.set(currency, (balance.get(currency) ?? 0) + value);
      }
    }
    for (const [currency, value] of balance) if (value === 0) balance.delete(currency);
    return {
      ledger,
      contexts,
      balance,
      expensesById: new Map(data.expenses.map((row) => [row.id, row])),
      settlementsById: new Map(data.settlements.map((row) => [row.id, row])),
    };
  }, [data, selfIds, person.id]);

  function openAddExpense() {
    setEditingExpense(null);
    setExpenseOpen(true);
  }

  async function confirmDeletePerson() {
    setBusy(true);
    try {
      const receipt = await services.people.remove(person.id);
      undo(t('deleted'), receipt);
      router.push('/app/people');
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  const firstBalance = view ? [...view.balance.entries()][0] : undefined;
  const entries = view ? [...view.ledger.entries].reverse() : [];
  const hasAdjustments = entries.some((entry) => entry.kind === 'groupAdjustment');
  const showContexts =
    view !== undefined &&
    (view.contexts.size > 1 || (view.contexts.size === 1 && !view.contexts.has(NO_GROUP)));

  return (
    <>
      <PageHeader
        title={name}
        backHref="/app/people"
        subtitle={
          person.note ? (
            <span
              className="block max-w-prose [overflow-wrap:anywhere] whitespace-pre-wrap"
              dir="auto"
            >
              {person.note}
            </span>
          ) : undefined
        }
        actions={
          <Menu>
            <MenuTrigger asChild>
              <Button variant="glass" size="icon-sm" aria-label={tCommon('more')}>
                <MoreHorizontal />
              </Button>
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem onSelect={() => setPersonEditOpen(true)}>
                <Pencil />
                {t('edit')}
              </MenuItem>
              <MenuItem onSelect={() => setShareOpen(true)}>
                <Share2 />
                {t('shareSummary')}
              </MenuItem>
              <MenuSeparator />
              <MenuItem destructive onSelect={() => setDeleteOpen(true)}>
                <Trash2 />
                {tCommon('delete')}
              </MenuItem>
            </MenuContent>
          </Menu>
        }
      />

      {view === undefined ? (
        <div className="grid grid-cols-1 gap-3">
          <Skeleton className="h-40" />
          <Skeleton className="h-64" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start">
          <Card className="overflow-hidden lg:sticky lg:top-6">
            <div className="flex items-center gap-4 p-4">
              <Avatar name={name} color={person.avatarColor} size="xl" label={name} />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-muted-foreground">{t('yourBalance')}</p>
                <PersonBalance amounts={view.balance} size="lg" className="mt-0.5" />
                {person.phone || person.email ? (
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {[person.phone, person.email].filter(Boolean).join(' · ')}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 px-4 pb-4">
              <Button variant="gradient" size="sm" onClick={openAddExpense}>
                <Plus />
                {t('addExpense')}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setSettleOpen(true)}>
                <ArrowLeftRight />
                {t('settleUp')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="col-span-2"
                onClick={() => setShareOpen(true)}
              >
                <Share2 />
                {t('shareSummary')}
              </Button>
            </div>

            {showContexts ? (
              <section className="border-t border-border/60 px-4 py-3">
                <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {t('byGroup')}
                </h2>
                <ul className="mt-2 grid gap-1.5">
                  {[...view.contexts.entries()].map(([context, amounts]) => {
                    const group = context ? groupsById.get(context) : undefined;
                    const label = group ? group.name : t('outsideGroups');
                    return (
                      <li key={context || 'none'} className="flex items-start gap-2 text-sm">
                        {group ? (
                          <Link
                            href={`/app/people?group=${group.id}`}
                            className="min-w-0 flex-1 truncate font-medium text-primary hover:underline"
                          >
                            {label}
                          </Link>
                        ) : (
                          <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
                        )}
                        <PersonBalance amounts={amounts} className="text-end" />
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}

            {view.ledger.summaries.length > 0 ? (
              <section className="border-t border-border/60 px-4 py-3">
                <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {t('breakdown')}
                </h2>
                <div className="mt-2 grid gap-3">
                  {view.ledger.summaries.map((summary) => (
                    <Breakdown key={summary.currency} summary={summary} name={name} />
                  ))}
                </div>
                <a
                  href="#person-history"
                  className="mt-2 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary underline-offset-4 hover:underline"
                >
                  {t('viewExpenses')}
                  <ChevronRight className="size-4 rtl:rotate-180" />
                </a>
              </section>
            ) : null}
          </Card>

          <section
            id="person-history"
            className="grid min-w-0 scroll-mt-6 grid-cols-1 gap-2"
            tabIndex={-1}
          >
            <h2 className="text-sm font-semibold text-muted-foreground">{t('ledger')}</h2>
            {entries.length === 0 ? (
              <EmptyState
                icon={<ArrowLeftRight />}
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
                {entries.map((entry) => (
                  <LedgerRow
                    key={`${entry.kind}-${entry.id}`}
                    entry={entry}
                    name={name}
                    expense={entry.kind === 'expense' ? view.expensesById.get(entry.id) : undefined}
                    settlement={
                      entry.kind === 'settlement' ? view.settlementsById.get(entry.id) : undefined
                    }
                    onEdit={(expense) => {
                      setEditingExpense(expense);
                      setExpenseOpen(true);
                    }}
                    onDelete={setDeleteTarget}
                  />
                ))}
              </ul>
            )}
            {hasAdjustments ? (
              <p className="flex gap-2 text-xs text-muted-foreground">
                <Sparkles className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                {t('groupAdjustmentHint')}
              </p>
            ) : null}
            <p className="text-xs text-muted-foreground">{t('byCurrency')}</p>
          </section>
        </div>
      )}

      <SharedExpenseSheet
        open={expenseOpen}
        onOpenChange={setExpenseOpen}
        participants={[person.id]}
        expense={editingExpense}
      />
      <SettleSheet open={settleOpen} onOpenChange={setSettleOpen} person={person} />
      <ShareSummarySheet open={shareOpen} onOpenChange={setShareOpen} person={person} />
      <PersonSheet open={personEditOpen} onOpenChange={setPersonEditOpen} person={person} />
      {deleteTarget ? (
        <SharedDeleteDialog target={deleteTarget} onClose={() => setDeleteTarget(null)} />
      ) : null}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={t('deleteTitle', { name })}
        description={
          firstBalance
            ? t('deleteBalanceWarning', {
                name,
                amount: format.money(Math.abs(firstBalance[1]), firstBalance[0], {
                  trimZeroFraction: true,
                }),
              })
            : t('deleteBody')
        }
        confirmLabel={firstBalance ? t('deleteConfirmBalance') : tCommon('delete')}
        destructive
        busy={busy}
        onConfirm={confirmDeletePerson}
      />
    </>
  );
}

/** "Ravi paid ₹2,000, your share ₹1,000 · You paid ₹1,000, Ravi's share ₹200 · Net: …" */
function Breakdown({ summary, name }: { summary: LedgerSummary; name: string }) {
  const t = useTranslations('people');
  const format = useFormat();
  const money = (value: number, options?: { signDisplay?: 'exceptZero' }) =>
    format.money(value, summary.currency, { trimZeroFraction: true, ...options });
  return (
    <div className="grid grid-cols-1 gap-1 text-sm">
      {summary.friendPaid > 0 || summary.yourShare > 0 ? (
        <p dir="auto">
          {t('theyPaid', {
            name,
            paid: money(summary.friendPaid),
            share: money(summary.yourShare),
          })}
        </p>
      ) : null}
      {summary.youPaid > 0 || summary.theirShare > 0 ? (
        <p dir="auto">
          {t('youPaidFor', {
            name,
            paid: money(summary.youPaid),
            share: money(summary.theirShare),
          })}
        </p>
      ) : null}
      {summary.settlementsFromYou > 0 ? (
        <p dir="auto">
          {t('settlementFromYou', { name, amount: money(summary.settlementsFromYou) })}
        </p>
      ) : null}
      {summary.settlementsFromThem > 0 ? (
        <p dir="auto">
          {t('settlementFromThem', { name, amount: money(summary.settlementsFromThem) })}
        </p>
      ) : null}
      {summary.groupAdjustment !== 0 ? (
        <p dir="auto">
          {t('simplifiedLine', {
            amount: money(summary.groupAdjustment, { signDisplay: 'exceptZero' }),
          })}
        </p>
      ) : null}
      <p
        dir="auto"
        className={cn(
          'font-semibold',
          summary.net > 0
            ? 'text-positive'
            : summary.net < 0
              ? 'text-negative'
              : 'text-muted-foreground',
        )}
      >
        {summary.net > 0
          ? t('netOwesYou', { name, amount: money(summary.net) })
          : summary.net < 0
            ? t('netYouOwe', { amount: money(-summary.net) })
            : t('netSettled')}
      </p>
    </div>
  );
}

function LedgerRow({
  entry,
  name,
  expense,
  settlement,
  onEdit,
  onDelete,
}: {
  entry: LedgerEntry;
  name: string;
  expense: SharedExpense | undefined;
  settlement: Settlement | undefined;
  onEdit: (expense: SharedExpense) => void;
  onDelete: (target: SharedDeleteTarget) => void;
}) {
  const t = useTranslations('people');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const labels = useLabels();
  const { groupsById, selfIds } = useAppData();
  const openSharedRecord = useUiStore((state) => state.openSharedRecord);
  const group = entry.groupId ? groupsById.get(entry.groupId) : undefined;
  const money = (value: number, currency: CurrencyCode = entry.currency) =>
    format.money(value, currency, { trimZeroFraction: true });
  const day = format.day(entry.date, todayIsoDate(), {
    today: tCommon('today'),
    yesterday: tCommon('yesterday'),
  });

  let title: string;
  let detail: string | null;
  let icon: ReactNode;
  if (entry.kind === 'groupAdjustment') {
    // Explained once below the list (groupAdjustmentHint).
    title = t('groupAdjustment', { group: group?.name ?? '—' });
    detail = null;
    icon = <IconTile icon={group?.icon || 'users'} color={group?.color ?? 'violet'} size="sm" />;
  } else if (entry.kind === 'settlement') {
    title = entry.title || t('settleUp');
    detail =
      entry.effect >= 0
        ? t('settlementFromYou', { name, amount: money(entry.effect) })
        : t('settlementFromThem', { name, amount: money(-entry.effect) });
    icon = (
      <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
        <ArrowLeftRight className="size-4" aria-hidden="true" />
      </span>
    );
  } else {
    title = entry.title;
    const payers = expense?.payers.filter((payer) => payer.paidAmount > 0) ?? [];
    const [onlyPayer] = payers;
    if (payers.length === 1 && onlyPayer) {
      detail = selfIds.has(onlyPayer.personId)
        ? t('youPaid', { amount: money(onlyPayer.paidAmount) })
        : t('expensePaidBy', {
            name: labels.person(onlyPayer.personId),
            amount: money(onlyPayer.paidAmount),
          });
    } else {
      detail = t('severalPaid', { amount: money(expense?.totalAmount ?? 0) });
    }
    icon = (
      <IconTile
        icon={labels.categoryIcon(expense?.categoryId)}
        color={labels.categoryColor(expense?.categoryId)}
        size="sm"
      />
    );
  }

  const effectLabel =
    entry.effect > 0
      ? t('youLent', { amount: money(entry.effect) })
      : entry.effect < 0
        ? t('youBorrowed', { amount: money(-entry.effect) })
        : t('noBalanceChange');

  return (
    <li className="flex items-center gap-3 rounded-2xl border border-border/60 bg-surface/50 p-3">
      <button
        type="button"
        disabled={!expense && !settlement}
        onClick={() => {
          if (expense) openSharedRecord({ kind: 'expense', id: expense.id });
          else if (settlement) openSharedRecord({ kind: 'settlement', id: settlement.id });
        }}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl text-start focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
      >
        {icon}
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <p
              className="min-w-0 text-sm font-semibold [overflow-wrap:anywhere] whitespace-pre-wrap"
              dir="auto"
            >
              {title}
            </p>
            {group && entry.kind !== 'groupAdjustment' ? (
              <Badge variant="outline" className="h-5 max-w-32 shrink-0 truncate px-2 text-[10px]">
                {group.name}
              </Badge>
            ) : null}
          </div>
          <p className="mt-0.5 truncate text-xs text-muted-foreground" dir="auto">
            {detail && !expense ? `${day} · ${detail}` : day}
          </p>
          {expense ? <ExpensePaidSummary expense={expense} /> : null}
        </div>
        <div className="shrink-0 text-end">
          <p
            dir="auto"
            className={cn(
              'tabular text-sm font-semibold',
              entry.effect > 0
                ? 'text-positive'
                : entry.effect < 0
                  ? 'text-negative'
                  : 'text-muted-foreground',
            )}
          >
            <span className="sr-only">{effectLabel}</span>
            <span aria-hidden="true">
              {entry.effect === 0
                ? '—'
                : format.money(entry.effect, entry.currency, {
                    trimZeroFraction: true,
                    signDisplay: 'exceptZero',
                  })}
            </span>
          </p>
          <p className="mt-0.5 tabular text-[11px] text-muted-foreground" dir="auto">
            {t('runningBalance', {
              amount: format.money(entry.balance, entry.currency, {
                trimZeroFraction: true,
                signDisplay: 'exceptZero',
              }),
            })}
          </p>
        </div>
      </button>
      {entry.kind === 'groupAdjustment' && group ? (
        <Button variant="ghost" size="icon-sm" asChild className="text-muted-foreground">
          <Link href={`/app/people?group=${group.id}`} aria-label={t('openGroup')}>
            <ChevronRight className="rtl:rotate-180" />
          </Link>
        </Button>
      ) : expense || settlement ? (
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
            {expense ? (
              <>
                <MenuItem onSelect={() => onEdit(expense)}>
                  <Pencil />
                  {tCommon('edit')}
                </MenuItem>
                <MenuSeparator />
              </>
            ) : null}
            <MenuItem
              destructive
              onSelect={() => {
                if (expense) onDelete({ kind: 'expense', expense });
                else if (settlement) onDelete({ kind: 'settlement', settlement });
              }}
            >
              <Trash2 />
              {tCommon('delete')}
            </MenuItem>
          </MenuContent>
        </Menu>
      ) : null}
    </li>
  );
}
