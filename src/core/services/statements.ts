import {
  DomainError,
  isCurrencyCode,
  isIsoDate,
  isMonthKey,
  MAX_STATEMENT_LINES,
  monthEnd,
  monthStart,
  newBase,
  statementSchema,
  type CurrencyCode,
  type IsoDate,
  type MonthKey,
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

export interface MonthlyStatementInput {
  /** One entry per completed month, newest first. The localized title is stored as-is. */
  months: readonly { month: MonthKey; title: string }[];
  currency: CurrencyCode;
  mode: StatementMode;
}

function statementKey(
  from: IsoDate,
  to: IsoDate,
  currency: CurrencyCode,
  mode: StatementMode,
): string {
  return `${from}|${to}|${currency}|${mode}`;
}

export function createStatementService(ctx: ServiceContext) {
  const { repos, uow, clock, ids } = ctx;

  /** Current records normalized for one report mode; call inside a unit of work. */
  async function spendingItems(mode: StatementMode): Promise<SpendingItem[]> {
    const [transactions, sharedExpenses, people] = await Promise.all([
      repos.transactions.list(),
      repos.sharedExpenses.list(),
      repos.people.list(),
    ]);
    const selfIds = new Set(people.filter((person) => person.isSelf).map((person) => person.id));
    return buildSpendingItems(transactions, sharedExpenses, selfIds, mode);
  }

  function build(input: StatementInput, items: readonly SpendingItem[]): Statement {
    const snapshot = statementSnapshot(items, input);
    if (snapshot.lines.length > MAX_STATEMENT_LINES) throw new DomainError('tooManyLines');
    const now = clock.now();
    return statementSchema.parse({
      ...newBase(ids.newId(), now),
      title: input.title.trim(),
      from: input.from,
      to: input.to,
      currency: input.currency,
      mode: input.mode,
      generatedAt: now.toISOString(),
      ...snapshot,
    });
  }

  /** Reads the current records and stores an immutable snapshot in one unit of work. */
  async function create(input: StatementInput): Promise<Statement> {
    if (!isIsoDate(input.from) || !isIsoDate(input.to) || input.from > input.to) {
      throw new DomainError('invalidDate');
    }
    if (!isCurrencyCode(input.currency)) throw new DomainError('invalidCurrency');
    const title = input.title.trim();
    if (!title) throw new DomainError('nameRequired');

    return uow.run(async () => {
      const items = await spendingItems(input.mode);
      const statement = build({ ...input, title }, items);
      await repos.statements.put(statement);
      return statement;
    });
  }

  /**
   * Creates one snapshot per completed month that has entries and no matching statement yet.
   * Existing (including deleted) statements are never recreated, so a deleted month stays
   * deleted. Empty months are skipped. Called by the app shell after each month ends.
   */
  async function createMonthly(input: MonthlyStatementInput): Promise<Statement[]> {
    if (!isCurrencyCode(input.currency)) throw new DomainError('invalidCurrency');
    const months = input.months.filter(({ month }) => isMonthKey(month)).slice(0, 24);
    if (months.length === 0) return [];

    return uow.run(async () => {
      const existing = await repos.statements.list({ includeDeleted: true });
      const known = new Set(
        existing.map((statement) =>
          statementKey(statement.from, statement.to, statement.currency, statement.mode),
        ),
      );
      const items = await spendingItems(input.mode);
      const created: Statement[] = [];
      for (const { month, title } of months) {
        const from = monthStart(month);
        const to = monthEnd(month);
        const key = statementKey(from, to, input.currency, input.mode);
        if (known.has(key)) continue;
        const snapshot = statementSnapshot(items, { from, to, currency: input.currency });
        if (snapshot.count === 0 || snapshot.lines.length > MAX_STATEMENT_LINES) continue;
        const statement = build(
          {
            title: title.trim() || month,
            from,
            to,
            currency: input.currency,
            mode: input.mode,
          },
          items,
        );
        await repos.statements.put(statement);
        known.add(key);
        created.push(statement);
      }
      return created;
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

  return { create, createMonthly, remove };
}

export type StatementService = ReturnType<typeof createStatementService>;
