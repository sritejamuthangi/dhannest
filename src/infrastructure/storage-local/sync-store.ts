import {
  INITIAL_SYNC_STATE,
  type SyncConflict,
  type SyncOp,
  type SyncState,
  type SyncStorePort,
} from '@/core/repositories';
import type { DhanNestDB } from './db';

const STATE_KEY = 'sync.state';
const DEFERRED_KEY = 'sync.deferred';

const clockKey = (entity: string, id: string) => `${entity}:${id}`;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Sync bookkeeping in IndexedDB, next to the data (shares the app's unit of work). */
export function createDexieSyncStore(db: DhanNestDB): SyncStorePort {
  async function getState(): Promise<SyncState> {
    const row = await db.meta.get(STATE_KEY);
    return {
      ...INITIAL_SYNC_STATE,
      ...(isObject(row?.value) ? (row.value as Partial<SyncState>) : {}),
    };
  }

  return {
    getState,
    async patchState(patch) {
      await db.transaction('rw', db.meta, async () => {
        await db.meta.put({ key: STATE_KEY, value: { ...(await getState()), ...patch } });
      });
    },
    async appendOutbox(ops) {
      if (ops.length > 0) await db.syncOutbox.bulkPut([...ops]);
    },
    listOutbox(limit) {
      const ordered = db.syncOutbox.orderBy('hlc');
      return limit ? ordered.limit(limit).toArray() : ordered.toArray();
    },
    async removeOutbox(opIds) {
      if (opIds.length > 0) await db.syncOutbox.bulkDelete([...opIds]);
    },
    countOutbox: () => db.syncOutbox.count(),
    async getClocks(entity, id) {
      return (await db.syncClocks.get(clockKey(entity, id)))?.clocks;
    },
    async putClocks(entity, id, clocks) {
      await db.syncClocks.put({ key: clockKey(entity, id), clocks });
    },
    async listDeferred() {
      const row = await db.meta.get(DEFERRED_KEY);
      return Array.isArray(row?.value) ? (row.value as SyncOp[]) : [];
    },
    async replaceDeferred(ops) {
      if (ops.length === 0) await db.meta.delete(DEFERRED_KEY);
      else await db.meta.put({ key: DEFERRED_KEY, value: [...ops] });
    },
    listConflicts: () => db.syncConflicts.toArray(),
    async addConflicts(conflicts: readonly SyncConflict[]) {
      if (conflicts.length > 0) await db.syncConflicts.bulkPut([...conflicts]);
    },
    async removeConflict(id) {
      await db.syncConflicts.delete(id);
    },
    async reset() {
      await db.transaction(
        'rw',
        [db.meta, db.syncOutbox, db.syncClocks, db.syncConflicts],
        async () => {
          await db.syncOutbox.clear();
          await db.syncClocks.clear();
          await db.syncConflicts.clear();
          await db.meta.bulkDelete([STATE_KEY, DEFERRED_KEY]);
        },
      );
    },
  };
}
