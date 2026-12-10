import {
  minorToDecimalString,
  currencyExponent,
  monthKey,
  type Category,
  type CurrencyCode,
  type IsoDate,
  type MonthKey,
  type SharedExpense,
  type Transaction,
} from '@/core/domain';
import { rootCategoryMap } from './categories';

export type ReportsMode = 'share' | 'cash';

/** A normalized money movement for personal reports and budgets. */
export interface SpendingItem {
  id: string;
  kind: 'expense' | 'income';
  source: 'transaction' | 'share' | 'settlement';
  date: IsoDate;
  amount: number;
  currency: CurrencyCode;
  categoryId: string | null;
  /** Note or shared-expense description; statements keep it as the line description. */
  title?: string;
}

/**
 * Builds the personal money movements that reports and budgets count.
 *
 * - `share` (default): plain income/expense transactions + MY share of each shared expense.
 *   Cash I fronted for others and settle-up payments are excluded (they are debts, not spending).
 * - `cash`: every income/expense transaction as it hit my accounts, including cash paid for
 *   shared expenses and settle-up payments; shared-expense shares are not added.
 * Transfers are never counted.
 */
export function buildSpendingItems(
  transactions: readonly Transaction[],
  sharedExpenses: readonly SharedExpense[],
  selfIds: ReadonlySet<string>,
  mode: ReportsMode,
): SpendingItem[] {
  const items: SpendingItem[] = [];
  for (const tx of transactions) {
    if (tx.deletedAt || tx.type === 'transfer') continue;
    const linked = tx.sharedExpenseId !== null || tx.settlementId !== null;
    if (mode === 'share' && linked) continue;
    items.push({
      id: tx.id,
      kind: tx.type,
      source: tx.settlementId ? 'settlement' : 'transaction',
      date: tx.date,
      amount: tx.amount,
      currency: tx.currency,
      categoryId: tx.categoryId,
      title: tx.note,
    });
  }
  if (mode === 'share') {
    for (const expense of sharedExpenses) {
      if (expense.deletedAt) continue;
      const myShare = expense.splits
        .filter((split) => selfIds.has(split.personId))
        .reduce((acc, split) => acc + split.owedAmount, 0);
      if (myShare <= 0) continue;
      items.push({
        id: expense.id,
        kind: 'expense',
        source: 'share',
        date: expense.date,
        amount: myShare,
        currency: expense.currency,
        categoryId: expense.categoryId,
        title: expense.description,
      });
    }
  }
  return items;
}

export interface PeriodSummary {
  income: number;
  expense: number;
  net: number;
  count: number;
}

export function summarize(
  items: readonly SpendingItem[],
  currency: CurrencyCode,
  from: IsoDate,
  to: IsoDate,
): PeriodSummary {
  let income = 0;
  let expense = 0;
  let count = 0;
  for (const item of items) {
    if (item.currency !== currency || item.date < from || item.date > to) continue;
    count++;
    if (item.kind === 'income') income += item.amount;
    else expense += item.amount;
  }
  return { income, expense, net: income - expense, count };
}

export interface CategoryTotal {
  categoryId: string | null;
  amount: number;
  /** Share of the total in basis points (0–10000). */
  share: number;
}

/** Totals per category (optionally rolled up to top-level categories), largest first. */
export function categoryBreakdown(
  items: readonly SpendingItem[],
  options: {
    currency: CurrencyCode;
    from: IsoDate;
    to: IsoDate;
    kind?: 'expense' | 'income';
    categories?: readonly Category[];
    rollup?: boolean;
    /**
     * Category ids this device knows (deleted ones included). Others, such as a category that
     * only exists on another member's device in a shared group, count as uncategorized.
     */
    knownCategoryIds?: { has(id: string): boolean };
  },
): CategoryTotal[] {
  const kind = options.kind ?? 'expense';
  const roots = options.rollup && options.categories ? rootCategoryMap(options.categories) : null;
  const known = options.knownCategoryIds;
  const totals = new Map<string | null, number>();
  let sum = 0;
  for (const item of items) {
    if (item.kind !== kind || item.currency !== options.currency) continue;
    if (item.date < options.from || item.date > options.to) continue;
    const categoryId =
      item.categoryId && known && !known.has(item.categoryId) ? null : item.categoryId;
    const key = categoryId && roots ? (roots.get(categoryId) ?? categoryId) : categoryId;
    totals.set(key, (totals.get(key) ?? 0) + item.amount);
    sum += item.amount;
  }
  return [...totals.entries()]
    .map(([categoryId, amount]) => ({
      categoryId,
      amount,
      share: sum > 0 ? Math.round((amount * 10_000) / sum) : 0,
    }))
    .sort(
      (a, b) => b.amount - a.amount || String(a.categoryId).localeCompare(String(b.categoryId)),
    );
}

