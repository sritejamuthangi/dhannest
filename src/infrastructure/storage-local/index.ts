import Dexie, { liveQuery, type Table } from 'dexie';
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
      const tables: readonly Table[] = [
        db.accounts,
        db.categories,
        db.transactions,
        db.budgets,
        db.recurringRules,
        db.templates,
        db.people,
        db.groups,
        db.sharedExpenses,
        db.settlements,
        db.statements,
      ];
      let purged = 0;
      await db.transaction('rw', tables, async () => {
        for (const table of tables) {
          const rows = await table.toArray();
          for (const row of rows) {
            if (!row.deletedAt) continue;
            if (deletedBefore && row.deletedAt >= deletedBefore) continue;
            await table.delete(row.id);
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
