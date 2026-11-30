import {
  budgetSchema,
  DomainError,
  isCurrencyCode,
  isMonthKey,
  monthEnd,
  monthStart,
  newBase,
  type Budget,
  type Category,
  type CurrencyCode,
  type MonthKey,
} from '@/core/domain';
import { categoryWithDescendants } from './categories';
import {
  newReceipt,
  nowIso,
  softDeleteMany,
  type DeletionReceipt,
  type ServiceContext,
} from './context';
import type { SpendingItem } from './reports';

export interface BudgetInput {
  categoryId: string | null;
  amount: number;
  currency: CurrencyCode;
  startMonth: MonthKey;
  endMonth?: MonthKey | null;
  alertPercent?: number;
}

export type BudgetStatus = 'ok' | 'warning' | 'over';

export interface BudgetProgress {
  budget: Budget;
  spent: number;
  remaining: number;
  /** Spent / budget in basis points (10000 = 100%). */
  ratio: number;
  status: BudgetStatus;
}

export function budgetActiveIn(budget: Budget, month: MonthKey): boolean {
  if (budget.deletedAt) return false;
  if (month < budget.startMonth) return false;
  return budget.endMonth === null || month <= budget.endMonth;
}

/** Spending counted against a budget for a month (category incl. subcategories, same currency). */
export function budgetSpent(
  budget: Budget,
  month: MonthKey,
  items: readonly SpendingItem[],
  categories: readonly Category[],
): number {
  const from = monthStart(month);
  const to = monthEnd(month);
  const scope = budget.categoryId ? categoryWithDescendants(categories, budget.categoryId) : null;
  let spent = 0;
  for (const item of items) {
    if (item.kind !== 'expense' || item.currency !== budget.currency) continue;
    if (item.date < from || item.date > to) continue;
    if (scope && !(item.categoryId && scope.has(item.categoryId))) continue;
    spent += item.amount;
  }
  return spent;
}

export function budgetProgress(budget: Budget, spent: number): BudgetProgress {
  const ratio = budget.amount > 0 ? Math.round((spent * 10_000) / budget.amount) : 0;
  const status: BudgetStatus =
    spent > budget.amount ? 'over' : ratio >= budget.alertPercent * 100 ? 'warning' : 'ok';
  return { budget, spent, remaining: budget.amount - spent, ratio, status };
}

export function budgetsForMonth(
  budgets: readonly Budget[],
  month: MonthKey,
  items: readonly SpendingItem[],
  categories: readonly Category[],
): BudgetProgress[] {
  return budgets
    .filter((budget) => budgetActiveIn(budget, month))
    .map((budget) => budgetProgress(budget, budgetSpent(budget, month, items, categories)))
    .sort((a, b) => b.ratio - a.ratio);
}

export function createBudgetService(ctx: ServiceContext) {
  const { repos, uow, clock, ids } = ctx;

  async function validate(input: BudgetInput): Promise<void> {
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0)
      throw new DomainError('invalidAmount');
    if (!isCurrencyCode(input.currency)) throw new DomainError('invalidCurrency');
    if (!isMonthKey(input.startMonth)) throw new DomainError('invalidDate');
    if (input.endMonth && (!isMonthKey(input.endMonth) || input.endMonth < input.startMonth)) {
      throw new DomainError('invalidDate');
    }
    if (input.categoryId) {
      const category = await repos.categories.get(input.categoryId);
      if (!category || category.deletedAt) throw new DomainError('notFound');
      if (category.kind !== 'expense') throw new DomainError('categoryKindMismatch');
    }
  }

  async function create(input: BudgetInput, id: string = ids.newId()): Promise<Budget> {
    return uow.run(async () => {
      await validate(input);
      const budget = budgetSchema.parse({
        ...newBase(id, clock.now()),
        categoryId: input.categoryId,
        amount: input.amount,
        currency: input.currency,
        period: 'monthly',
        startMonth: input.startMonth,
        endMonth: input.endMonth ?? null,
        alertPercent: input.alertPercent ?? 80,
      });
      await repos.budgets.put(budget);
      return budget;
    });
  }

  async function update(id: string, input: BudgetInput): Promise<Budget> {
    return uow.run(async () => {
      const current = await repos.budgets.get(id);
      if (!current || current.deletedAt) throw new DomainError('notFound');
      await validate(input);
      const next = budgetSchema.parse({
        ...current,
        categoryId: input.categoryId,
        amount: input.amount,
        currency: input.currency,
        startMonth: input.startMonth,
        endMonth: input.endMonth ?? null,
        alertPercent: input.alertPercent ?? current.alertPercent,
        updatedAt: nowIso(ctx),
      });
      await repos.budgets.put(next);
      return next;
    });
  }

  async function remove(id: string): Promise<DeletionReceipt> {
    const receipt = newReceipt(ctx);
    await uow.run(async () => {
      await softDeleteMany(ctx, receipt, 'budgets', [id]);
    });
    if (receipt.items.length === 0) throw new DomainError('notFound');
    return receipt;
  }

  return { create, update, remove };
}

export type BudgetService = ReturnType<typeof createBudgetService>;
