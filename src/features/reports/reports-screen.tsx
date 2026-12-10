'use client';

import { ChartPie, Download, FileText } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  currencyExponent,
  currencyName,
  minorToDecimalString,
  monthKey,
  todayIsoDate,
  type CurrencyCode,
} from '@/core/domain';
import {
  buildSpendingItems,
  categoryBreakdown,
  currenciesUsed,
  reportRange,
  reportDayCount,
  reportTrend,
  summarize,
  toCsv,
  type ReportsMode,
  type ReportSelection,
} from '@/core/services';
import { PageHeader } from '@/components/layout/page-header';
import { useAppData } from '@/components/providers/app-data';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, IconTile, Skeleton } from '@/components/ui/display';
import { NativeSelect } from '@/components/ui/form';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useFormat } from '@/hooks/use-format';
import { useLabels } from '@/hooks/use-labels';
import { useLiveQuery, useServices } from '@/hooks/use-live-query';
import { useRouter } from '@/i18n/navigation';
import { toneColor } from '@/lib/colors';
import { downloadCsv } from '@/lib/download';
import { cn } from '@/lib/utils';
import { ReportPeriodPicker } from './report-period-picker';

const TrendChart = dynamic(() => import('./reports-charts').then((module) => module.TrendChart), {
  ssr: false,
  loading: () => <Skeleton className="h-60 w-full" />,
});

const CategoryDonut = dynamic(
  () => import('./reports-charts').then((module) => module.CategoryDonut),
  { ssr: false, loading: () => <Skeleton className="h-60 w-full" /> },
);

