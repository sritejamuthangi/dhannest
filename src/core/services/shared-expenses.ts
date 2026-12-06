import {
  CURRENT_SCHEMA_VERSION,
  DomainError,
  isCurrencyCode,
  isIsoDate,
  newBase,
  settlementSchema,
  sharedExpenseSchema,
  type CurrencyCode,
  type IsoDate,
  type Payer,
  type Settlement,
  type SharedExpense,
  type SplitInput,
  type SplitMode,
  type Transaction,
} from '@/core/domain';
import { computeSplits, normalizePayers } from './splits';
import {
  newReceipt,
  nowIso,
  softDeleteMany,
  type DeletionReceipt,
  type ServiceContext,
} from './context';
import { recordActivity, settlementActivity, sharedExpenseActivity } from './activity';
import { groupSelfId, selfIdsOf } from './people';
import type { TransactionService } from './transactions';

/**
 * Inside a group, rows for any of my self ids become one row for the group's own "me" (amounts
 * and split values add up), so other members always see me as a single person.
 */
function mergeSelfRows<T extends { personId: string }>(
  rows: readonly T[],
  selfIds: ReadonlySet<string>,
  meId: string,
  amountOf: (row: T) => number,
  withAmount: (row: T, personId: string, amount: number) => T,
): T[] {
  const out: T[] = [];
  for (const row of rows) {
    const personId = selfIds.has(row.personId) ? meId : row.personId;
    const index = out.findIndex((entry) => entry.personId === personId);
    const existing = index >= 0 ? out[index] : undefined;
    if (existing) {
      out[index] = withAmount(existing, personId, amountOf(existing) + amountOf(row));
    } else {
      out.push(withAmount(row, personId, amountOf(row)));
    }
  }
  return out;
}

export interface SharedExpenseInput {
  groupId?: string | null;
  date: IsoDate;
  description: string;
  categoryId?: string | null;
  currency: CurrencyCode;
  totalAmount: number;
  payers: Payer[];
  splitMode: SplitMode;
  splitInputs: SplitInput[];
  notes?: string;
  /** My account the money came from (only used when I am a payer). */
  accountId?: string | null;
}

export interface SettlementInput {
  fromPersonId: string;
  toPersonId: string;
  amount: number;
  currency: CurrencyCode;
  date: IsoDate;
  note?: string;
  accountId?: string | null;
  groupId?: string | null;
}

