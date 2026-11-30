import {
  accountSchema,
  DomainError,
  isCurrencyCode,
  newBase,
  type Account,
  type AccountType,
  type CurrencyCode,
  type Transaction,
} from '@/core/domain';
import { ACCOUNT_TYPE_ICONS } from './defaults';
import {
  newReceipt,
  nowIso,
  softDeleteMany,
  type DeletionReceipt,
  type ServiceContext,
} from './context';

export interface AccountInput {
  name: string;
  type: AccountType;
  currency: CurrencyCode;
  openingBalance?: number;
  color?: string;
  icon?: string;
  note?: string;
  nameKey?: string | null;
}

/** Current balance per account: opening + income − expense − transfers out + transfers in. */
export function computeAccountBalances(
  accounts: readonly Pick<Account, 'id' | 'openingBalance'>[],
  transactions: readonly Transaction[],
): Map<string, number> {
  const balances = new Map<string, number>();
  for (const account of accounts) balances.set(account.id, account.openingBalance);
  const add = (id: string | null, delta: number) => {
    if (id === null || !balances.has(id)) return;
    balances.set(id, (balances.get(id) ?? 0) + delta);
  };
  for (const tx of transactions) {
    if (tx.deletedAt) continue;
    if (tx.type === 'income') add(tx.accountId, tx.amount);
    else if (tx.type === 'expense') add(tx.accountId, -tx.amount);
    else {
      add(tx.accountId, -tx.amount);
      add(tx.toAccountId, tx.toAmount ?? tx.amount);
    }
  }
  return balances;
}

/** Sums balances per currency (never mixes currencies). */
export function totalsByCurrency(
  accounts: readonly Pick<Account, 'id' | 'currency' | 'archived' | 'deletedAt'>[],
  balances: ReadonlyMap<string, number>,
): Map<CurrencyCode, number> {
  const totals = new Map<CurrencyCode, number>();
  for (const account of accounts) {
    if (account.deletedAt || account.archived) continue;
    totals.set(
      account.currency,
      (totals.get(account.currency) ?? 0) + (balances.get(account.id) ?? 0),
    );
  }
  return totals;
}

export function createAccountService(ctx: ServiceContext) {
  const { repos, uow, clock, ids } = ctx;

  function validate(input: AccountInput): void {
    if (!input.name.trim() && !input.nameKey) throw new DomainError('nameRequired');
    if (!isCurrencyCode(input.currency)) throw new DomainError('invalidCurrency');
    if (input.openingBalance !== undefined && !Number.isSafeInteger(input.openingBalance)) {
      throw new DomainError('invalidAmount');
    }
  }

  async function nextSortOrder(): Promise<number> {
    const all = await repos.accounts.list({ includeDeleted: true });
    return all.reduce((max, account) => Math.max(max, account.sortOrder), -1) + 1;
  }

  async function create(input: AccountInput, id?: string): Promise<Account> {
    validate(input);
    return uow.run(async () => {
      const account: Account = accountSchema.parse({
        ...newBase(id ?? ids.newId(), clock.now()),
        name: input.name.trim(),
        nameKey: input.nameKey ?? null,
        type: input.type,
        currency: input.currency,
        openingBalance: input.openingBalance ?? 0,
        color: input.color ?? 'emerald',
        icon: input.icon ?? ACCOUNT_TYPE_ICONS[input.type] ?? 'wallet',
        archived: false,
        sortOrder: await nextSortOrder(),
        note: input.note?.trim() ?? '',
      });
      await repos.accounts.put(account);
      return account;
    });
  }

  async function update(
    id: string,
    patch: Partial<AccountInput> & { archived?: boolean; sortOrder?: number },
  ): Promise<Account> {
    return uow.run(async () => {
      const current = await repos.accounts.get(id);
      if (!current || current.deletedAt) throw new DomainError('notFound');
      const merged = {
        name: patch.name ?? current.name,
        type: patch.type ?? current.type,
        currency: patch.currency ?? current.currency,
        openingBalance: patch.openingBalance ?? current.openingBalance,
        nameKey: patch.name !== undefined && patch.name.trim() !== '' ? null : current.nameKey,
      };
      validate(merged);
      if (merged.currency !== current.currency) {
        const used = await repos.transactions.listByAccount(id);
        if (used.length > 0) throw new DomainError('currencyLocked');
      }
      const next: Account = accountSchema.parse({
        ...current,
        ...merged,
        name: merged.name.trim(),
        color: patch.color ?? current.color,
        icon: patch.icon ?? current.icon,
        note: patch.note?.trim() ?? current.note,
        archived: patch.archived ?? current.archived,
        sortOrder: patch.sortOrder ?? current.sortOrder,
        updatedAt: nowIso(ctx),
      });
      await repos.accounts.put(next);
      return next;
    });
  }

  /** Soft-deletes the account, its transactions and recurring rules (undoable). */
  async function remove(id: string): Promise<DeletionReceipt> {
    const receipt = newReceipt(ctx);
    await uow.run(async () => {
      const account = await repos.accounts.get(id);
      if (!account || account.deletedAt) throw new DomainError('notFound');
      const transactions = await repos.transactions.listByAccount(id);
      const rules = (await repos.recurringRules.list()).filter(
        (rule) => rule.accountId === id || rule.toAccountId === id,
      );
      await softDeleteMany(ctx, receipt, 'accounts', [id]);
      await softDeleteMany(
        ctx,
        receipt,
        'transactions',
        transactions.map((tx) => tx.id),
      );
      await softDeleteMany(
        ctx,
        receipt,
        'recurringRules',
        rules.map((rule) => rule.id),
      );
    });
    return receipt;
  }

  async function reorder(orderedIds: readonly string[]): Promise<void> {
    await uow.run(async () => {
      const at = nowIso(ctx);
      for (const [index, accountId] of orderedIds.entries()) {
        const account = await repos.accounts.get(accountId);
        if (account && account.sortOrder !== index) {
          await repos.accounts.put({ ...account, sortOrder: index, updatedAt: at });
        }
      }
    });
  }

  return { create, update, remove, reorder };
}

export type AccountService = ReturnType<typeof createAccountService>;
