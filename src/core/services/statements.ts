import {
  DomainError,
  isCurrencyCode,
  isIsoDate,
  MAX_STATEMENT_LINES,
  newBase,
  statementSchema,
  type CurrencyCode,
  type IsoDate,
  type Statement,
  type StatementCategoryTotal,
  type StatementLine,
  type StatementMode,
} from '@/core/domain';
import { newReceipt, softDeleteMany, type DeletionReceipt, type ServiceContext } from './context';
import { buildSpendingItems, type SpendingItem } from './reports';

export interface StatementRange {
  from: IsoDate;
  to: IsoDate;
  currency: CurrencyCode;
}

export interface StatementSnapshot {
  income: number;
  expense: number;
  count: number;
  categories: StatementCategoryTotal[];
  lines: StatementLine[];
}

/**
 * Freezes one report range into a printable snapshot: chronological lines, totals and expense
 * totals per category (largest first). Amounts other than the chosen currency and dates outside
 * the inclusive range are excluded. The caller decides the mode before building the items.
 */
export function statementSnapshot(
  items: readonly SpendingItem[],
  range: StatementRange,
): StatementSnapshot {
  const rows = items
    .filter(
      (item) =>
        item.currency === range.currency &&
        item.date >= range.from &&
        item.date <= range.to &&
        item.amount > 0,
    )
    .map((item) => ({ id: item.id, item }))
    .sort((a, b) => a.item.date.localeCompare(b.item.date) || a.id.localeCompare(b.id));

  const lines: StatementLine[] = [];
  const totals = new Map<string | null, number>();
  let income = 0;
  let expense = 0;
  for (const { item } of rows) {
    if (item.kind === 'income') income += item.amount;
    else {
      expense += item.amount;
      totals.set(item.categoryId, (totals.get(item.categoryId) ?? 0) + item.amount);
    }
    lines.push({
      date: item.date,
      title: (item.title ?? '').slice(0, 500),
      categoryId: item.categoryId,
      kind: item.kind,
      amount: item.amount,
    });
  }

  const categories = [...totals.entries()]
    .map(([categoryId, amount]) => ({ categoryId, amount }))
    .sort(
      (a, b) => b.amount - a.amount || String(a.categoryId).localeCompare(String(b.categoryId)),
    );

  return { income, expense, count: lines.length, categories, lines };
}

export interface StatementInput {
  title: string;
  from: IsoDate;
  to: IsoDate;
  currency: CurrencyCode;
  mode: StatementMode;
}

export function createStatementService(ctx: ServiceContext) {
  const { repos, uow, clock, ids } = ctx;

  /** Reads the current records and stores an immutable snapshot in one unit of work. */
  async function create(input: StatementInput): Promise<Statement> {
    if (!isIsoDate(input.from) || !isIsoDate(input.to) || input.from > input.to) {
      throw new DomainError('invalidDate');
    }
    if (!isCurrencyCode(input.currency)) throw new DomainError('invalidCurrency');
    const title = input.title.trim();
    if (!title) throw new DomainError('nameRequired');

    return uow.run(async () => {
      const [transactions, sharedExpenses, people] = await Promise.all([
        repos.transactions.list(),
        repos.sharedExpenses.list(),
        repos.people.list(),
      ]);
      const selfIds = new Set(people.filter((person) => person.isSelf).map((person) => person.id));
      const items = buildSpendingItems(transactions, sharedExpenses, selfIds, input.mode);
      const snapshot = statementSnapshot(items, input);
      if (snapshot.lines.length > MAX_STATEMENT_LINES) throw new DomainError('tooManyLines');
      const now = clock.now();
      const statement = statementSchema.parse({
        ...newBase(ids.newId(), now),
        title,
        from: input.from,
        to: input.to,
        currency: input.currency,
        mode: input.mode,
        generatedAt: now.toISOString(),
        ...snapshot,
      });
      await repos.statements.put(statement);
      return statement;
    });
  }

  async function remove(id: string): Promise<DeletionReceipt> {
    const receipt = newReceipt(ctx);
    await uow.run(async () => {
      await softDeleteMany(ctx, receipt, 'statements', [id]);
    });
    if (receipt.items.length === 0) throw new DomainError('notFound');
    return receipt;
  }

  return { create, remove };
}

export type StatementService = ReturnType<typeof createStatementService>;
