import type {
  BaseEntity,
  Clock,
  IdGenerator,
  Settlement,
  SharedExpense,
  Transaction,
} from '@/core/domain';
import type { ActivityStore, CollectionName, Repositories, UnitOfWork } from '@/core/repositories';
import { repositoryFor } from '@/core/repositories';
import {
  recordActivity,
  settlementActivity,
  sharedExpenseActivity,
  transactionActivity,
} from './activity';

export interface ServiceContext {
  repos: Repositories;
  uow: UnitOfWork;
  clock: Clock;
  ids: IdGenerator;
  /** Device-local activity history (never backed up or synced). */
  activity: ActivityStore;
}

/** What a delete touched, so the UI can offer a 5-second Undo. */
export interface DeletionReceipt {
  deletedAt: string;
  items: { entity: CollectionName; id: string }[];
}

export function nowIso(ctx: ServiceContext): string {
  return ctx.clock.now().toISOString();
}

export function touch<T extends BaseEntity>(entity: T, iso: string): T {
  return { ...entity, updatedAt: iso };
}

/** Soft-deletes the listed records inside the current unit of work and records a receipt. */
export async function softDeleteMany(
  ctx: ServiceContext,
  receipt: DeletionReceipt,
  entity: CollectionName,
  ids: readonly string[],
): Promise<void> {
  const repo = repositoryFor(ctx.repos, entity);
  for (const id of ids) {
    if (await repo.softDelete(id, receipt.deletedAt)) receipt.items.push({ entity, id });
  }
}

/** Restores everything in a receipt (Undo) and records the restoration in the activity feed. */
export async function restoreReceipt(ctx: ServiceContext, receipt: DeletionReceipt): Promise<void> {
  const at = nowIso(ctx);
  await ctx.uow.run(async () => {
    for (const item of receipt.items) {
      const repo = repositoryFor(ctx.repos, item.entity);
      if (!(await repo.restore(item.id, at))) continue;
      const record = await repo.get(item.id);
      if (!record) continue;
      if (item.entity === 'transactions') {
        const transaction = record as Transaction;
        // Linked cash entries are restored with their shared expense or settlement.
        if (!transaction.sharedExpenseId && !transaction.settlementId) {
          await recordActivity(ctx, transactionActivity(transaction, 'restored'));
        }
      } else if (item.entity === 'sharedExpenses') {
        await recordActivity(ctx, sharedExpenseActivity(record as SharedExpense, 'restored'));
      } else if (item.entity === 'settlements') {
        await recordActivity(ctx, settlementActivity(record as Settlement, 'restored'));
      }
    }
  });
}

export function newReceipt(ctx: ServiceContext): DeletionReceipt {
  return { deletedAt: nowIso(ctx), items: [] };
}

export function normalizeTags(tags: readonly string[] | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags ?? []) {
    const tag = raw.trim().replace(/^#/, '').slice(0, 40);
    const key = tag.toLocaleLowerCase();
    if (tag && !seen.has(key)) {
      seen.add(key);
      out.push(tag);
    }
  }
  return out.slice(0, 20);
}
