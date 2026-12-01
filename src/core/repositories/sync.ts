/**
 * Sync ports. The engine in `src/core/sync` depends only on these interfaces:
 * - `SyncStorePort` keeps device-local sync metadata (outbox, field clocks, cursors, conflicts)
 *   next to the data, inside the same unit of work.
 * - `SyncAdapter` moves immutable batches of operations between devices. Google Drive implements
 *   it today; a future backend only needs a new adapter.
 */
import type { EntityName } from '@/core/domain';

/**
 * One change to one record. `put` ops always carry the full record (`payload`, without `id` and
 * without device-local settings); `fields` lists what changed. `create` marks the first write of a
 * record on that device — creations lose to edits when the same id already exists elsewhere.
 */
export interface SyncOp {
  opId: string;
  deviceId: string;
  /** Hybrid logical clock, see `src/core/sync/hlc.ts`. */
  hlc: string;
  entity: EntityName;
  id: string;
  op: 'put' | 'delete';
  create: boolean;
  fields: string[];
  payload: Record<string, unknown>;
}

export interface SyncConflict {
  id: string;
  entity: EntityName;
  recordId: string;
  field: string;
  /** The value this device had pending when the other device's edit arrived. */
  localValue: unknown;
  remoteValue: unknown;
  /** Which value last-write-wins applied. */
  winner: 'local' | 'remote';
  detectedAt: string;
}

export type SyncErrorCode =
  | 'notConfigured'
  | 'notEnabled'
  | 'signedOut'
  | 'offline'
  | 'passphraseRequired'
  | 'passphraseWrong'
  | 'passphraseTooShort'
  | 'quota'
  | 'rateLimit'
  | 'invalidData'
  | 'generic';

/** Stable codes only; messages never contain records, file names or tokens. */
export class SyncError extends Error {
  readonly code: SyncErrorCode;

  constructor(code: SyncErrorCode) {
    super(code);
    this.name = 'SyncError';
    this.code = code;
  }
}

export interface SyncState {
  enabled: boolean;
  /** Random id generated each time sync is turned on (never derived from the user). */
  deviceId: string | null;
  /** Last hybrid logical clock issued or observed by this device. */
  hlc: string | null;
  /** Last batch number this device uploaded. */
  seq: number;
  /** Highest batch number applied, per remote device. */
  cursors: Record<string, number>;
  /** Batches written by this device are encrypted with a passphrase (kept in memory only). */
  encrypted: boolean;
  lastSyncedAt: string | null;
  lastError: SyncErrorCode | null;
}

export const INITIAL_SYNC_STATE: SyncState = {
  enabled: false,
  deviceId: null,
  hlc: null,
  seq: 0,
  cursors: {},
  encrypted: false,
  lastSyncedAt: null,
  lastError: null,
};

/** Device-local sync bookkeeping. Never included in backups. */
export interface SyncStorePort {
  getState(): Promise<SyncState>;
  patchState(patch: Partial<SyncState>): Promise<void>;
  /** Local ops not uploaded yet. */
  appendOutbox(ops: readonly SyncOp[]): Promise<void>;
  /** Oldest first. */
  listOutbox(limit?: number): Promise<SyncOp[]>;
  removeOutbox(opIds: readonly string[]): Promise<void>;
  countOutbox(): Promise<number>;
  /** Per-field versions of a record; kept after a record is purged so it is not resurrected. */
  getClocks(entity: EntityName, id: string): Promise<Record<string, string> | undefined>;
  putClocks(entity: EntityName, id: string, clocks: Record<string, string>): Promise<void>;
  /** Remote ops that could not be applied yet (e.g. written by a newer app version). */
  listDeferred(): Promise<SyncOp[]>;
  replaceDeferred(ops: readonly SyncOp[]): Promise<void>;
  listConflicts(): Promise<SyncConflict[]>;
  addConflicts(conflicts: readonly SyncConflict[]): Promise<void>;
  removeConflict(id: string): Promise<void>;
  /** Turns sync off on this device: clears state, outbox, clocks, deferred ops and conflicts. */
  reset(): Promise<void>;
}

export interface SyncBatchRef {
  deviceId: string;
  seq: number;
  /** Adapter-specific handle (e.g. a Drive file id). */
  ref: string;
}

/** Transport between devices. Batches are immutable; each device only writes its own. */
export interface SyncAdapter {
  isConfigured(): boolean;
  isConnected(): boolean;
  /** Optional: preload sign-in so a later click opens the consent popup without delay. */
  prepare?(): Promise<void>;
  /** Interactive sign-in (call from a user gesture). */
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  listBatches(): Promise<SyncBatchRef[]>;
  readBatch(ref: SyncBatchRef): Promise<Uint8Array>;
  writeBatch(batch: { deviceId: string; seq: number; bytes: Uint8Array }): Promise<void>;
}
