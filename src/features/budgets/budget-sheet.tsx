'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import {
  monthKey,
  addDays,
  BUDGET_PERIODS,
  parseAmount,
  toInputString,
  todayIsoDate,
  type Budget,
  type BudgetPeriod,
  type CurrencyCode,
  type IsoDate,
} from '@/core/domain';
import { buildCategoryTree, type BudgetInput } from '@/core/services';
import { useAppData } from '@/components/providers/app-data';
import { Button } from '@/components/ui/button';
import { Field, Input, NativeSelect } from '@/components/ui/form';
import { CurrencySelect } from '@/components/ui/pickers';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useLabels } from '@/hooks/use-labels';
import { useServices } from '@/hooks/use-live-query';

const ALERT_PERCENTS = [50, 70, 80, 90, 100] as const;

export function BudgetSheet({
  open,
  onOpenChange,
  budget,
  date = todayIsoDate(),
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  budget?: Budget | null;
  date?: IsoDate;
  onSaved?: (budget: Budget) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {open ? (
        <BudgetForm
          key={budget?.id ?? 'new'}
          budget={budget ?? null}
          date={date}
          onSaved={onSaved}
          onClose={() => onOpenChange(false)}
        />
      ) : null}
    </Sheet>
  );
}

function BudgetForm({
  budget,
  date,
  onClose,
  onSaved,
}: {
  budget: Budget | null;
  date: IsoDate;
  onClose: () => void;
  onSaved?: (budget: Budget) => void;
}) {
  const t = useTranslations('budgets');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const locale = useLocale();
  const services = useServices();
  const labels = useLabels();
  const showError = useErrorToast();
  const { settings, categories, accounts } = useAppData();
  const [categoryId, setCategoryId] = useState(budget?.categoryId ?? '');
  const [amountText, setAmountText] = useState(() =>
    budget ? toInputString(budget.amount, budget.currency) : '',
  );
  const [currency, setCurrency] = useState<CurrencyCode>(
    budget?.currency ?? settings.primaryCurrency,
  );
  const [period, setPeriod] = useState<BudgetPeriod>(budget?.period ?? 'monthly');
  const [start, setStart] = useState(() => {
    if (!budget || budget.period === 'monthly') return budget?.startMonth ?? monthKey(date);
    return budget.period === 'yearly'
      ? (budget.startDate ?? date).slice(0, 4)
      : (budget.startDate ?? date);
  });
  const [end, setEnd] = useState(() => {
    if (!budget || budget.period === 'monthly') return budget?.endMonth ?? '';
    return budget.period === 'yearly'
      ? (budget.endDate?.slice(0, 4) ?? '')
      : (budget.endDate ?? '');
  });
  const [alertPercent, setAlertPercent] = useState(budget?.alertPercent ?? 80);
  const [busy, setBusy] = useState(false);

  const tree = buildCategoryTree(categories, 'expense');
  const currencies = [...new Set(accounts.map((account) => account.currency))];

  function changePeriod(next: BudgetPeriod) {
    setPeriod(next);
    setStart(next === 'monthly' ? monthKey(date) : next === 'yearly' ? date.slice(0, 4) : date);
    setEnd(next === 'custom' ? addDays(date, 6) : '');
  }

  async function save() {
    if (busy) return;
    const amount = amountText.trim() ? parseAmount(amountText, currency, locale) : null;
    if (amount === null || amount <= 0) {
      toast.error(tErrors('invalidAmount'));
      return;
    }
    if (
      !start ||
      (end && end < start) ||
      (period === 'custom' && !end) ||
      (period === 'yearly' && (!/^[1-9]\d{3}$/.test(start) || (end && !/^[1-9]\d{3}$/.test(end))))
    ) {
      toast.error(tErrors('invalidDate'));
      return;
    }
    setBusy(true);
    try {
      const fields = {
        categoryId: categoryId || null,
        amount,
        currency,
        alertPercent,
      };
      const input: BudgetInput =
        period === 'monthly'
          ? { ...fields, period, startMonth: start, endMonth: end || null }
          : {
              ...fields,
              period,
              startDate: period === 'yearly' ? `${start}-01-01` : start,
              endDate: end ? (period === 'yearly' ? `${end}-12-31` : end) : null,
            };
      const saved = budget
        ? await services.budgets.update(budget.id, input)
        : await services.budgets.create(input);
      toast.success(t('saved'));
      onSaved?.(saved);
      onClose();
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetContent
      title={budget ? t('edit') : t('add')}
      description={categoryId ? undefined : t('overallHint')}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            {tCommon('cancel')}
          </Button>
          <Button
            variant="gradient"
            className="flex-[1.4]"
            disabled={busy}
            onClick={() => void save()}
          >
            {busy ? tCommon('saving') : tCommon('save')}
          </Button>
        </div>
      }
    >
      <div className="grid gap-4">
        <Field label={t('period')} hint={t(`periodHints.${period}`)}>
          {(props) => (
            <NativeSelect
              {...props}
              value={period}
              onChange={(event) => changePeriod(event.target.value as BudgetPeriod)}
            >
              {BUDGET_PERIODS.map((value) => (
                <option key={value} value={value}>
                  {t(`periods.${value}`)}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label={t('fields.category')}>
          {(props) => (
            <NativeSelect
              {...props}
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              <option value="">{t('overall')}</option>
              {tree.map((node) => (
                <optgroup key={node.category.id} label={labels.categoryName(node.category)}>
                  <option value={node.category.id}>{labels.categoryName(node.category)}</option>
                  {node.children.map((child) => (
                    <option key={child.id} value={child.id}>
                      {labels.categoryName(child)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </NativeSelect>
          )}
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('fields.limit')}>
            {(props) => (
              <Input
                {...props}
                inputMode="decimal"
                value={amountText}
                onChange={(event) => setAmountText(event.target.value)}
                placeholder="0"
              />
            )}
          </Field>
          <Field label={t('fields.currency')}>
            {(props) => (
              <CurrencySelect
                {...props}
                value={currency}
                onChange={setCurrency}
                include={currencies}
              />
            )}
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label={t(
              period === 'monthly'
                ? 'fields.startMonth'
                : period === 'yearly'
                  ? 'fields.startYear'
                  : 'fields.startDate',
            )}
            className="min-w-0"
          >
            {(props) => (
              <Input
                {...props}
                className="max-w-full min-w-0"
                type={period === 'monthly' ? 'month' : period === 'yearly' ? 'number' : 'date'}
                min={period === 'monthly' ? '1000-01' : period === 'yearly' ? 1000 : '1000-01-01'}
                max={period === 'monthly' ? '9999-12' : period === 'yearly' ? 9999 : '9999-12-31'}
                value={start}
                onChange={(event) => setStart(event.target.value)}
              />
            )}
          </Field>
          <Field
            label={t(
              period === 'monthly'
                ? 'fields.endMonth'
                : period === 'yearly'
                  ? 'fields.endYear'
                  : 'fields.endDate',
            )}
          >
            {(props) => (
              <div className="grid min-w-0 gap-1.5">
                <Input
                  {...props}
                  className="max-w-full min-w-0"
                  type={period === 'monthly' ? 'month' : period === 'yearly' ? 'number' : 'date'}
                  value={end}
                  min={start}
                  max={period === 'monthly' ? '9999-12' : period === 'yearly' ? 9999 : '9999-12-31'}
                  required={period === 'custom'}
                  onChange={(event) => setEnd(event.target.value)}
                />
                {period !== 'custom' ? (
                  <label className="flex min-h-11 items-center gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      className="size-3.5 accent-primary"
                      checked={end === ''}
                      onChange={(event) => setEnd(event.target.checked ? '' : start)}
                    />
                    {t('fields.repeat')}
                  </label>
                ) : null}
              </div>
            )}
          </Field>
        </div>

        <Field label={t('fields.alertPercent')} hint={t('fields.alertPercentHint')}>
          {(props) => (
            <NativeSelect
              {...props}
              value={String(alertPercent)}
              onChange={(event) => setAlertPercent(Number(event.target.value))}
            >
              {ALERT_PERCENTS.map((percent) => (
                <option key={percent} value={percent}>
                  {percent}%
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
      </div>
    </SheetContent>
  );
}
