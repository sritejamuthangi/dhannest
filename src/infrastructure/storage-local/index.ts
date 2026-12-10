import Dexie, { liveQuery, type Table } from 'dexie';
import type {
  Budget,
  Category,
  Group,
  QuickTemplate,
  RecurringRule,
  Settlement,
  SharedExpense,
  Transaction,
} from '@/core/domain';
import type {
  ActivityStore,
  LiveGroupStore,
  LiveQueryPort,
  MaintenancePort,
  Repositories,
  StoragePort,
  SyncStorePort,
  UnitOfWork,
} from '@/core/repositories';
import { DhanNestDB } from './db';
import { createDexieActivityStore } from './activity-store';
import { createDexieLiveGroupStore } from './live-group-store';
import { createDexieRepositories } from './repositories';
import { createDexieSyncStore } from './sync-store';

export { DB_NAME, DhanNestDB, type MetaRecord } from './db';
export { createDexieActivityStore } from './activity-store';
export { createDexieLiveGroupStore } from './live-group-store';
export { createDexieSyncStore } from './sync-store';

export class DexieUnitOfWork implements UnitOfWork {
  constructor(private readonly db: DhanNestDB) {}

  /** One read-write IndexedDB transaction over every table; rolls back on any thrown error. */
  run<T>(work: () => Promise<T>): Promise<T> {
    return this.db.transaction('rw', this.db.tables, work);
  }
}

export const dexieLiveQuery: LiveQueryPort = {
  observe(query, onNext, onError) {
    const subscription = liveQuery(query).subscribe({
      next: onNext,
      error: (error: unknown) => (onError ? onError(error) : console.error(error)),
    });
    return () => subscription.unsubscribe();
  },
};

export const browserStorage: StoragePort = {
  async isPersisted() {
    if (typeof navigator === 'undefined' || !navigator.storage?.persisted) return null;
    return navigator.storage.persisted();
  },
  async requestPersistence() {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) return null;
    return navigator.storage.persist();
  },
  async estimate() {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
      return { usage: null, quota: null };
    }
    const estimate = await navigator.storage.estimate();
    return { usage: estimate.usage ?? null, quota: estimate.quota ?? null };
  },
};

const PURGE_ENTITIES = [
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
] as const;

type PurgeEntity = (typeof PURGE_ENTITIES)[number];

interface PurgeRow {
  id: string;
  deletedAt: string | null;
}

interface PurgeReference {
  entity: PurgeEntity;
  id: string | null | undefined;
}

/** Every record a row points at, so purging can never orphan history that stays alive. */
function purgeReferences(entity: PurgeEntity, row: PurgeRow): PurgeReference[] {
  switch (entity) {
    case 'categories': {
      const category = row as Category;
      return [{ entity: 'categories', id: category.parentId }];
    }
    case 'transactions': {
      const record = row as Transaction;
      return [
        { entity: 'accounts', id: record.accountId },
        { entity: 'accounts', id: record.toAccountId },
        { entity: 'categories', id: record.categoryId },
        { entity: 'recurringRules', id: record.recurringRuleId },
        { entity: 'sharedExpenses', id: record.sharedExpenseId },
        { entity: 'settlements', id: record.settlementId },
      ];
    }
    case 'budgets': {
      const record = row as Budget;
      return [{ entity: 'categories', id: record.categoryId }];
    }
    case 'recurringRules': {
      const record = row as RecurringRule;
      return [
        { entity: 'accounts', id: record.accountId },
        { entity: 'accounts', id: record.toAccountId },
        { entity: 'categories', id: record.categoryId },
      ];
    }
    case 'templates': {
      const record = row as QuickTemplate;
      return [
        { entity: 'accounts', id: record.accountId },
        { entity: 'categories', id: record.categoryId },
        ...record.personIds.map((id): PurgeReference => ({ entity: 'people', id })),
      ];
    }
    case 'groups': {
      const record = row as Group;
      return record.memberIds.map((id): PurgeReference => ({ entity: 'people', id }));
    }
    case 'sharedExpenses': {
      const record = row as SharedExpense;
      const people = [
        record.createdBy,
        ...record.payers.map((payer) => payer.personId),
        ...record.splits.map((split) => split.personId),
        ...record.splitInputs.map((input) => input.personId),
      ];
      return [
        { entity: 'groups', id: record.groupId },
        { entity: 'accounts', id: record.accountId },
        { entity: 'categories', id: record.categoryId },
        ...people.map((id): PurgeReference => ({ entity: 'people', id })),
      ];
    }
    case 'settlements': {
      const record = row as Settlement;
      return [
        { entity: 'people', id: record.fromPersonId },
        { entity: 'people', id: record.toPersonId },
        { entity: 'groups', id: record.groupId },
        { entity: 'accounts', id: record.accountId },
      ];
    }
    default:
      return [];
  }
}

