import { ENTITY_NAMES, type BaseEntity } from '@/core/domain';
import { canonicalJson, type BackupData } from './format';

/** Whole-record LWW for importing backups. Ties prefer tombstones, then stable JSON. */
function winner<T extends BaseEntity>(a: T, b: T): T {
  const at = Math.max(Date.parse(a.updatedAt), a.deletedAt ? Date.parse(a.deletedAt) : 0);
  const bt = Math.max(Date.parse(b.updatedAt), b.deletedAt ? Date.parse(b.deletedAt) : 0);
  if (at !== bt) return at > bt ? a : b;
  if (Boolean(a.deletedAt) !== Boolean(b.deletedAt)) return a.deletedAt ? a : b;
  return canonicalJson(a) >= canonicalJson(b) ? a : b;
}

export function mergeData(local: BackupData, incoming: BackupData): BackupData {
  const merged = { ...local };
  function mergeTable<K extends keyof BackupData>(name: K) {
    const records = new Map<string, BackupData[K][number]>();
    for (const record of [...local[name], ...incoming[name]]) {
      const current = records.get(record.id);
      records.set(record.id, current ? winner(current, record) : record);
    }
    // Each table's records retain their validated entity type.
    merged[name] = [...records.values()].sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    ) as BackupData[K];
  }
  for (const name of ENTITY_NAMES) mergeTable(name);
  return merged;
}