export function ReportsScreen() {
  const t = useTranslations('reports');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const services = useServices();
  const format = useFormat();
  const labels = useLabels();
  const showError = useErrorToast();
  const router = useRouter();
  const { settings, categories, categoriesById, selfIds } = useAppData();
  const data = useLiveQuery(async (svc) => {
    const [transactions, sharedExpenses] = await Promise.all([
      svc.repos.transactions.list(),
      svc.repos.sharedExpenses.list(),
    ]);
    return { transactions, sharedExpenses };
  }, []);
  const today = todayIsoDate();
  const [selection, setSelection] = useState<ReportSelection>({
    period: 'monthly',
    month: monthKey(today),
  });
  const range = useMemo(() => reportRange(selection), [selection]);
  const [currency, setCurrency] = useState<CurrencyCode>(settings.primaryCurrency);
  const [savingStatement, setSavingStatement] = useState(false);

  const items = useMemo(
    () =>
      data
        ? buildSpendingItems(data.transactions, data.sharedExpenses, selfIds, settings.reportsMode)
        : [],
    [data, selfIds, settings.reportsMode],
  );

  const currencyOptions = useMemo(() => {
    const used = currenciesUsed(items);
    return [...new Set<CurrencyCode>([settings.primaryCurrency, ...used, currency])];
  }, [items, settings.primaryCurrency, currency]);

  const summary = useMemo(
    () =>
      range
        ? summarize(items, currency, range.from, range.to)
        : { income: 0, expense: 0, net: 0, count: 0 },
    [items, currency, range],
  );

  const breakdown = useMemo(
    () =>
      range
        ? categoryBreakdown(items, {
            currency,
            ...range,
            categories,
            rollup: true,
            knownCategoryIds: categoriesById,
          })
        : [],
    [items, currency, range, categories, categoriesById],
  );

  const trend = useMemo(() => {
    if (!range) return [];
    return reportTrend(items, currency, range).map((point) => {
      const label =
        point.unit === 'day'
          ? format.date(point.from, { day: 'numeric', month: 'short' })
          : format.month(monthKey(point.from), { month: 'short', year: 'numeric' });
      return {
        label:
          point.unit === 'month' && monthKey(point.from) !== monthKey(point.to)
            ? `${label} – ${format.month(monthKey(point.to), { month: 'short', year: 'numeric' })}`
            : label,
        income: point.income,
        expense: point.expense,
      };
    });
  }, [items, currency, range, format]);

  const dayCount = range ? reportDayCount(range, today) : 0;
  const dailyAverage = dayCount > 0 ? Math.round(summary.expense / dayCount) : 0;
  const savingsRate =
    summary.income > 0 ? Math.round((summary.net * 10_000) / summary.income) : null;
  const biggest = breakdown[0];
  const hasPeriodData = summary.count > 0;
  const hasTrend = trend.some((point) => point.income > 0 || point.expense > 0);

  const donutData = breakdown.map((row) => ({
    name: labels.category(row.categoryId),
    value: row.amount,
    color: toneColor(row.categoryId ? labels.categoryColor(row.categoryId) : 'slate'),
  }));

  async function changeMode(mode: ReportsMode) {
    try {
      await services.settings.update({ reportsMode: mode });
    } catch (error) {
      showError(error);
    }
  }

  async function saveStatement() {
    if (!range || !hasPeriodData || savingStatement) return;
    setSavingStatement(true);
    try {
      const title =
        selection.period === 'monthly'
          ? format.month(selection.month)
          : selection.period === 'yearly'
            ? selection.year
            : `${format.date(range.from)} – ${format.date(range.to)}`;
      const statement = await services.statements.create({
        title,
        from: range.from,
        to: range.to,
        currency,
        mode: settings.reportsMode,
      });
      toast.success(t('statementSaved'), {
        action: {
          label: t('viewStatement'),
          onClick: () => router.push(`/app/statements?statement=${statement.id}`),
        },
      });
    } catch (error) {
      showError(error);
    } finally {
      setSavingStatement(false);
    }
  }

  function exportCsv() {
    if (!range || breakdown.length === 0) return;
    const exponent = currencyExponent(currency);
    const rows: (string | number)[][] = [
      [t('byCategory'), t('expenses'), t('currency')],
      ...breakdown.map((row) => [
        labels.category(row.categoryId),
        minorToDecimalString(row.amount, exponent),
        currency,
      ]),
    ];
    downloadCsv(`dhannest-report-${range.from}_${range.to}-${currency}.csv`, toCsv(rows));
    toast.success(t('exported'));
  }

  return (
    <>
      <PageHeader
        title={t('title')}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              disabled={!hasPeriodData || savingStatement}
              onClick={() => void saveStatement()}
            >
              <FileText />
              {t('saveStatement')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={breakdown.length === 0}
              onClick={exportCsv}
            >
              <Download />
              {t('exportCsv')}
            </Button>
          </>
        }
      />

      <ReportPeriodPicker
        value={selection}
        onChange={setSelection}
        today={today}
        valid={range !== null}
      />
      {range ? (
        <p className="mb-3 text-sm font-medium" aria-live="polite">
          {format.date(range.from)} – {format.date(range.to)}
        </p>
      ) : null}
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <NativeSelect
          aria-label={t('currency')}
          value={currency}
          onChange={(event) => setCurrency(event.target.value as CurrencyCode)}
          className="w-auto min-w-28"
        >
          {currencyOptions.map((code) => (
            <option key={code} value={code}>
              {code} — {currencyName(code, locale)}
            </option>
          ))}
        </NativeSelect>
        <SegmentedControl
          value={settings.reportsMode}
          onChange={(mode) => void changeMode(mode)}
          label={t('mode')}
          className="w-full sm:w-64"
          options={[
            { value: 'share', label: t('modeShare') },
            { value: 'cash', label: t('modeCash') },
          ]}
        />
      </div>
      <p className="mb-4 text-xs text-muted-foreground">{t('modeHint')}</p>

      {!range ? null : !hasPeriodData ? (
        <EmptyState icon={<ChartPie />} title={t('noData')} body={t('noPeriodDataBody')} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <SummaryCard
              icon="trending-up"
              color="green"
              label={t('income')}
              value={format.money(summary.income, currency)}
            />
            <SummaryCard
              icon="shopping-basket"
              color="rose"
              label={t('expenses')}
              value={format.money(summary.expense, currency)}
            />
            <SummaryCard
              icon="wallet"
              color="indigo"
              label={t('net')}
              value={format.money(summary.net, currency, { signDisplay: 'exceptZero' })}
              tone={summary.net < 0 ? 'text-negative' : 'text-positive'}
            />
            <SummaryCard
              icon="receipt"
              color="sky"
              label={t('dailyAverage')}
              value={format.money(dailyAverage, currency)}
            />
            <SummaryCard
              icon={biggest?.categoryId ? labels.categoryIcon(biggest.categoryId) : 'tag'}
              color={biggest?.categoryId ? labels.categoryColor(biggest.categoryId) : 'slate'}
              label={t('biggestCategory')}
              value={biggest ? labels.category(biggest.categoryId) : tCommon('none')}
              hint={biggest ? format.money(biggest.amount, currency) : undefined}
            />
            <SummaryCard
              icon="piggy-bank"
              color="emerald"
              label={t('savingsRate')}
              value={savingsRate === null ? '—' : format.percent(savingsRate)}
              tone={
                savingsRate === null
                  ? undefined
                  : savingsRate < 0
                    ? 'text-negative'
                    : 'text-positive'
              }
              hint={
                savingsRate === null
                  ? undefined
                  : format.money(summary.net, currency, { signDisplay: 'exceptZero' })
              }
            />
          </div>
        </>
      )}

      {hasTrend ? (
        <Card className="mt-4">
          <CardHeader>
            <CardTitle>{t('trend')}</CardTitle>
          </CardHeader>
          <CardContent>
            <TrendChart
              data={trend}
              currency={currency}
              incomeLabel={t('income')}
              expenseLabel={t('expenses')}
              ariaLabel={t('trend')}
            />
          </CardContent>
        </Card>
      ) : null}

      {hasPeriodData ? (
        <Card className="mt-4">
          <CardHeader>
            <CardTitle>{t('byCategory')}</CardTitle>
          </CardHeader>
          <CardContent>
            <CategoryDonut
              data={donutData}
              total={summary.expense}
              currency={currency}
              centerLabel={t('expenses')}
              ariaLabel={t('byCategory')}
            />
            <ul className="mt-1 grid gap-2.5">
              {breakdown.map((row) => {
                const name = labels.category(row.categoryId);
                return (
                  <li key={row.categoryId ?? 'none'} className="flex items-center gap-2.5">
                    <IconTile
                      icon={row.categoryId ? labels.categoryIcon(row.categoryId) : 'tag'}
                      color={row.categoryId ? labels.categoryColor(row.categoryId) : 'slate'}
                      size="sm"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{name}</span>
                      <span className="block text-xs text-muted-foreground" dir="auto">
                        {t('percentOfSpending', { percent: format.percent(row.share) })}
                      </span>
                    </span>
                    <span className="shrink-0 tabular text-sm font-semibold">
                      {format.money(row.amount, currency)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}

function SummaryCard({
  icon,
  color,
  label,
  value,
  hint,
  tone,
}: {
  icon: string;
  color: string;
  label: string;
  value: string;
  hint?: string;
  tone?: string;
}) {
  return (
    <div className="rounded-2xl border border-border/60 bg-surface/50 p-3 sm:p-4">
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <IconTile icon={icon} color={color} size="sm" />
        {label}
      </div>
      <p className={cn('mt-2 truncate tabular text-lg font-bold tracking-tight sm:text-xl', tone)}>
        {value}
      </p>
      {hint ? <p className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