function purgeKey(entity: PurgeEntity, id: string): string {
  return `${entity}:${id}`;
}

/**
 * Tombstones that are still reachable from a live record must stay: a deleted friend, account or
 * group referenced by live history cannot be removed without breaking that history (and backups).
 * Everything unreachable is safe to purge.
 */
function reachableRows(rows: Record<PurgeEntity, PurgeRow[]>): Set<string> {
  const byKey = new Map<string, { entity: PurgeEntity; row: PurgeRow }>();
  for (const entity of PURGE_ENTITIES) {
    for (const row of rows[entity]) byKey.set(purgeKey(entity, row.id), { entity, row });
  }
  const reachable = new Set<string>();
  const queue: string[] = [];
  for (const entity of PURGE_ENTITIES) {
    for (const row of rows[entity]) {
      if (row.deletedAt) continue;
      const key = purgeKey(entity, row.id);
      reachable.add(key);
      queue.push(key);
    }
  }
  while (queue.length > 0) {
    const found = byKey.get(queue.pop() ?? '');
    if (!found) continue;
    for (const reference of purgeReferences(found.entity, found.row)) {
      if (!reference.id) continue;
      const key = purgeKey(reference.entity, reference.id);
      if (byKey.has(key) && !reachable.has(key)) {
        reachable.add(key);
        queue.push(key);
      }
    }
  }
  return reachable;
}

export function createDexieMaintenance(db: DhanNestDB): MaintenancePort {
  return {
    async clearAllTables() {
      await db.transaction('rw', db.tables, async () => {
        for (const table of db.tables) await table.clear();
      });
    },
    async deleteDatabase() {
      db.close();
      await Dexie.delete(db.name);
    },
    async purgeDeleted(deletedBefore?: string): Promise<number> {
      const tableFor = (entity: PurgeEntity): Table<PurgeRow, string> =>
        db.table(entity) as Table<PurgeRow, string>;
      let purged = 0;
      await db.transaction('rw', db.tables, async () => {
        const rows = {} as Record<PurgeEntity, PurgeRow[]>;
        for (const entity of PURGE_ENTITIES) rows[entity] = await tableFor(entity).toArray();
        const reachable = reachableRows(rows);
        for (const entity of PURGE_ENTITIES) {
          for (const row of rows[entity]) {
            if (!row.deletedAt) continue;
            if (deletedBefore && row.deletedAt >= deletedBefore) continue;
            if (reachable.has(purgeKey(entity, row.id))) continue;
            await tableFor(entity).delete(row.id);
            purged += 1;
          }
        }
      });
      return purged;
    },
  };
}

export interface LocalAdapters {
  db: DhanNestDB;
  repos: Repositories;
  uow: UnitOfWork;
  live: LiveQueryPort;
  storage: StoragePort;
  maintenance: MaintenancePort;
  syncStore: SyncStorePort;
  activity: ActivityStore;
  liveGroups: LiveGroupStore;
}

export function createLocalAdapters(db: DhanNestDB = new DhanNestDB()): LocalAdapters {
  return {
    db,
    repos: createDexieRepositories(db),
    uow: new DexieUnitOfWork(db),
    live: dexieLiveQuery,
    storage: browserStorage,
    maintenance: createDexieMaintenance(db),
    syncStore: createDexieSyncStore(db),
    activity: createDexieActivityStore(db),
    liveGroups: createDexieLiveGroupStore(db),
  };
}
