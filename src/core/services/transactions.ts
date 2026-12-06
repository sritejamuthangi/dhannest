import {
  DomainError,
  isIsoDate,
  newBase,
  transactionSchema,
  type Account,
  type Category,
  type IsoDate,
  type Transaction,
  type TransactionType,
} from '@/core/domain';
import {
  newReceipt,
  normalizeTags,
  nowIso,
  softDeleteMany,
  type DeletionReceipt,
  type ServiceContext,
} from './context';
import { recordActivity, transactionActivity } from './activity';

export interface TransactionInput {
  type: TransactionType;
  accountId: string;
  toAccountId?: string | null;
  /** Positive minor units in the source account currency. */
  amount: number;
  /** Received amount for cross-currency transfers. */
  toAmount?: number | null;
  categoryId?: string | null;
  date: IsoDate;
  note?: string;
  tags?: string[];
}

export interface TransactionLinks {
  recurringRuleId?: string | null;
  sharedExpenseId?: string | null;
  settlementId?: string | null;
}

export interface TransactionFilters {
  query?: string;
  types?: TransactionType[];
  accountIds?: string[];
  categoryIds?: string[];
  tags?: string[];
  from?: IsoDate;
  to?: IsoDate;
  minAmount?: number;
  maxAmount?: number;
}

export interface TransactionLookups {
  accounts: ReadonlyMap<string, Pick<Account, 'name'>>;
  categories: ReadonlyMap<string, Pick<Category, 'name'>>;
  /** Resolves display names (e.g. translated default category names). */
  categoryLabel?: (id: string) => string;
  accountLabel?: (id: string) => string;
}

/** Pure search/filter used by the Transactions screen. Newest first. */
export function filterTransactions(
  transactions: readonly Transaction[],
  filters: TransactionFilters,
  lookups?: TransactionLookups,
): Transaction[] {
  const query = filters.query?.trim().toLocaleLowerCase() ?? '';
  const terms = query ? query.split(/\s+/) : [];
  const result = transactions.filter((tx) => {
    if (tx.deletedAt) return false;
    if (filters.types?.length && !filters.types.includes(tx.type)) return false;
    if (
      filters.accountIds?.length &&
      !filters.accountIds.includes(tx.accountId) &&
      !(tx.toAccountId && filters.accountIds.includes(tx.toAccountId))
    ) {
      return false;
    }
    if (
      filters.categoryIds?.length &&
      !(tx.categoryId && filters.categoryIds.includes(tx.categoryId))
    ) {
      return false;
    }
    if (filters.tags?.length) {
      const lower = tx.tags.map((tag) => tag.toLocaleLowerCase());
      if (!filters.tags.every((tag) => lower.includes(tag.toLocaleLowerCase()))) return false;
    }
    if (filters.from && tx.date < filters.from) return false;
    if (filters.to && tx.date > filters.to) return false;
    if (filters.minAmount !== undefined && tx.amount < filters.minAmount) return false;
    if (filters.maxAmount !== undefined && tx.amount > filters.maxAmount) return false;
    if (terms.length) {
      const haystack = [
        tx.note,
        ...tx.tags,
        tx.categoryId
          ? (lookups?.categoryLabel?.(tx.categoryId) ??
            lookups?.categories.get(tx.categoryId)?.name ??
            '')
          : '',
        lookups?.accountLabel?.(tx.accountId) ?? lookups?.accounts.get(tx.accountId)?.name ?? '',
        tx.toAccountId
          ? (lookups?.accountLabel?.(tx.toAccountId) ??
            lookups?.accounts.get(tx.toAccountId)?.name ??
            '')
          : '',
      ]
        .join(' ')
        .toLocaleLowerCase();
      const amountText = String(tx.amount);
      if (
        !terms.every(
          (term) => haystack.includes(term) || amountText.includes(term.replace(/[.,]/g, '')),
        )
      ) {
        return false;
      }
    }
    return true;
  });
  return sortTransactions(result);
}

/** Newest date first, then most recently created. */
export function sortTransactions(transactions: readonly Transaction[]): Transaction[] {
  return [...transactions].sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      b.createdAt.localeCompare(a.createdAt) ||
      b.id.localeCompare(a.id),
  );
}

