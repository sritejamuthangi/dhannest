'use client';

import { ArrowRight, Plus, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import {
  addMonthsToKey,
  monthEnd,
  monthKey,
  monthStart,
  type CurrencyCode,
  type Transaction,
} from '@/core/domain';
import {
  balancesWithSelf,
  budgetsForDate,
  buildSpendingItems,
  categoryBreakdown,
  computeAccountBalances,
  owedTotals,
  sortTransactions,
  summarize,
  totalsByCurrency,
} from '@/core/services';
import { PageHeader } from '@/components/layout/page-header';
import { useAppData } from '@/components/providers/app-data';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { AnimatedNumber } from '@/components/ui/animated-number';
import { EmptyState, IconTile, Progress } from '@/components/ui/display';
import { ActivityRow } from '@/features/activity/activity-row';
import { useFormat } from '@/hooks/use-format';
import { useLabels } from '@/hooks/use-labels';
import { useLiveQuery } from '@/hooks/use-live-query';
import { useToday } from '@/hooks/use-today';
import { Link } from '@/i18n/navigation';
import { useUiStore } from '@/lib/stores/ui';
import { cn } from '@/lib/utils';

export function DashboardScreen() {
  const t = useTranslations('dashboard');
  const tTransactions = useTranslations('transactions');
  const tBudgets = useTranslations('budgets');
  const tReports = useTranslations('reports');
  const tPeople = useTranslations('people');
  const tActivity = useTranslations('activity');
  const format = useFormat();
  const labels = useLabels();
  const { settings, accounts, categories, categoriesById, selfIds, self } = useAppData();
  const openEntry = useUiStore((state) => state.openEntry);
  const data = useLiveQuery(async (svc) => {
    const [transactions, sharedExpenses, settlements, budgets, activity] = await Promise.all([
      svc.repos.transactions.list(),
      svc.repos.sharedExpenses.list(),
      svc.repos.settlements.list(),
      svc.repos.budgets.list(),
      svc.activity.list({ limit: 6 }),
    ]);
    return { transactions, sharedExpenses, settlements, budgets, activity };
  }, []);

  const today = useToday();
  const primary = settings.primaryCurrency;

  const view = useMemo(() => {
    if (!data) return undefined;
    const thisMonth = monthKey(today);
    const lastMonth = addMonthsToKey(thisMonth, -1);
    const balances = computeAccountBalances(accounts, data.transactions);
    const totals = totalsByCurrency(accounts, balances);
    const items = buildSpendingItems(
      data.transactions,
      data.sharedExpenses,
      selfIds,
      settings.reportsMode,
    );
    const summary = summarize(items, primary, monthStart(thisMonth), today);
    const firstExpense = items
      .filter((item) => item.currency === primary && item.kind === 'expense' && item.date <= today)
      .reduce((first, item) => (item.date < first ? item.date : first), today);
    const totalSpent = summarize(items, primary, firstExpense, today).expense;
    const previous = summarize(items, primary, monthStart(lastMonth), monthEnd(lastMonth));
    const budgets = budgetsForDate(data.budgets, today, items, categories).slice(0, 3);
    const breakdown = categoryBreakdown(items, {
      currency: primary,
      from: monthStart(thisMonth),
      to: monthEnd(thisMonth),
      categories,
      rollup: true,
      knownCategoryIds: categoriesById,
    }).slice(0, 4);
    const shared = owedTotals(balancesWithSelf(selfIds, data.sharedExpenses, data.settlements));
    const recent = sortTransactions(data.transactions).slice(0, 5);
    return {
      balances,
      totals,
      summary,
      firstExpense,
      totalSpent,
      previous,
      budgets,
      breakdown,
      shared,
      recent,
      activity: data.activity,
    };
  }, [data, accounts, categories, categoriesById, selfIds, primary, settings.reportsMode, today]);

  const primaryTotal = view?.totals.get(primary) ?? 0;
  const otherTotals = view ? [...view.totals.entries()].filter(([code]) => code !== primary) : [];
  const expenseChange =
    view && view.previous.expense > 0
      ? Math.round(
          ((view.summary.expense - view.previous.expense) * 10_000) / view.previous.expense,
        )
      : null;
  const hasAny = Boolean(data && (data.transactions.length > 0 || data.sharedExpenses.length > 0));
  const hasShared = Boolean(view && (view.shared.iOwe.size > 0 || view.shared.owedToMe.size > 0));
  const greeting = self?.name ? t('greetingNamed', { name: self.name }) : t('greeting');

  return (
    <>
      <PageHeader
        title={greeting}
        subtitle={format.date(today, { weekday: 'long', day: 'numeric', month: 'long' })}
        actions={
          <Button variant="gradient" size="sm" onClick={() => openEntry({})} data-tour="add">
            <Plus />
            {tTransactions('add')}
          </Button>
        }
      />

      <section className="relative overflow-hidden rounded-3xl bg-[linear-gradient(135deg,var(--primary),var(--primary-2))] p-5 text-primary-foreground shadow-[0_24px_50px_-30px_var(--primary)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -end-12 -top-16 size-52 rounded-full bg-primary-foreground/15 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute start-1/3 -bottom-20 size-44 rounded-full bg-primary-foreground/10 blur-2xl"
        />
        <div className="relative">
          <p className="text-xs font-semibold tracking-wide uppercase opacity-80">
            {t('monthSpending')}
          </p>
          <p
            className="mt-1 tabular text-4xl font-bold tracking-tight"
            data-testid="month-spending"
          >
            <AnimatedNumber
              value={view?.summary.expense ?? 0}
              format={(value) => format.money(value, primary, { trimZeroFraction: true })}
            />
          </p>
          <p className="mt-1 text-xs opacity-80" data-testid="month-range">
            {format.date(monthStart(monthKey(today)))} – {format.date(today)} ·{' '}
            {tReports(settings.reportsMode === 'share' ? 'modeShare' : 'modeCash')}
          </p>
          <div className="mt-5 grid grid-cols-2 gap-2 border-t border-primary-foreground/20 pt-3">
            <HeroMetric
              label={t('income')}
              value={format.money(view?.summary.income ?? 0, primary, { trimZeroFraction: true })}
            />
            <HeroMetric
              label={t('monthBalance')}
              value={format.money(view?.summary.net ?? 0, primary, {
                trimZeroFraction: true,
                signDisplay: 'exceptZero',
              })}
            />
          </div>
          {expenseChange !== null && expenseChange !== 0 ? (
            <p className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-medium opacity-80">
              {expenseChange > 0 ? (
                <TrendingUp className="size-3.5" aria-hidden="true" />
              ) : (
                <TrendingDown className="size-3.5" aria-hidden="true" />
              )}
              {t('vsLastMonth', { percent: format.percent(Math.abs(expenseChange)) })}
            </p>
          ) : null}
        </div>
      </section>

      <div className="mt-4 grid min-w-0 gap-3 sm:grid-cols-2">
        <Card className="p-4" data-testid="lifetime-spending">
          <p className="text-xs font-medium text-muted-foreground">{t('totalSpending')}</p>
          <p className="mt-1 tabular text-xl font-bold">
            {format.money(view?.totalSpent ?? 0, primary)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {format.date(view?.firstExpense ?? today)} – {format.date(today)}
          </p>
          <Link
            href="/app/reports"
            className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-primary"
          >
            {t('choosePeriod')}
            <ArrowRight className="ms-1 size-4 rtl:rotate-180" />
          </Link>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-muted-foreground">{t('accountBalance')}</p>
          <p className="mt-1 tabular text-xl font-bold">{format.money(primaryTotal, primary)}</p>
          {otherTotals.map(([code, amount]) => (
            <p key={code} className="mt-1 tabular text-xs text-muted-foreground">
              {format.money(amount, code)}
            </p>
          ))}
          <Link
            href="/app/accounts"
            className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-primary"
          >
            {t('accounts')}
            <ArrowRight className="ms-1 size-4 rtl:rotate-180" />
          </Link>
        </Card>
      </div>

      {!hasAny ? (
        <EmptyState
          className="mt-6"
          icon={<Wallet />}
          title={t('noTransactions')}
          body={t('noTransactionsBody')}
          action={
            <Button variant="gradient" onClick={() => openEntry({})}>
              <Plus />
              {t('addFirst')}
            </Button>
          }
        />
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-5">
          <Card className="lg:col-span-2">
            <CardHeaderLink title={t('sharedBalances')} href="/app/people" label={t('seeAll')} />
            <CardContent>
              {hasShared && view ? (
                <div className="grid grid-cols-2 gap-2">
                  <SharedTile
                    label={t('youOwe')}
                    balances={view.shared.iOwe}
                    fallbackCurrency={primary}
                    tone="negative"
                  />
                  <SharedTile
                    label={t('owedToYou')}
                    balances={view.shared.owedToMe}
                    fallbackCurrency={primary}
                    tone="positive"
                  />
                </div>
              ) : (
                <p className="py-2 text-sm text-muted-foreground">{tPeople('settledUp')}</p>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-3">
            <CardHeaderLink title={t('budgets')} href="/app/budgets" label={t('seeAll')} />
            <CardContent>
              {view && view.budgets.length > 0 ? (
                <div className="grid gap-3.5">
                  {view.budgets.map(({ budget, spent, ratio, status, range }) => {
                    const name = budget.categoryId
                      ? labels.category(budget.categoryId)
                      : tBudgets('overall');
                    return (
                      <div key={budget.id} className="grid gap-1.5">
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <span className="truncate font-medium">{name}</span>
                          <span
                            className={cn(
                              'shrink-0 tabular text-xs font-semibold',
                              status === 'over' ? 'text-negative' : 'text-muted-foreground',
                            )}
                          >
                            {format.percent(ratio)}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          {tBudgets(`periods.${budget.period}`)} · {format.date(range.from)} –{' '}
                          {format.date(range.to)}
                        </p>
                        <Progress value={ratio / 10_000} status={status} label={name} />
                        <p className="text-[11px] text-muted-foreground" dir="auto">
                          {tBudgets('spentOf', {
                            spent: format.money(spent, budget.currency),
                            limit: format.money(budget.amount, budget.currency),
                          })}
                        </p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                  {tBudgets('empty')}
                  <Link
                    href="/app/budgets"
                    className="font-semibold text-primary underline-offset-4 hover:underline"
                  >
                    {tBudgets('setBudget')}
                  </Link>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-3">
            <CardHeaderLink title={t('recent')} href="/app/transactions" label={t('seeAll')} />
            <CardContent>
              {view && view.recent.length > 0 ? (
                <ul className="grid gap-1">
                  {view.recent.map((transaction) => (
                    <RecentRow key={transaction.id} transaction={transaction} />
                  ))}
                </ul>
              ) : (
                <p className="py-2 text-sm text-muted-foreground">{t('noTransactions')}</p>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeaderLink title={t('topCategories')} href="/app/reports" label={t('seeAll')} />
            <CardContent>
              {view && view.breakdown.length > 0 ? (
                <ul className="grid gap-3">
                  {view.breakdown.map((row) => {
                    const name = labels.category(row.categoryId);
                    return (
                      <li key={row.categoryId ?? 'none'} className="flex items-center gap-3">
                        <IconTile
                          icon={row.categoryId ? labels.categoryIcon(row.categoryId) : 'tag'}
                          color={row.categoryId ? labels.categoryColor(row.categoryId) : 'slate'}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2 text-sm">
                            <span className="truncate font-medium">{name}</span>
                            <span className="shrink-0 tabular font-semibold">
                              {format.money(row.amount, primary)}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-2">
                            <Progress value={row.share / 10_000} label={name} className="h-1.5" />
                            <span className="w-9 shrink-0 text-end text-[11px] text-muted-foreground">
                              {format.percent(row.share)}
                            </span>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="py-2 text-sm text-muted-foreground">{tReports('noData')}</p>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-5">
            <CardHeaderLink title={t('recentActivity')} href="/app/activity" label={t('seeAll')} />
            <CardContent>
              {view && view.activity.length > 0 ? (
                <ul className="grid gap-1 md:grid-cols-2 md:gap-x-6">
                  {view.activity.map((entry) => (
                    <ActivityRow key={entry.id} entry={entry} />
                  ))}
                </ul>
              ) : (
                <p className="py-2 text-sm text-muted-foreground">{tActivity('empty')}</p>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}

function CardHeaderLink({ title, href, label }: { title: string; href: string; label: string }) {
  return (
    <div className="flex items-center justify-between gap-3 px-5 pt-5">
      <CardTitle>{title}</CardTitle>
      <Link
        href={href}
        className="inline-flex items-center gap-0.5 text-xs font-semibold text-primary hover:underline"
      >
        {label}
        <ArrowRight className="size-3.5 rtl:rotate-180" aria-hidden="true" />
      </Link>
    </div>
  );
}

function HeroMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-medium opacity-75">{label}</p>
      <p className="mt-0.5 truncate tabular text-sm font-semibold">{value}</p>
    </div>
  );
}

function SharedTile({
  label,
  balances,
  fallbackCurrency,
  tone,
}: {
  label: string;
  balances: Map<CurrencyCode, number>;
  fallbackCurrency: CurrencyCode;
  tone: 'negative' | 'positive';
}) {
  const format = useFormat();
  const entries = [...balances.entries()];
  return (
    <div
      className={cn('rounded-2xl p-3', tone === 'negative' ? 'bg-negative/10' : 'bg-positive/10')}
    >
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      {entries.length > 0 ? (
        <ul className="mt-1 grid gap-0.5">
          {entries.map(([code, amount]) => (
            <li
              key={code}
              className={cn(
                'truncate tabular text-lg font-bold',
                tone === 'negative' ? 'text-negative' : 'text-positive',
              )}
            >
              {format.money(amount, code, { trimZeroFraction: true })}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 tabular text-lg font-bold text-muted-foreground">
          {format.money(0, fallbackCurrency, { trimZeroFraction: true })}
        </p>
      )}
    </div>
  );
}

function RecentRow({ transaction }: { transaction: Transaction }) {
  const t = useTranslations('transactions');
  const labels = useLabels();
  const format = useFormat();
  const categoryName = transaction.categoryId
    ? labels.category(transaction.categoryId)
    : t(`types.${transaction.type}`);
  const title = transaction.note.trim() || categoryName;
  const subtitle =
    transaction.type === 'transfer'
      ? `${labels.account(transaction.accountId)} → ${labels.account(transaction.toAccountId)}`
      : categoryName;
  const icon =
    transaction.type === 'transfer'
      ? 'arrow-left-right'
      : transaction.categoryId
        ? labels.categoryIcon(transaction.categoryId)
        : 'circle-dashed';
  const color =
    transaction.type === 'transfer'
      ? 'sky'
      : transaction.categoryId
        ? labels.categoryColor(transaction.categoryId)
        : 'slate';
  const amount =
    transaction.type === 'expense'
      ? format.money(-transaction.amount, transaction.currency)
      : format.money(transaction.amount, transaction.currency);
  return (
    <li className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-accent/40">
      <IconTile icon={icon} color={color} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium [overflow-wrap:anywhere] whitespace-pre-wrap" dir="auto">
          {title}
        </p>
        <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
      </div>
      <div className="shrink-0 text-end">
        <p
          className={cn(
            'tabular text-sm font-semibold',
            transaction.type === 'income' && 'text-positive',
            transaction.type === 'expense' && 'text-negative',
          )}
        >
          {amount}
        </p>
        <p className="text-[11px] text-muted-foreground">
          {format.date(transaction.date, { day: 'numeric', month: 'short' })}
        </p>
      </div>
    </li>
  );
}
