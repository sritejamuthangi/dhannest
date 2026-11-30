import {
  monthKey,
  type Budget,
  type Category,
  type IsoDate,
  type SharedExpense,
  type Transaction,
} from '@/core/domain';
import {
  budgetsForMonth,
  buildSpendingItems,
  categoryWithDescendants,
  type BudgetProgress,
  type ReportsMode,
} from '@/core/services';

export interface BudgetWarning {
  progress: BudgetProgress;
  /** True when the category is in the budget's scope (or it is an overall budget). */
  budget: Budget;
}

/**
 * Finds the most relevant budget that just crossed its alert threshold because of a saved
 * expense. Returns null for income/transfers, other currencies and categories outside a budget.
 */
export function findBudgetWarning(options: {
  transaction: {
    type: Transaction['type'];
    date: IsoDate;
    categoryId: string | null;
    currency: string;
  };
  budgets: readonly Budget[];
  transactions: readonly Transaction[];
  sharedExpenses: readonly SharedExpense[];
  categories: readonly Category[];
  selfIds: ReadonlySet<string>;
  mode: ReportsMode;
}): BudgetWarning | null {
  if (options.transaction.type !== 'expense') return null;
  const items = buildSpendingItems(
    options.transactions,
    options.sharedExpenses,
    options.selfIds,
    options.mode,
  );
  const month = monthKey(options.transaction.date);
  const candidates = budgetsForMonth(options.budgets, month, items, options.categories).filter(
    (progress) => progress.status !== 'ok',
  );
  for (const progress of candidates) {
    const budget = progress.budget;
    if (budget.currency !== options.transaction.currency) continue;
    if (budget.categoryId === null) return { progress, budget };
    if (!options.transaction.categoryId) continue;
    const scope = categoryWithDescendants(options.categories, budget.categoryId);
    if (scope.has(options.transaction.categoryId)) return { progress, budget };
  }
  return null;
}
