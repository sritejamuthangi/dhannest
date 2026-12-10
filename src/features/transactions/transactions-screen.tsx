'use client';

import {
  ArrowLeftRight,
  Download,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { todayIsoDate, type IsoDate, type Transaction, type TransactionType } from '@/core/domain';
import { filterTransactions, transactionsToCsv } from '@/core/services';
import { PageHeader } from '@/components/layout/page-header';
import { useAppData } from '@/components/providers/app-data';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState, IconTile } from '@/components/ui/display';
import { NativeSelect } from '@/components/ui/form';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/components/ui/overlays';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useFormat } from '@/hooks/use-format';
import { useLabels } from '@/hooks/use-labels';
import { useLiveQuery, useServices } from '@/hooks/use-live-query';
import { useUndoDelete } from '@/hooks/use-undo-delete';
import { downloadCsv } from '@/lib/download';
import { useUiStore } from '@/lib/stores/ui';
import { cn } from '@/lib/utils';

const PAGE_SIZE = 40;

export function TransactionsScreen() {
  const t = useTranslations('transactions');
  const tCommon = useTranslations('common');
  const services = useServices();
  const format = useFormat();
  const labels = useLabels();
  const showError = useErrorToast();
  const undoDelete = useUndoDelete();
  const { accounts, categories } = useAppData();
  const transactions = useLiveQuery((svc) => svc.repos.transactions.list(), []);
  const openEntry = useUiStore((state) => state.openEntry);
  const openSharedRecord = useUiStore((state) => state.openSharedRecord);
  const searchFocusNonce = useUiStore((state) => state.searchFocusNonce);
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [type, setType] = useState<'all' | TransactionType>('all');
  const [accountId, setAccountId] = useState('all');
  const [categoryId, setCategoryId] = useState('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);
  const today = todayIsoDate();

  useEffect(() => {
    if (searchFocusNonce > 0) searchRef.current?.focus();
  }, [searchFocusNonce]);

  function resetPaging() {
    setVisibleCount(PAGE_SIZE);
  }

  const filtered = useMemo(
    () =>
      filterTransactions(
        transactions ?? [],
        {
          query,
          types: type === 'all' ? undefined : [type],
          accountIds: accountId === 'all' ? undefined : [accountId],
          categoryIds: categoryId === 'all' ? undefined : [categoryId],
        },
        {
          accounts: new Map(accounts.map((account) => [account.id, account])),
          categories: new Map(categories.map((category) => [category.id, category])),
          categoryLabel: labels.category,
          accountLabel: labels.account,
        },
      ),
    [transactions, query, type, accountId, categoryId, accounts, categories, labels],
  );

  const visible = filtered.slice(0, visibleCount);
  const groups = useMemo(() => {
    const map = new Map<IsoDate, Transaction[]>();
    for (const tx of visible) {
      const list = map.get(tx.date);
      if (list) list.push(tx);
      else map.set(tx.date, [tx]);
    }
    return [...map.entries()];
  }, [visible]);

  const hasFilters =
    query.trim() !== '' || type !== 'all' || accountId !== 'all' || categoryId !== 'all';

  function clearFilters() {
    setQuery('');
    setType('all');
    setAccountId('all');
    setCategoryId('all');
    resetPaging();
  }

  function exportCsv() {
    if (filtered.length === 0) return;
    const csv = transactionsToCsv(filtered, {
      headers: {
        date: t('csv.date'),
        type: t('csv.type'),
        account: t('csv.account'),
        toAccount: t('csv.toAccount'),
        category: t('csv.category'),
        amount: t('csv.amount'),
        currency: t('csv.currency'),
        toAmount: t('csv.toAmount'),
        note: t('csv.note'),
        tags: t('csv.tags'),
      },
      typeLabel: (transactionType) => t(`types.${transactionType}`),
      accountLabel: labels.account,
      categoryLabel: labels.category,
    });
    downloadCsv(`dhannest-transactions-${today}.csv`, csv);
    toast.success(t('csvExported'));
  }

  async function duplicate(tx: Transaction) {
    try {
      await services.transactions.duplicate(tx.id, today);
      toast.success(t('saved'));
    } catch (error) {
      showError(error);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      const receipt = await services.transactions.remove(deleteTarget.id);
      undoDelete(t('deleted'), receipt);
      setDeleteTarget(null);
    } catch (error) {
      showError(error);
    }
  }

  function openTransaction(tx: Transaction, view: 'detail' | 'edit' | 'delete') {
    if (tx.sharedExpenseId) openSharedRecord({ kind: 'expense', id: tx.sharedExpenseId, view });
    else if (tx.settlementId)
      openSharedRecord({
        kind: 'settlement',
        id: tx.settlementId,
        view: view === 'edit' ? 'detail' : view,
      });
    else if (view === 'delete') setDeleteTarget(tx);
    else openEntry({ editTransactionId: tx.id });
  }

  return (
    <>
      <PageHeader
        title={t('title')}
        subtitle={transactions ? t('count', { count: transactions.length }) : undefined}
        actions={
          <>
            <Button
              variant="glass"
              size="sm"
              onClick={exportCsv}
              disabled={filtered.length === 0}
              className="hidden sm:inline-flex"
            >
              <Download />
              {t('exportCsv')}
            </Button>
            <Button variant="gradient" size="sm" onClick={() => openEntry({})}>
              <Plus />
              {t('add')}
            </Button>
          </>
        }
      />

      <div className="mb-4 grid gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              resetPaging();
            }}
            placeholder={t('searchPlaceholder')}
            aria-label={tCommon('search')}
            className="h-11 w-full rounded-xl border border-input bg-surface/70 ps-10 pe-10 text-base text-foreground shadow-press outline-none placeholder:text-muted-foreground/80 focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-ring md:text-[15px]"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                resetPaging();
              }}
              aria-label={t('clearSearch')}
              className="absolute end-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          ) : null}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <NativeSelect
            aria-label={t('filterType')}
            value={type}
            onChange={(event) => {
              setType(event.target.value as 'all' | TransactionType);
              resetPaging();
            }}
            className="h-10 text-sm"
          >
            <option value="all">
              {t('filterType')}: {tCommon('all')}
            </option>
            <option value="expense">{t('types.expense')}</option>
            <option value="income">{t('types.income')}</option>
            <option value="transfer">{t('types.transfer')}</option>
          </NativeSelect>
          <NativeSelect
            aria-label={t('filterAccount')}
            value={accountId}
            onChange={(event) => {
              setAccountId(event.target.value);
              resetPaging();
            }}
            className="h-10 text-sm"
          >
            <option value="all">
              {t('filterAccount')}: {tCommon('all')}
            </option>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {labels.accountName(account)}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label={t('filterCategory')}
            value={categoryId}
            onChange={(event) => {
              setCategoryId(event.target.value);
              resetPaging();
            }}
            className="col-span-2 h-10 text-sm sm:col-span-1"
          >
            <option value="all">
              {t('filterCategory')}: {tCommon('all')}
            </option>
            {(['expense', 'income'] as const).map((categoryKind) => {
              const options = categories.filter(
                (category) => !category.archived && category.kind === categoryKind,
              );
              return options.length ? (
                <optgroup key={categoryKind} label={t(`types.${categoryKind}`)}>
                  {options.map((category) => (
                    <option key={category.id} value={category.id}>
                      {labels.categoryName(category)}
                    </option>
                  ))}
                </optgroup>
              ) : null;
            })}
          </NativeSelect>
        </div>
        {hasFilters ? (
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              {t('count', { count: filtered.length })}
            </p>
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-full px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary-soft"
            >
              {tCommon('clearFilters')}
            </button>
          </div>
        ) : null}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<ArrowLeftRight />}
          title={transactions?.length ? t('emptyFiltered') : t('empty')}
          action={
            hasFilters ? (
              <Button variant="secondary" onClick={clearFilters}>
                {tCommon('clearFilters')}
              </Button>
            ) : (
              <Button variant="gradient" onClick={() => openEntry({})}>
                <Plus />
                {t('add')}
              </Button>
            )
          }
        />
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-4">
          {groups.map(([date, rows]) => (
            <section key={date} className="grid min-w-0 grid-cols-1 gap-1.5">
              <h2 className="px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {format.day(date, today, {
                  today: tCommon('today'),
                  yesterday: tCommon('yesterday'),
                })}
              </h2>
              <div className="overflow-hidden rounded-2xl border border-border/60 bg-surface/40">
                {rows.map((tx, index) => (
                  <TransactionRow
                    key={tx.id}
                    transaction={tx}
                    last={index === rows.length - 1}
                    onOpen={() => openTransaction(tx, 'detail')}
                    onEdit={() => openTransaction(tx, 'edit')}
                    onDuplicate={() => void duplicate(tx)}
                    onDelete={() => openTransaction(tx, 'delete')}
                  />
                ))}
              </div>
            </section>
          ))}
          {visible.length < filtered.length ? (
            <Button
              variant="secondary"
              className="justify-self-center"
              onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
            >
              {t('loadMore')}
            </Button>
          ) : null}
          <div className="flex justify-center sm:hidden">
            <Button variant="glass" size="sm" onClick={exportCsv}>
              <Download />
              {t('exportCsv')}
            </Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={t('deleteTitle')}
        description={t('deleteBody')}
        confirmLabel={tCommon('delete')}
        onConfirm={confirmDelete}
      />
    </>
  );
}