export interface TrendPoint extends PeriodSummary {
  month: MonthKey;
}

/** Income/expense per month for the given (ascending) month keys. */
export function monthlyTrend(
  items: readonly SpendingItem[],
  currency: CurrencyCode,
  months: readonly MonthKey[],
): TrendPoint[] {
  const byMonth = new Map<MonthKey, TrendPoint>(
    months.map((month) => [month, { month, income: 0, expense: 0, net: 0, count: 0 }]),
  );
  for (const item of items) {
    if (item.currency !== currency) continue;
    const point = byMonth.get(monthKey(item.date));
    if (!point) continue;
    point.count++;
    if (item.kind === 'income') point.income += item.amount;
    else point.expense += item.amount;
    point.net = point.income - point.expense;
  }
  return months.map((month) => byMonth.get(month) as TrendPoint);
}

/** Per-day totals for a calendar view. */
export function dailyTotals(
  items: readonly SpendingItem[],
  currency: CurrencyCode,
  from: IsoDate,
  to: IsoDate,
): Map<IsoDate, { income: number; expense: number }> {
  const result = new Map<IsoDate, { income: number; expense: number }>();
  for (const item of items) {
    if (item.currency !== currency || item.date < from || item.date > to) continue;
    const day = result.get(item.date) ?? { income: 0, expense: 0 };
    if (item.kind === 'income') day.income += item.amount;
    else day.expense += item.amount;
    result.set(item.date, day);
  }
  return result;
}

/** Currencies present in the items, most used first. */
export function currenciesUsed(items: readonly SpendingItem[]): CurrencyCode[] {
  const counts = new Map<CurrencyCode, number>();
  for (const item of items) counts.set(item.currency, (counts.get(item.currency) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([code]) => code);
}

/* ------------------------------------------------------------------ CSV */

/** Quotes a CSV cell (RFC 4180) and neutralizes spreadsheet formula injection. */
export function csvCell(
  value: string | number | null | undefined,
  { numeric = false } = {},
): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (!numeric && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) || /^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows: readonly (readonly (string | number | null)[])[]): string {
  return rows.map((row) => row.map((cell) => csvCell(cell)).join(',')).join('\r\n');
}

export interface TransactionCsvOptions {
  headers: {
    date: string;
    type: string;
    account: string;
    toAccount: string;
    category: string;
    amount: string;
    currency: string;
    toAmount: string;
    note: string;
    tags: string;
  };
  typeLabel: (type: Transaction['type']) => string;
  accountLabel: (id: string) => string;
  categoryLabel: (id: string) => string;
}

/** CSV export of transactions (amounts as plain decimals, e.g. 1234.50). */
export function transactionsToCsv(
  transactions: readonly Transaction[],
  options: TransactionCsvOptions,
): string {
  const { headers } = options;
  const rows: (string | number | null)[][] = [
    [
      headers.date,
      headers.type,
      headers.account,
      headers.toAccount,
      headers.category,
      headers.amount,
      headers.currency,
      headers.toAmount,
      headers.note,
      headers.tags,
    ],
  ];
  for (const tx of transactions) {
    if (tx.deletedAt) continue;
    const exponent = currencyExponent(tx.currency);
    rows.push([
      tx.date,
      options.typeLabel(tx.type),
      options.accountLabel(tx.accountId),
      tx.toAccountId ? options.accountLabel(tx.toAccountId) : '',
      tx.categoryId ? options.categoryLabel(tx.categoryId) : '',
      minorToDecimalString(tx.amount, exponent),
      tx.currency,
      tx.toAmount !== null ? minorToDecimalString(tx.toAmount, exponent) : '',
      tx.note,
      tx.tags.join(' '),
    ]);
  }
  // Amount columns are numeric and must not be prefixed; re-render with numeric flags.
  return rows
    .map((row, rowIndex) =>
      row
        .map((cell, column) =>
          csvCell(cell, { numeric: rowIndex > 0 && (column === 5 || column === 7) }),
        )
        .join(','),
    )
    .join('\r\n');
}
