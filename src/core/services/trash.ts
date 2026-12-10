import {
  DomainError,
  type EntityMap,
  type Settlement,
  type SharedExpense,
  type Transaction,
} from '@/core/domain';
import { repositoryFor, type CollectionName, type MaintenancePort } from '@/core/repositories';
import {
  recordActivity,
  settlementActivity,
  sharedExpenseActivity,
  transactionActivity,
} from './activity';
import { nowIso, type ServiceContext } from './context';

/** Soft-deleted records are kept this long so a mistake can be undone. */
export const TRASH_RETENTION_DAYS = 30;

const TRASH_ENTITIES = [
  'accounts',
  'categories',
  'transactions',
  'budgets',
  'recurringRules',
  'templates',
  'people',
  'groups',
  'sharedExpenses',
  'settlements',
  'statements',
] as const satisfies readonly CollectionName[];

export type DeletedRecord = {
  [K in (typeof TRASH_ENTITIES)[number]]: { entity: K; record: EntityMap[K] };
}[(typeof TRASH_ENTITIES)[number]];

function byDeletedAtDesc(a: DeletedRecord, b: DeletedRecord): number {
  return (
    String(b.record.deletedAt).localeCompare(String(a.record.deletedAt)) ||
    a.record.id.localeCompare(b.record.id)
  );
}

/**
 * Device-local trash: lists tombstones that can still be restored, restores one record with its
 * linked cash entry, and purges only records older than the retention window (reference-safe).
 */
export function createTrashService(ctx: ServiceContext, maintenance: MaintenancePort) {
  async function deletedOf<K extends (typeof TRASH_ENTITIES)[number]>(
    entity: K,
  ): Promise<DeletedRecord[]> {
    const rows = await repositoryFor(ctx.repos, entity).list({ includeDeleted: true });
    return rows
      .filter((record) => record.deletedAt !== null)
      .map((record) => ({ entity, record }) as DeletedRecord);
  }

  async function list(): Promise<DeletedRecord[]> {
    const lists = await Promise.all(TRASH_ENTITIES.map((entity) => deletedOf(entity)));
    return lists.flat().sort(byDeletedAtDesc);
  }

  async function restore(entity: CollectionName, id: string): Promise<void> {
    const at = nowIso(ctx);
    let restored = false;
    await ctx.uow.run(async () => {
      const repo = repositoryFor(ctx.repos, entity);
      if (!(await repo.restore(id, at))) return;
      const record = await repo.get(id);
      if (!record) return;
      restored = true;

      // Linked cash entries follow their shared expense or settlement when restored.
      if (entity === 'sharedExpenses') {
        const linked = await ctx.repos.transactions.findBySharedExpense(id, {
          includeDeleted: true,
        });
        for (const transaction of linked) {
          if (transaction.deletedAt) await ctx.repos.transactions.restore(transaction.id, at);
        }
        await recordActivity(ctx, sharedExpenseActivity(record as SharedExpense, 'restored'));
      } else if (entity === 'settlements') {
        const linked = await ctx.repos.transactions.findBySettlement(id, { includeDeleted: true });
        for (const transaction of linked) {
          if (transaction.deletedAt) await ctx.repos.transactions.restore(transaction.id, at);
        }
        await recordActivity(ctx, settlementActivity(record as Settlement, 'restored'));
      } else if (entity === 'transactions') {
        const transaction = record as Transaction;
        if (!transaction.sharedExpenseId && !transaction.settlementId) {
          await recordActivity(ctx, transactionActivity(transaction, 'restored'));
        }
      }
    });
    if (!restored) throw new DomainError('notFound');
  }

  /** Reference-safe purge of tombstones deleted before the retention cutoff. */
  function purgeExpired(now = ctx.clock.now()): Promise<number> {
    const cutoff = new Date(
      now.getTime() - TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000,
    ).toISOString();
    return maintenance.purgeDeleted(cutoff);
  }

  return { list, restore, purgeExpired };
}

export type TrashService = ReturnType<typeof createTrashService>;
