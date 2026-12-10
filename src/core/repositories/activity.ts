import type { ActivityEntity, ActivityEntry } from '@/core/domain';

/** The history is a local convenience log; keep storage bounded (roughly 300 KB). */
export const MAX_ACTIVITY_ENTRIES = 1000;

export interface ActivityListOptions {
  /** Defaults to every entity. */
  entities?: readonly ActivityEntity[];
  /** Defaults to 100. */
  limit?: number;
}

/**
 * Device-local, append-only history of changes. Deliberately outside the backed-up and synced
 * collections: it describes actions on this device, not financial source data.
 */
export interface ActivityStore {
  append(entry: ActivityEntry): Promise<void>;
  /** Newest first, trimmed to the most recent `MAX_ACTIVITY_ENTRIES`. */
  list(options?: ActivityListOptions): Promise<ActivityEntry[]>;
  /** Removes one entry. Returns false when it was already gone. */
  remove(id: string): Promise<boolean>;
  clear(): Promise<void>;
}
