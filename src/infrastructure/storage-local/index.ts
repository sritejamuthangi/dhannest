import Dexie, { liveQuery } from 'dexie';
import type {
  LiveQueryPort,
  MaintenancePort,
  Repositories,
  StoragePort,
  UnitOfWork,
} from '@/core/repositories';
import { DhanNestDB } from './db';
import { createDexieRepositories } from './repositories';

export { DB_NAME, DhanNestDB, type MetaRecord } from './db';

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
  };
}

export interface LocalAdapters {
  db: DhanNestDB;
  repos: Repositories;
  uow: UnitOfWork;
  live: LiveQueryPort;
  storage: StoragePort;
  maintenance: MaintenancePort;
}

export function createLocalAdapters(db: DhanNestDB = new DhanNestDB()): LocalAdapters {
  return {
    db,
    repos: createDexieRepositories(db),
    uow: new DexieUnitOfWork(db),
    live: dexieLiveQuery,
    storage: browserStorage,
    maintenance: createDexieMaintenance(db),
  };
}
