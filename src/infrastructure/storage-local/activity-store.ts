import type { ActivityEntry } from '@/core/domain';
import {
  MAX_ACTIVITY_ENTRIES,
  type ActivityListOptions,
  type ActivityStore,
} from '@/core/repositories';
import type { DhanNestDB } from './db';

/** Append-only, device-local history kept in its own IndexedDB table. */
export function createDexieActivityStore(db: DhanNestDB): ActivityStore {
  return {
    async append(entry: ActivityEntry): Promise<void> {
      await db.transaction('rw', db.activity, async () => {
        const last = await db.activity.orderBy('seq').last();
        await db.activity.put({ ...entry, seq: (last?.seq ?? 0) + 1 });
        const excess = (await db.activity.count()) - MAX_ACTIVITY_ENTRIES;
        if (excess > 0) {
          const oldest = await db.activity.orderBy('createdAt').limit(excess).primaryKeys();
          await db.activity.bulkDelete(oldest);
        }
      });
    },

    async list(options: ActivityListOptions = {}): Promise<ActivityEntry[]> {
      const rows = await db.activity.orderBy('seq').reverse().toArray();
      const filtered = options.entities?.length
        ? rows.filter((row) => options.entities?.includes(row.entity))
        : rows;
      return filtered.slice(0, options.limit ?? 100);
    },

    async remove(id: string): Promise<boolean> {
      const existing = await db.activity.get(id);
      if (!existing) return false;
      await db.activity.delete(id);
      return true;
    },

    async clear(): Promise<void> {
      await db.activity.clear();
    },
  };
}
