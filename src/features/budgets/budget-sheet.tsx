'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import {
  monthKey,
  parseAmount,
  toInputString,
  todayIsoDate,
  type Budget,
  type CurrencyCode,
  type MonthKey,
} from '@/core/domain';
import { buildCategoryTree } from '@/core/services';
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
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  budget?: Budget | null;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {open ? (
        <BudgetForm
          key={budget?.id ?? 'new'}
          budget={budget ?? null}
          onClose={() => onOpenChange(false)}
        />
      ) : null}
    </Sheet>
  );
}

function BudgetForm({ budget, onClose }: { budget: Budget | null; onClose: () => void }) {
  const t = useTranslations('budgets');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const locale = useLocale();
  const services = useServices();
  const labels = useLabels();
  const showError = useErrorToast();
  const { settings, categories, accounts } = useAppData();
  const currentMonth = monthKey(todayIsoDate());
  const [categoryId, setCategoryId] = useState(budget?.categoryId ?? '');
  const [amountText, setAmountText] = useState(() =>
    budget ? toInputString(budget.amount, budget.currency) : '',
  );
  const [currency, setCurrency] = useState<CurrencyCode>(
    budget?.currency ?? settings.primaryCurrency,
  );
  const [startMonth, setStartMonth] = useState<MonthKey>(budget?.startMonth ?? currentMonth);
  const [endMonth, setEndMonth] = useState<MonthKey | ''>(budget?.endMonth ?? '');
  const [alertPercent, setAlertPercent] = useState(budget?.alertPercent ?? 80);
  const [busy, setBusy] = useState(false);

  const tree = buildCategoryTree(categories, 'expense');
  const currencies = [...new Set(accounts.map((account) => account.currency))];

  async function save() {
    if (busy) return;
    const amount = amountText.trim() ? parseAmount(amountText, currency, locale) : null;
    if (amount === null || amount <= 0) {
      toast.error(tErrors('invalidAmount'));
      return;
    }
    if (!startMonth) {
      toast.error(tErrors('invalidDate'));
      return;
    }
    if (endMonth && endMonth < startMonth) {
      toast.error(tErrors('invalidDate'));
      return;
    }
    setBusy(true);
    try {
      const input = {
        categoryId: categoryId || null,
        amount,
        currency,
        startMonth,
        endMonth: endMonth || null,
        alertPercent,
      };
      if (budget) await services.budgets.update(budget.id, input);
      else await services.budgets.create(input);
      toast.success(t('saved'));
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
          <Field label={t('fields.amount')}>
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
          <Field label={t('fields.startMonth')}>
            {(props) => (
              <Input
                {...props}
                type="month"
                value={startMonth}
                onChange={(event) => {
                  if (event.target.value) setStartMonth(event.target.value);
                }}
              />
            )}
          </Field>
          <Field label={t('fields.endMonth')}>
            {(props) => (
              <div className="grid gap-1.5">
                <Input
                  {...props}
                  type="month"
                  value={endMonth}
                  min={startMonth}
                  onChange={(event) => setEndMonth(event.target.value)}
                />
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    className="size-3.5 accent-primary"
                    checked={endMonth === ''}
                    onChange={(event) => setEndMonth(event.target.checked ? '' : startMonth)}
                  />
                  {t('fields.noEnd')}
                </label>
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
