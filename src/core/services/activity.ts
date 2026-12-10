import {
  activityEntrySchema,
  newBase,
  type ActivityAction,
  type ActivityEntity,
  type CurrencyCode,
  type IsoDate,
  type Settlement,
  type SharedExpense,
  type Transaction,
  type TransactionType,
} from '@/core/domain';
import type { ActivityListOptions } from '@/core/repositories';
import type { ServiceContext } from './context';

export interface ActivityInput {
  action: ActivityAction;
  entity: ActivityEntity;
  entityId: string;
  title: string;
  amount?: number | null;
  currency?: CurrencyCode | null;
  date?: IsoDate | null;
  categoryId?: string | null;
  transactionType?: TransactionType | null;
  groupId?: string | null;
  personIds?: readonly string[];
}

/** Snapshots a transaction at the time of the action. */
export function transactionActivity(
  transaction: Transaction,
  action: ActivityAction,
): ActivityInput {
  return {
    action,
    entity: 'transactions',
    entityId: transaction.id,
    title: transaction.note,
    amount: transaction.amount,
    currency: transaction.currency,
    date: transaction.date,
    categoryId: transaction.categoryId,
    transactionType: transaction.type,
  };
}

/** Snapshots a shared expense (description, total, participants and group). */
export function sharedExpenseActivity(
  expense: SharedExpense,
  action: ActivityAction,
): ActivityInput {
  return {
    action,
    entity: 'sharedExpenses',
    entityId: expense.id,
    title: expense.description,
    amount: expense.totalAmount,
    currency: expense.currency,
    date: expense.date,
    categoryId: expense.categoryId,
    groupId: expense.groupId,
    personIds: [
      ...new Set([
        ...expense.payers.map((payer) => payer.personId),
        ...expense.splits.map((split) => split.personId),
        ...expense.splitInputs.map((input) => input.personId),
      ]),
    ],
  };
}

/** Snapshots a settlement (both people and the optional group). */
export function settlementActivity(settlement: Settlement, action: ActivityAction): ActivityInput {
  return {
    action,
    entity: 'settlements',
    entityId: settlement.id,
    title: settlement.note,
    amount: settlement.amount,
    currency: settlement.currency,
    date: settlement.date,
    groupId: settlement.groupId,
    personIds: [settlement.fromPersonId, settlement.toPersonId],
  };
}

/**
 * Appends one history entry. Call it inside the unit of work that performs the change, so the
 * entry disappears with a rollback and appears exactly once when the change commits.
 */
export async function recordActivity(ctx: ServiceContext, input: ActivityInput): Promise<void> {
  const entry = activityEntrySchema.parse({
    ...newBase(ctx.ids.newId(), ctx.clock.now()),
    seq: 0,
    action: input.action,
    entity: input.entity,
    entityId: input.entityId,
    title: input.title.trim(),
    amount: input.amount ?? null,
    currency: input.currency ?? null,
    date: input.date ?? null,
    categoryId: input.categoryId ?? null,
    transactionType: input.transactionType ?? null,
    groupId: input.groupId ?? null,
    personIds: [...new Set(input.personIds ?? [])],
  });
  await ctx.activity.append(entry);
}

export function createActivityService(ctx: ServiceContext) {
  return {
    list: (options?: ActivityListOptions) => ctx.activity.list(options),
    /** Removes one entry from this device's history. Financial records are never touched. */
    remove: (id: string) => ctx.activity.remove(id),
    clear: () => ctx.activity.clear(),
  };
}
