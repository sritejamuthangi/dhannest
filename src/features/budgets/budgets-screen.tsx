'use client';

import { MoreHorizontal, Pencil, Plus, Target, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import {
  BUDGET_PERIODS,
  monthStart,
  todayIsoDate,
  type Budget,
  type BudgetPeriod,
  type IsoDate,
} from '@/core/domain';
import {
  budgetWindow,
  budgetsForDate,
  buildSpendingItems,
  type BudgetProgress,
} from '@/core/services';
import { PageHeader } from '@/components/layout/page-header';
import { useAppData } from '@/components/providers/app-data';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Badge, EmptyState, IconTile, Progress, Skeleton } from '@/components/ui/display';
import { Field, Input, NativeSelect } from '@/components/ui/form';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/components/ui/overlays';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useFormat } from '@/hooks/use-format';
import { useLabels } from '@/hooks/use-labels';
import { useLiveQuery, useServices } from '@/hooks/use-live-query';
import { useUndoDelete } from '@/hooks/use-undo-delete';
import { cn } from '@/lib/utils';
import { BudgetSheet } from './budget-sheet';

export function BudgetsScreen() {
  const t = useTranslations('budgets');
  const tCommon = useTranslations('common');
  const services = useServices();
  const labels = useLabels();
  const { settings, categories, selfIds } = useAppData();
  const showError = useErrorToast();
  const undoDelete = useUndoDelete();
  const data = useLiveQuery(async (svc) => {
    const [budgets, transactions, sharedExpenses] = await Promise.all([
      svc.repos.budgets.list(),
      svc.repos.transactions.list(),
      svc.repos.sharedExpenses.list(),
    ]);
    return { budgets, transactions, sharedExpenses };
  }, []);
  const [date, setDate] = useState<IsoDate>(todayIsoDate());
  const [period, setPeriod] = useState<'all' | BudgetPeriod>('all');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Budget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Budget | null>(null);

  const progress = useMemo(() => {
    if (!data) return undefined;
    const items = buildSpendingItems(
      data.transactions,
      data.sharedExpenses,
      selfIds,
      settings.reportsMode,
    );
    return budgetsForDate(data.budgets, date, items, categories).filter(
      (entry) => period === 'all' || entry.budget.period === period,
    );
  }, [data, selfIds, settings.reportsMode, date, period, categories]);

  function openCreate() {
    setEditing(null);
    setSheetOpen(true);
  }

  function openEdit(budget: Budget) {
    setEditing(budget);
    setSheetOpen(true);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      const receipt = await services.budgets.remove(deleteTarget.id);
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

      <div className="mb-4 grid min-w-0 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field label={t('viewDate')} className="min-w-0">
          {(props) => (
            <Input
              {...props}
              type="date"
              className="max-w-full min-w-0"
              min="1000-01-01"
              max="9999-12-31"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          )}
        </Field>
        <Field label={t('period')} className="min-w-0">
          {(props) => (
            <NativeSelect
              {...props}
              value={period}
              onChange={(event) => setPeriod(event.target.value as BudgetPeriod | 'all')}
            >
              <option value="all">{t('allPeriods')}</option>
              {BUDGET_PERIODS.map((value) => (
                <option key={value} value={value}>
                  {t(`periods.${value}`)}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Button
          variant="secondary"
          className="w-full sm:w-auto"
          onClick={() => setDate(todayIsoDate())}
        >
          {tCommon('today')}
        </Button>
      </div>

      {progress === undefined ? (
        <div className="grid gap-2">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      ) : progress.length === 0 ? (
        <EmptyState
          icon={<Target />}
          title={data?.budgets.length ? t('noActive') : t('empty')}
          body={t('emptyPeriodsBody')}
          action={
            <Button variant="gradient" onClick={openCreate}>
              <Plus />
              {t('add')}
            </Button>
          }
        />
      ) : (
        <div className="grid gap-2">
          {progress.map((entry) => (
            <BudgetCard
              key={entry.budget.id}
              entry={entry}
              onEdit={() => openEdit(entry.budget)}
              onDelete={() => setDeleteTarget(entry.budget)}
            />
          ))}
        </div>
      )}

      <BudgetSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        budget={editing}
        date={date || todayIsoDate()}
        onSaved={(budget) => {
          if (!budgetWindow(budget, date))
            setDate(budget.startDate ?? monthStart(budget.startMonth));
          setPeriod('all');
        }}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={t('deleteTitle')}
        description={
          deleteTarget
            ? deleteTarget.categoryId
              ? labels.category(deleteTarget.categoryId)
              : t('overall')
            : undefined
        }
        confirmLabel={tCommon('delete')}
        onConfirm={confirmDelete}
      />
    </>
  );
}

function BudgetCard({
  entry,
  onEdit,
  onDelete,
}: {
  entry: BudgetProgress;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations('budgets');
  const tCommon = useTranslations('common');
  const labels = useLabels();
  const format = useFormat();
  const { budget, spent, remaining, ratio, status, range } = entry;
  const name = budget.categoryId ? labels.category(budget.categoryId) : t('overall');
  const icon = budget.categoryId ? labels.categoryIcon(budget.categoryId) : 'piggy-bank';
  const color = budget.categoryId ? labels.categoryColor(budget.categoryId) : 'indigo';
  const statusLabel =
    status === 'ok' ? t('statusOk') : status === 'warning' ? t('statusWarning') : t('statusOver');

  return (
    <div
      data-testid="budget-card"
      className="min-w-0 rounded-2xl border border-border/60 bg-surface/50 p-4"
    >
      <div className="flex items-start gap-3">
        <IconTile icon={icon} color={color} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate font-semibold">{name}</h2>
            <Badge
              variant={status === 'ok' ? 'positive' : status === 'warning' ? 'warning' : 'negative'}
            >
              {statusLabel}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {t(`periods.${budget.period}`)} · {format.date(range.from)} – {format.date(range.to)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground" dir="auto">
            {t('spentOf', {
              spent: format.money(spent, budget.currency),
              limit: format.money(budget.amount, budget.currency),
            })}
          </p>
        </div>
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
      </div>
      <Progress className="mt-3" value={ratio / 10_000} status={status} label={name} />
      <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
        <span className={cn('font-semibold', status === 'over' && 'text-negative')}>
          {format.percent(ratio)}
        </span>
        <span
          dir="auto"
          className={cn('font-medium', remaining < 0 ? 'text-negative' : 'text-muted-foreground')}
        >
          {remaining < 0
            ? t('over', { amount: format.money(-remaining, budget.currency) })
            : t('left', { amount: format.money(remaining, budget.currency) })}
        </span>
      </div>
    </div>
  );
}