export function createSharedExpenseService(ctx: ServiceContext, transactions: TransactionService) {
  const { repos, uow, clock, ids } = ctx;

  async function currentSelfIds(): Promise<Set<string>> {
    return selfIdsOf(await repos.people.list());
  }

  async function assertPeopleExist(
    personIds: readonly string[],
    retained = new Set<string>(),
  ): Promise<void> {
    const people = await repos.people.getMany(personIds);
    if (
      people.length !== new Set(personIds).size ||
      people.some((person) => person.deletedAt && !retained.has(person.id))
    ) {
      throw new DomainError('notFound');
    }
  }

  async function build(
    input: SharedExpenseInput,
    base: Pick<SharedExpense, 'id' | 'createdAt' | 'createdBy'>,
    retained?: { people: Set<string>; categoryId: string | null },
  ): Promise<SharedExpense> {
    if (!input.description.trim()) throw new DomainError('nameRequired');
    if (!isIsoDate(input.date)) throw new DomainError('invalidDate');
    if (!isCurrencyCode(input.currency)) throw new DomainError('invalidCurrency');
    let splitInputs = input.splitInputs;
    let inputPayers = input.payers;
    if (input.groupId) {
      const group = await repos.groups.get(input.groupId);
      if (!group || group.deletedAt) throw new DomainError('notFound');
      const selfIds = await currentSelfIds();
      const meId = groupSelfId(group, selfIds);
      if (meId) {
        splitInputs = mergeSelfRows(
          splitInputs,
          selfIds,
          meId,
          (row) => row.value,
          (_, personId, value) => ({ personId, value }),
        );
        inputPayers = mergeSelfRows(
          inputPayers,
          selfIds,
          meId,
          (row) => row.paidAmount,
          (_, personId, paidAmount) => ({ personId, paidAmount }),
        );
      }
    }
    const splits = computeSplits(input.totalAmount, { mode: input.splitMode, inputs: splitInputs });
    const payers = normalizePayers(input.totalAmount, inputPayers);
    await assertPeopleExist(
      [...new Set([...payers, ...splits, ...splitInputs].map((entry) => entry.personId))],
      retained?.people,
    );
    // An expense shared with me can use a category that only exists on another member's device;
    // editing it keeps that category instead of rejecting the edit.
    if (input.categoryId && input.categoryId !== retained?.categoryId) {
      const category = await repos.categories.get(input.categoryId);
      if (!category || category.kind !== 'expense') throw new DomainError('categoryKindMismatch');
    }
    const now = nowIso(ctx);
    return sharedExpenseSchema.parse({
      id: base.id,
      createdAt: base.createdAt,
      updatedAt: now,
      deletedAt: null,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      groupId: input.groupId ?? null,
      date: input.date,
      description: input.description.trim(),
      categoryId: input.categoryId ?? null,
      currency: input.currency,
      totalAmount: input.totalAmount,
      payers,
      splits,
      splitMode: input.splitMode,
      splitInputs: splitInputs.map((entry) => ({
        personId: entry.personId,
        value: entry.value,
      })),
      notes: (input.notes ?? '').trim(),
      accountId: input.accountId ?? null,
      createdBy: base.createdBy,
    });
  }

  /** Creates/updates/removes the "cash I paid" transaction linked to an expense. */
  async function syncLinkedTransaction(expense: SharedExpense): Promise<void> {
    const selfIds = await currentSelfIds();
    const myPaid = expense.payers
      .filter((payer) => selfIds.has(payer.personId))
      .reduce((acc, payer) => acc + payer.paidAmount, 0);
    const existing = await repos.transactions.findBySharedExpense(expense.id, {
      includeDeleted: true,
    });
    const [primary, ...extra] = existing;
    if (extra.length) {
      for (const tx of extra)
        if (!tx.deletedAt) await repos.transactions.softDelete(tx.id, nowIso(ctx));
    }
    if (!expense.accountId || myPaid <= 0 || expense.deletedAt) {
      if (primary && !primary.deletedAt)
        await repos.transactions.softDelete(primary.id, nowIso(ctx));
      return;
    }
    const account = await repos.accounts.get(expense.accountId);
    if (!account || account.deletedAt) throw new DomainError('accountRequired');
    if (account.currency !== expense.currency) throw new DomainError('currencyMismatch');
    await transactions.upsertLinked(
      primary,
      {
        type: 'expense',
        accountId: expense.accountId,
        amount: myPaid,
        categoryId: await localExpenseCategory(expense.categoryId),
        date: expense.date,
        note: expense.description,
        tags: primary?.tags ?? [],
      },
      { sharedExpenseId: expense.id },
    );
  }

  /** The category if it exists here as an expense category (shared groups can carry others). */
  async function localExpenseCategory(categoryId: string | null): Promise<string | null> {
    if (!categoryId) return null;
    const category = await repos.categories.get(categoryId);
    return category && !category.deletedAt && category.kind === 'expense' ? categoryId : null;
  }

  /** My account, if it can still pay for a record in this currency; otherwise none. */
  async function usableAccount(accountId: string | null, currency: string): Promise<string | null> {
    if (!accountId) return null;
    const account = await repos.accounts.get(accountId);
    return account && !account.deletedAt && account.currency === currency ? accountId : null;
  }

  /** Creates/updates/removes the cash entry linked to a settlement in one of my accounts. */
  async function syncSettlementTransaction(settlement: Settlement): Promise<void> {
    const existing = await repos.transactions.findBySettlement(settlement.id, {
      includeDeleted: true,
    });
    const [primary, ...extra] = existing;
    for (const tx of extra) {
      if (!tx.deletedAt) await repos.transactions.softDelete(tx.id, nowIso(ctx));
    }
    const selfIds = await currentSelfIds();
    const fromMe = selfIds.has(settlement.fromPersonId);
    const toMe = selfIds.has(settlement.toPersonId);
    if (!settlement.accountId || settlement.deletedAt || fromMe === toMe) {
      if (primary && !primary.deletedAt) {
        await repos.transactions.softDelete(primary.id, nowIso(ctx));
      }
      return;
    }
    await transactions.upsertLinked(
      primary,
      {
        type: fromMe ? 'expense' : 'income',
        accountId: settlement.accountId,
        amount: settlement.amount,
        categoryId: null,
        date: settlement.date,
        note: settlement.note,
        tags: primary?.tags ?? [],
      },
      { settlementId: settlement.id },
    );
  }

  /**
   * Stores an expense that arrived from a shared group. My personal fields (the account I paid
   * from) stay as they are on this device, and the linked cash entry follows the new amounts.
   */
  async function putShared(remote: SharedExpense): Promise<SharedExpense> {
    return uow.run(async () => {
      const local = await repos.sharedExpenses.get(remote.id);
      const next = sharedExpenseSchema.parse({
        ...remote,
        accountId: await usableAccount(local?.accountId ?? null, remote.currency),
        schemaVersion: CURRENT_SCHEMA_VERSION,
      });
      await repos.sharedExpenses.put(next);
      await syncLinkedTransaction(next);
      return next;
    });
  }

  /** Stores a settlement that arrived from a shared group, keeping my account link. */
  async function putSharedSettlement(remote: Settlement): Promise<Settlement> {
    return uow.run(async () => {
      const local = await repos.settlements.get(remote.id);
      const next = settlementSchema.parse({
        ...remote,
        accountId: await usableAccount(local?.accountId ?? null, remote.currency),
        schemaVersion: CURRENT_SCHEMA_VERSION,
      });
      await repos.settlements.put(next);
      await syncSettlementTransaction(next);
      return next;
    });
  }

  async function create(
    input: SharedExpenseInput,
    id: string = ids.newId(),
    options: { activity?: boolean } = {},
  ): Promise<SharedExpense> {
    return uow.run(async () => {
      const selfIds = [...(await currentSelfIds())];
      const expense = await build(input, {
        id,
        createdAt: clock.now().toISOString(),
        createdBy: selfIds[0] ?? null,
      });
      await repos.sharedExpenses.put(expense);
      await syncLinkedTransaction(expense);
      if (options.activity !== false) {
        await recordActivity(ctx, sharedExpenseActivity(expense, 'created'));
      }
      return expense;
    });
  }

  async function update(id: string, input: SharedExpenseInput): Promise<SharedExpense> {
    return uow.run(async () => {
      const current = await repos.sharedExpenses.get(id);
      if (!current || current.deletedAt) throw new DomainError('notFound');
      // Deleting a friend keeps shared history; an edit can retain those existing participants.
      const retained = {
        people: new Set(
          [...current.payers, ...current.splits, ...current.splitInputs].map(
            (entry) => entry.personId,
          ),
        ),
        categoryId: current.categoryId,
      };
      const next = await build(input, current, retained);
      await repos.sharedExpenses.put(next);
      await syncLinkedTransaction(next);
      await recordActivity(ctx, sharedExpenseActivity(next, 'updated'));
      return next;
    });
  }

  async function remove(id: string): Promise<DeletionReceipt> {
    const receipt = newReceipt(ctx);
    await uow.run(async () => {
      const current = await repos.sharedExpenses.get(id);
      if (!current || current.deletedAt) throw new DomainError('notFound');
      const linked = await repos.transactions.findBySharedExpense(id);
      await softDeleteMany(ctx, receipt, 'sharedExpenses', [id]);
      await softDeleteMany(
        ctx,
        receipt,
        'transactions',
        linked.map((tx: Transaction) => tx.id),
      );
      await recordActivity(ctx, sharedExpenseActivity(current, 'deleted'));
    });
    return receipt;
  }

  /* -------------------------------------------------------------- settlements */

  async function createSettlement(
    input: SettlementInput,
    options: { activity?: boolean } = {},
  ): Promise<Settlement> {
    if (input.fromPersonId === input.toPersonId) throw new DomainError('settlementSamePerson');
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0)
      throw new DomainError('invalidAmount');
    if (!isIsoDate(input.date)) throw new DomainError('invalidDate');
    if (!isCurrencyCode(input.currency)) throw new DomainError('invalidCurrency');
    return uow.run(async () => {
      let { fromPersonId, toPersonId } = input;
      if (input.groupId) {
        const group = await repos.groups.get(input.groupId);
        if (!group || group.deletedAt) throw new DomainError('notFound');
        // Inside a group I am the group's own member record (see `groupSelfId`).
        const selfIds = await currentSelfIds();
        const meId = groupSelfId(group, selfIds);
        if (meId) {
          if (selfIds.has(fromPersonId)) fromPersonId = meId;
          if (selfIds.has(toPersonId)) toPersonId = meId;
        }
        if (fromPersonId === toPersonId) throw new DomainError('settlementSamePerson');
      }
      await assertPeopleExist([fromPersonId, toPersonId]);
      const settlement = settlementSchema.parse({
        ...newBase(ids.newId(), clock.now()),
        fromPersonId,
        toPersonId,
        amount: input.amount,
        currency: input.currency,
        date: input.date,
        note: (input.note ?? '').trim(),
        accountId: input.accountId ?? null,
        groupId: input.groupId ?? null,
      });
      await repos.settlements.put(settlement);

      if (settlement.accountId) {
        const selfIds = await currentSelfIds();
        const fromMe = selfIds.has(settlement.fromPersonId);
        const toMe = selfIds.has(settlement.toPersonId);
        if (fromMe !== toMe) {
          const account = await repos.accounts.get(settlement.accountId);
          if (!account || account.deletedAt) throw new DomainError('accountRequired');
          if (account.currency !== settlement.currency) throw new DomainError('currencyMismatch');
          await transactions.upsertLinked(
            undefined,
            {
              type: fromMe ? 'expense' : 'income',
              accountId: settlement.accountId,
              amount: settlement.amount,
              categoryId: null,
              date: settlement.date,
              note: settlement.note,
            },
            { settlementId: settlement.id },
          );
        }
      }
      if (options.activity !== false) {
        await recordActivity(ctx, settlementActivity(settlement, 'created'));
      }
      return settlement;
    });
  }

  async function removeSettlement(id: string): Promise<DeletionReceipt> {
    const receipt = newReceipt(ctx);
    await uow.run(async () => {
      const current = await repos.settlements.get(id);
      if (!current || current.deletedAt) throw new DomainError('notFound');
      const linked = await repos.transactions.findBySettlement(id);
      await softDeleteMany(ctx, receipt, 'settlements', [id]);
      await softDeleteMany(
        ctx,
        receipt,
        'transactions',
        linked.map((tx) => tx.id),
      );
      await recordActivity(ctx, settlementActivity(current, 'deleted'));
    });
    return receipt;
  }

  return {
    create,
    update,
    remove,
    createSettlement,
    removeSettlement,
    putShared,
    putSharedSettlement,
  };
}

export type SharedExpenseService = ReturnType<typeof createSharedExpenseService>;
