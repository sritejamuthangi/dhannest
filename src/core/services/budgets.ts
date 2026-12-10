import {
  budgetSchema,
  addDays,
  diffInDays,
  DomainError,
  isCurrencyCode,
  isIsoDate,
  isMonthKey,
  monthEnd,
  monthKey,
  monthStart,
  newBase,
  type Budget,
  type BudgetPeriod,
  type Category,
  type CurrencyCode,
  type DateRange,
  type IsoDate,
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

interface BudgetFields {
  categoryId: string | null;
  amount: number;
  currency: CurrencyCode;
  alertPercent?: number;
}

export type BudgetInput = BudgetFields &
  (
    | { period?: 'monthly'; startMonth: MonthKey; endMonth?: MonthKey | null }
    | { period: Exclude<BudgetPeriod, 'monthly'>; startDate: IsoDate; endDate?: IsoDate | null }
  );

export type BudgetStatus = 'ok' | 'warning' | 'over';

export interface BudgetProgress {
  budget: Budget;
  spent: number;
  remaining: number;
  /** Spent / budget in basis points (10000 = 100%). */
  ratio: number;
  status: BudgetStatus;
  range: DateRange;
}

/** The full active cycle containing a date; never prorates a limit or mixes periods. */
export function budgetWindow(budget: Budget, date: IsoDate): DateRange | null {
  if (budget.deletedAt || !isIsoDate(date)) return null;
  if (budget.period === 'monthly') {
    const month = monthKey(date);
    if (month < budget.startMonth || (budget.endMonth !== null && month > budget.endMonth))
      return null;
    return { from: monthStart(month), to: monthEnd(month) };
  }
  const start = budget.startDate;
  const end = budget.endDate;
  if (!start || date < start || (end !== null && date > end)) return null;
  if (budget.period === 'custom') return end ? { from: start, to: end } : null;
  let from: IsoDate;
  let to: IsoDate;
  if (budget.period === 'weekly') {
    from = addDays(start, Math.floor(diffInDays(start, date) / 7) * 7);
    to = addDays(from, 6);
  } else {
    from = `${date.slice(0, 4)}-01-01`;
    to = `${date.slice(0, 4)}-12-31`;
  }
  return { from: from < start ? start : from, to: end !== null && end < to ? end : to };
}

/** Spending inside one active cycle (category incl. subcategories, same currency). */
export function budgetSpent(
  budget: Budget,
  range: DateRange,
  items: readonly SpendingItem[],
  categories: readonly Category[],
): number {
  const { from, to } = range;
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

export function budgetProgress(budget: Budget, spent: number, range: DateRange): BudgetProgress {
  const ratio = budget.amount > 0 ? Math.round((spent * 10_000) / budget.amount) : 0;
  const status: BudgetStatus =
    spent > budget.amount ? 'over' : ratio >= budget.alertPercent * 100 ? 'warning' : 'ok';
  return { budget, spent, remaining: budget.amount - spent, ratio, status, range };
}

export function budgetsForDate(
  budgets: readonly Budget[],
  date: IsoDate,
  items: readonly SpendingItem[],
  categories: readonly Category[],
): BudgetProgress[] {
  return budgets
    .flatMap((budget) => {
      const range = budgetWindow(budget, date);
      return range
        ? [budgetProgress(budget, budgetSpent(budget, range, items, categories), range)]
        : [];
    })
    .sort((a, b) => b.ratio - a.ratio);
}

export function createBudgetService(ctx: ServiceContext) {
  const { repos, uow, clock, ids } = ctx;

  async function validate(input: BudgetInput): Promise<void> {
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0)
      throw new DomainError('invalidAmount');
    if (!isCurrencyCode(input.currency)) throw new DomainError('invalidCurrency');
    if ('startMonth' in input) {
      if (!isMonthKey(input.startMonth)) throw new DomainError('invalidDate');
      if (input.endMonth && (!isMonthKey(input.endMonth) || input.endMonth < input.startMonth)) {
        throw new DomainError('invalidDate');
      }
    } else {
      if (!isIsoDate(input.startDate)) throw new DomainError('invalidDate');
      if (input.period === 'custom' && !input.endDate) throw new DomainError('invalidDate');
      if (input.endDate && (!isIsoDate(input.endDate) || input.endDate < input.startDate)) {
        throw new DomainError('invalidDate');
      }
    }
    if (input.categoryId) {
      const category = await repos.categories.get(input.categoryId);
      if (!category || category.deletedAt) throw new DomainError('notFound');
      if (category.kind !== 'expense') throw new DomainError('categoryKindMismatch');
    }
  }

  function periodFields(input: BudgetInput) {
    if ('startMonth' in input) {
      return {
        period: 'monthly',
        startMonth: input.startMonth,
        endMonth: input.endMonth ?? null,
        startDate: null,
        endDate: null,
      };
    }
    return {
      period: input.period,
      startMonth: monthKey(input.startDate),
      endMonth: input.endDate ? monthKey(input.endDate) : null,
      startDate: input.startDate,
      endDate: input.endDate ?? null,
    };
  }

  async function create(input: BudgetInput, id: string = ids.newId()): Promise<Budget> {
    return uow.run(async () => {
      await validate(input);
      const budget = budgetSchema.parse({
        ...newBase(id, clock.now()),
        categoryId: input.categoryId,
        amount: input.amount,
        currency: input.currency,
        ...periodFields(input),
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
        ...periodFields(input),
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
