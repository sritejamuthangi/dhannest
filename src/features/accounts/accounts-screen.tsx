'use client';

import {
  Archive,
  ArchiveRestore,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { Account } from '@/core/domain';
import { computeAccountBalances, totalsByCurrency } from '@/core/services';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState, IconTile } from '@/components/ui/display';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/components/ui/overlays';
import { useAppData } from '@/components/providers/app-data';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useFormat } from '@/hooks/use-format';
import { useLabels } from '@/hooks/use-labels';
import { useLiveQuery, useServices } from '@/hooks/use-live-query';
import { useUndoDelete } from '@/hooks/use-undo-delete';
import { cn } from '@/lib/utils';
import { AccountSheet } from './account-sheet';

export function AccountsScreen() {
  const t = useTranslations('accounts');
  const tCommon = useTranslations('common');
  const services = useServices();
  const format = useFormat();
  const labels = useLabels();
  const { accounts } = useAppData();
  const transactions = useLiveQuery((svc) => svc.repos.transactions.list(), []);
  const undoDelete = useUndoDelete();
  const showError = useErrorToast();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Account | null>(null);

  const balances = useMemo(
    () => computeAccountBalances(accounts, transactions ?? []),
    [accounts, transactions],
  );
  const totals = useMemo(() => totalsByCurrency(accounts, balances), [accounts, balances]);
  const active = accounts.filter((account) => !account.archived);
  const archived = accounts.filter((account) => account.archived);
  const deleteCount = deleteTarget
    ? (transactions ?? []).filter(
        (tx) => tx.accountId === deleteTarget.id || tx.toAccountId === deleteTarget.id,
      ).length
    : 0;

  function openCreate() {
    setEditing(null);
    setSheetOpen(true);
  }

  function openEdit(account: Account) {
    setEditing(account);
    setSheetOpen(true);
  }

  async function toggleArchive(account: Account) {
    try {
      await services.accounts.update(account.id, { archived: !account.archived });
      toast.success(t('saved'));
    } catch (error) {
      showError(error);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      const receipt = await services.accounts.remove(deleteTarget.id);
      undoDelete(t('deleted'), receipt);
      setDeleteTarget(null);
    } catch (error) {
      showError(error);
    }
  }

  return (
    <>
      <PageHeader
        title={t('title')}
        actions={
          <Button variant="gradient" size="sm" onClick={openCreate}>
            <Plus />
            {t('add')}
          </Button>
        }
      />

      {accounts.length === 0 ? (
        <EmptyState
          icon={<Wallet />}
          title={t('empty')}
          action={
            <Button variant="gradient" onClick={openCreate}>
              <Plus />
              {t('add')}
            </Button>
          }
        />
      ) : (
        <div className="grid gap-6">
          <section className="grid gap-2">
            <h2 className="text-sm font-semibold text-muted-foreground">{t('byCurrency')}</h2>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {[...totals.entries()].map(([currency, amount]) => (
                <div key={currency} className="rounded-2xl glass p-4">
                  <p className="text-xs font-medium text-muted-foreground">{currency}</p>
                  <p
                    className={cn(
                      'mt-1 tabular text-2xl font-bold tracking-tight',
                      amount < 0 && 'text-negative',
                    )}
                  >
                    {format.money(amount, currency)}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="grid gap-2">
            {active.map((account) => (
              <AccountRow
                key={account.id}
                account={account}
                balance={balances.get(account.id) ?? 0}
                onEdit={() => openEdit(account)}
                onArchive={() => void toggleArchive(account)}
                onDelete={() => setDeleteTarget(account)}
              />
            ))}
          </section>

          {archived.length ? (
            <section className="grid gap-2">
              <h2 className="text-sm font-semibold text-muted-foreground">
                {t('archivedSection')}
              </h2>
              {archived.map((account) => (
                <AccountRow
                  key={account.id}
                  account={account}
                  balance={balances.get(account.id) ?? 0}
                  onEdit={() => openEdit(account)}
                  onArchive={() => void toggleArchive(account)}
                  onDelete={() => setDeleteTarget(account)}
                />
              ))}
            </section>
          ) : null}
        </div>
      )}

      <AccountSheet open={sheetOpen} onOpenChange={setSheetOpen} account={editing} />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={t('deleteTitle', { name: deleteTarget ? labels.accountName(deleteTarget) : '' })}
        description={t('deleteBody', { count: deleteCount })}
        confirmLabel={tCommon('delete')}
        onConfirm={confirmDelete}
      />
    </>
  );
}

function AccountRow({
  account,
  balance,
  onEdit,
  onArchive,
  onDelete,
}: {
  account: Account;
  balance: number;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations('accounts');
  const tCommon = useTranslations('common');
  const labels = useLabels();
  const format = useFormat();
  return (
    <div
      className={cn(
        'group flex items-center gap-3 rounded-2xl border border-border/60 bg-surface/50 p-3 transition-colors hover:bg-accent/40',
        account.archived && 'opacity-70',
      )}
    >
      <button
        type="button"
        onClick={onEdit}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-start focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
      >
        <IconTile icon={account.icon} color={account.color} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{labels.accountName(account)}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {t(`types.${account.type}`)} · {account.currency}
            {account.archived ? ` · ${tCommon('archived')}` : ''}
          </span>
        </span>
        <span
          className={cn('shrink-0 text-end tabular font-semibold', balance < 0 && 'text-negative')}
        >
          {format.money(balance, account.currency)}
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
            {tCommon('edit')}
          </MenuItem>
          <MenuItem onSelect={onArchive}>
            {account.archived ? <ArchiveRestore /> : <Archive />}
            {account.archived ? tCommon('unarchive') : tCommon('archive')}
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