export function createTransactionService(ctx: ServiceContext) {
  const { repos, uow, clock, ids } = ctx;

  async function loadAccount(id: string): Promise<Account> {
    const account = await repos.accounts.get(id);
    if (!account || account.deletedAt) throw new DomainError('accountRequired');
    return account;
  }

  /** Validates and normalizes input against current accounts/categories. */
  async function normalize(
    input: TransactionInput,
  ): Promise<
    Omit<Transaction, keyof ReturnType<typeof newBase> | keyof Required<TransactionLinks>>
  > {
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0)
      throw new DomainError('invalidAmount');
    if (!isIsoDate(input.date)) throw new DomainError('invalidDate');
    const account = await loadAccount(input.accountId);
    let toAccountId: string | null = null;
    let toAmount: number | null = null;
    let categoryId: string | null = input.categoryId ?? null;

    if (input.type === 'transfer') {
      if (!input.toAccountId) throw new DomainError('accountRequired');
      if (input.toAccountId === input.accountId) throw new DomainError('transferSameAccount');
      const toAccount = await loadAccount(input.toAccountId);
      toAccountId = toAccount.id;
      if (toAccount.currency === account.currency) {
        toAmount = null;
      } else {
        if (!input.toAmount || !Number.isSafeInteger(input.toAmount) || input.toAmount <= 0) {
          throw new DomainError('transferAmountRequired');
        }
        toAmount = input.toAmount;
      }
      categoryId = null;
    } else if (categoryId) {
      const category = await repos.categories.get(categoryId);
      if (!category) throw new DomainError('notFound');
      if (category.kind !== input.type) throw new DomainError('categoryKindMismatch');
    }

    return {
      type: input.type,
      accountId: account.id,
      toAccountId,
      amount: input.amount,
      currency: account.currency,
      toAmount,
      categoryId,
      date: input.date,
      note: (input.note ?? '').trim().slice(0, 500),
      tags: normalizeTags(input.tags),
    };
  }

  async function rememberAccount(accountId: string): Promise<void> {
    const settings = await repos.settings.get();
    if (settings && settings.lastAccountId !== accountId) {
      await repos.settings.put({ ...settings, lastAccountId: accountId, updatedAt: nowIso(ctx) });
    }
  }

  async function create(
    input: TransactionInput,
    links: TransactionLinks = {},
    options: { id?: string; rememberAccount?: boolean; activity?: boolean } = {},
  ): Promise<Transaction> {
    return uow.run(async () => {
      const data = await normalize(input);
      const tx = transactionSchema.parse({
        ...newBase(options.id ?? ids.newId(), clock.now()),
        ...data,
        recurringRuleId: links.recurringRuleId ?? null,
        sharedExpenseId: links.sharedExpenseId ?? null,
        settlementId: links.settlementId ?? null,
      });
      await repos.transactions.put(tx);
      if (options.rememberAccount !== false) await rememberAccount(tx.accountId);
      if (options.activity !== false) {
        await recordActivity(ctx, transactionActivity(tx, 'created'));
      }
      return tx;
    });
  }

  async function getEditable(id: string): Promise<Transaction> {
    const current = await repos.transactions.get(id);
    if (!current || current.deletedAt) throw new DomainError('notFound');
    if (current.sharedExpenseId) throw new DomainError('linkedToSharedExpense');
    if (current.settlementId) throw new DomainError('linkedToSettlement');
    return current;
  }

  async function update(id: string, input: TransactionInput): Promise<Transaction> {
    return uow.run(async () => {
      const current = await getEditable(id);
      const data = await normalize(input);
      const next = transactionSchema.parse({ ...current, ...data, updatedAt: nowIso(ctx) });
      await repos.transactions.put(next);
      await recordActivity(ctx, transactionActivity(next, 'updated'));
      return next;
    });
  }

  /** Internal update used by shared-expense / settlement services for linked transactions. */
  async function upsertLinked(
    existing: Transaction | undefined,
    input: TransactionInput,
    links: TransactionLinks,
  ): Promise<Transaction> {
    const data = await normalize(input);
    const tx = transactionSchema.parse(
      existing
        ? { ...existing, ...data, ...links, deletedAt: null, updatedAt: nowIso(ctx) }
        : {
            ...newBase(ids.newId(), clock.now()),
            ...data,
            recurringRuleId: links.recurringRuleId ?? null,
            sharedExpenseId: links.sharedExpenseId ?? null,
            settlementId: links.settlementId ?? null,
          },
    );
    await repos.transactions.put(tx);
    return tx;
  }

  async function remove(id: string): Promise<DeletionReceipt> {
    const receipt = newReceipt(ctx);
    await uow.run(async () => {
      const current = await getEditable(id);
      await softDeleteMany(ctx, receipt, 'transactions', [id]);
      await recordActivity(ctx, transactionActivity(current, 'deleted'));
    });
    return receipt;
  }

  async function removeMany(idsToDelete: readonly string[]): Promise<DeletionReceipt> {
    const receipt = newReceipt(ctx);
    await uow.run(async () => {
      const currents: Transaction[] = [];
      for (const id of idsToDelete) currents.push(await getEditable(id));
      await softDeleteMany(ctx, receipt, 'transactions', idsToDelete);
      for (const current of currents) {
        await recordActivity(ctx, transactionActivity(current, 'deleted'));
      }
    });
    return receipt;
  }

  /** "Repeat last": copies a transaction to a new date (today by default). */
  async function duplicate(id: string, date: IsoDate): Promise<Transaction> {
    const source = await repos.transactions.get(id);
    if (!source || source.deletedAt) throw new DomainError('notFound');
    return create({
      type: source.type,
      accountId: source.accountId,
      toAccountId: source.toAccountId,
      amount: source.amount,
      toAmount: source.toAmount,
      categoryId: source.categoryId,
      date,
      note: source.note,
      tags: source.tags,
    });
  }

  /** Most recently created plain transaction (not generated by splits/settlements). */
  async function latest(): Promise<Transaction | undefined> {
    const all = await repos.transactions.list();
    return all
      .filter((tx) => !tx.sharedExpenseId && !tx.settlementId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  }

  return { create, update, remove, removeMany, duplicate, latest, upsertLinked, normalize };
}

export type TransactionService = ReturnType<typeof createTransactionService>;
