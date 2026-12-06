import { isSharedGroupErrorCode } from '@/core/domain';
import type { LiveGroupConnection, LiveGroupStore } from '@/core/repositories';
import type { DhanNestDB } from './db';

/** Device-local live-group connections in the `meta` table (never backed up or synced). */
const PREFIX = 'live-group:';

function parse(value: unknown): LiveGroupConnection | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const row = value as Record<string, unknown>;
  if (typeof row.groupId !== 'string' || typeof row.fileId !== 'string') return undefined;
  if (row.role !== 'owner' && row.role !== 'member') return undefined;
  return {
    groupId: row.groupId,
    fileId: row.fileId,
    role: row.role,
    lastSyncedAt: typeof row.lastSyncedAt === 'string' ? row.lastSyncedAt : null,
    lastError: isSharedGroupErrorCode(row.lastError) ? row.lastError : null,
  };
}

export function createDexieLiveGroupStore(db: DhanNestDB): LiveGroupStore {
  return {
    async get(groupId) {
      return parse((await db.meta.get(`${PREFIX}${groupId}`))?.value);
    },
    async list() {
      const rows = await db.meta.where('key').startsWith(PREFIX).toArray();
      return rows.flatMap((row) => {
        const connection = parse(row.value);
        return connection ? [connection] : [];
      });
    },
    async put(connection) {
      await db.meta.put({ key: `${PREFIX}${connection.groupId}`, value: { ...connection } });
    },
    async remove(groupId) {
      await db.meta.delete(`${PREFIX}${groupId}`);
    },
  };
}