function TransactionRow({
  transaction,
  last,
  onOpen,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  transaction: Transaction;
  last: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations('transactions');
  const tCommon = useTranslations('common');
  const labels = useLabels();
  const format = useFormat();
  const categoryName = transaction.categoryId
    ? labels.category(transaction.categoryId)
    : transaction.type === 'transfer'
      ? t('types.transfer')
      : t('uncategorized');
  const icon = transaction.type === 'transfer' ? 'arrow-left-right' : undefined;
  const linkedLabel = transaction.sharedExpenseId
    ? t('sharedBadge')
    : transaction.settlementId
      ? t('settlementBadge')
      : null;
  const amount =
    transaction.type === 'expense'
      ? format.money(-transaction.amount, transaction.currency)
      : format.money(transaction.amount, transaction.currency);
  return (
    <div
      className={cn(
        'flex items-center gap-2 px-2.5 py-2 transition-colors hover:bg-accent/40',
        !last && 'border-b border-border/50',
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-start focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none disabled:cursor-default"
      >
        <IconTile
          icon={icon ?? labels.categoryIcon(transaction.categoryId)}
          color={icon ? 'slate' : labels.categoryColor(transaction.categoryId)}
          size="sm"
        />
        <span className="min-w-0 flex-1">
          <span
            className="block text-sm font-semibold [overflow-wrap:anywhere] whitespace-pre-wrap"
            dir="auto"
          >
            {transaction.note || categoryName}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {transaction.type === 'transfer' && transaction.toAccountId
              ? t('transferTo', {
                  from: labels.account(transaction.accountId),
                  to: labels.account(transaction.toAccountId),
                })
              : `${categoryName} · ${labels.account(transaction.accountId)}`}
            {linkedLabel ? ` · ${linkedLabel}` : ''}
          </span>
        </span>
        <span
          className={cn(
            'shrink-0 text-end tabular text-sm font-semibold',
            transaction.type === 'expense' && 'text-negative',
            transaction.type === 'income' && 'text-positive',
          )}
        >
          {amount}
        </span>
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
            {transaction.settlementId ? t('viewDetails') : tCommon('edit')}
          </MenuItem>
          <MenuItem onSelect={onDuplicate}>
            <Plus />
            {t('duplicate')}
          </MenuItem>
          <MenuSeparator />
          <MenuItem destructive onSelect={onDelete}>
            <Trash2 />
            {tCommon('delete')}
          </MenuItem>
        </MenuContent>
      </Menu>
    </div>
  );
}
