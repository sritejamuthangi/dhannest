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
import { selfIdsOf } from './people';
import type { TransactionService } from './transactions';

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
    retained?: Set<string>,
  ): Promise<SharedExpense> {
    if (!input.description.trim()) throw new DomainError('nameRequired');
    if (!isIsoDate(input.date)) throw new DomainError('invalidDate');
    if (!isCurrencyCode(input.currency)) throw new DomainError('invalidCurrency');
    const splits = computeSplits(input.totalAmount, {
      mode: input.splitMode,
      inputs: input.splitInputs,
    });
    const payers = normalizePayers(input.totalAmount, input.payers);
    await assertPeopleExist(
      [...new Set([...payers, ...splits, ...input.splitInputs].map((entry) => entry.personId))],
      retained,
    );
    if (input.groupId) {
      const group = await repos.groups.get(input.groupId);
      if (!group || group.deletedAt) throw new DomainError('notFound');
    }
    if (input.categoryId) {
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
      splitInputs: input.splitInputs.map((entry) => ({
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
        categoryId: expense.categoryId,
        date: expense.date,
        note: expense.description,
        tags: primary?.tags ?? [],
      },
      { sharedExpenseId: expense.id },
    );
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
      const retained = new Set(
        [...current.payers, ...current.splits, ...current.splitInputs].map(
          (entry) => entry.personId,
        ),
      );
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
      await assertPeopleExist([input.fromPersonId, input.toPersonId]);
      const settlement = settlementSchema.parse({
        ...newBase(ids.newId(), clock.now()),
        fromPersonId: input.fromPersonId,
        toPersonId: input.toPersonId,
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

  return { create, update, remove, createSettlement, removeSettlement };
}

export type SharedExpenseService = ReturnType<typeof createSharedExpenseService>;
