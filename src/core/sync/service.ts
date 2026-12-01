/**
 * Sync service facade used by the UI. Status reads touch only the sync store (so they work inside
 * live queries); the engine with compression and crypto is imported on first use. Runs are
 * serialised: at most one enable/sync/disable at a time per app instance.
 */
import type { Clock, IdGenerator } from '@/core/domain';
import {
  SyncError,
  type Repositories,
  type SyncAdapter,
  type SyncConflict,
  type SyncErrorCode,
  type SyncStorePort,
  type UnitOfWork,
} from '@/core/repositories';
import type { SyncEngine, SyncRunResult } from './engine';
import { isValidPassphrase } from './ops';

export type { SyncRunResult } from './engine';

export interface SyncStatus {
  /** A sync backend (Google OAuth client id) is configured for this deployment. */
  configured: boolean;
  /** A valid sign-in token is held in memory. */
  connected: boolean;
  enabled: boolean;
  encrypted: boolean;
  /** Encrypted sync is on but the passphrase has not been entered in this session. */
  needsPassphrase: boolean;
  lastSyncedAt: string | null;
  lastError: SyncErrorCode | null;
  /** Local changes waiting to be uploaded. */
  pending: number;
  conflicts: number;
}

export interface SyncService {
  isConfigured(): boolean;
  isConnected(): boolean;
  prepare(): Promise<void>;
  /** Interactive sign-in; call from a click handler. */
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  status(): Promise<SyncStatus>;
  /** Memory only; never stored. Pass `null` to forget it. */
  setPassphrase(passphrase: string | null): void;
  enable(options?: { passphrase?: string }): Promise<SyncRunResult>;
  disable(): Promise<void>;
  syncNow(): Promise<SyncRunResult>;
  listConflicts(): Promise<SyncConflict[]>;
  resolveConflict(conflictId: string, choice: 'mine' | 'theirs'): Promise<void>;
}

export interface SyncServiceDeps {
  store: SyncStorePort;
  adapter: SyncAdapter;
  rawRepos: Repositories;
  repos: Repositories;
  uow: UnitOfWork;
  clock: Clock;
  ids: IdGenerator;
}

export function createSyncService(deps: SyncServiceDeps): SyncService {
  let passphrase: string | null = null;
  let engine: Promise<SyncEngine> | null = null;
  let queue: Promise<unknown> = Promise.resolve();

  const load = () =>
    (engine ??= import('./engine').then(({ createSyncEngine }) =>
      createSyncEngine({ ...deps, passphrase: () => passphrase }),
    ));

  function exclusive<T>(work: (engine: SyncEngine) => Promise<T>): Promise<T> {
    const result = queue.then(async () => work(await load()));
    queue = result.catch(() => undefined);
    return result;
  }

  return {
    isConfigured: () => deps.adapter.isConfigured(),
    isConnected: () => deps.adapter.isConnected(),
    prepare: () => (deps.adapter.prepare ? deps.adapter.prepare() : Promise.resolve()),
    connect: () => deps.adapter.connect(),
    disconnect: () => deps.adapter.disconnect(),

    async status() {
      const [state, pending, conflicts] = await Promise.all([
        deps.store.getState(),
        deps.store.countOutbox(),
        deps.store.listConflicts(),
      ]);
      return {
        configured: deps.adapter.isConfigured(),
        connected: deps.adapter.isConnected(),
        enabled: state.enabled,
        encrypted: state.encrypted,
        needsPassphrase: state.enabled && state.encrypted && !passphrase,
        lastSyncedAt: state.lastSyncedAt,
        lastError: state.lastError,
        pending,
        conflicts: conflicts.length,
      };
    },

    setPassphrase(value) {
      if (value !== null && !isValidPassphrase(value)) throw new SyncError('passphraseTooShort');
      passphrase = value;
    },

    enable(options = {}) {
      const next = options.passphrase ?? null;
      if (next !== null && !isValidPassphrase(next)) {
        return Promise.reject(new SyncError('passphraseTooShort'));
      }
      return exclusive(async (engine) => {
        passphrase = next;
        try {
          return await engine.enable({ encrypted: next !== null });
        } catch (error) {
          passphrase = null;
          throw error;
        }
      });
    },

    disable() {
      return exclusive(async (engine) => {
        await engine.disable();
        passphrase = null;
      });
    },

    syncNow: () => exclusive((engine) => engine.syncNow()),

    async listConflicts() {
      return (await deps.store.listConflicts()).sort((a, b) =>
        a.detectedAt < b.detectedAt ? 1 : a.detectedAt > b.detectedAt ? -1 : 0,
      );
    },

    resolveConflict: (conflictId, choice) =>
      exclusive((engine) => engine.resolveConflict(conflictId, choice)),
  };
}

/** Used when no sync backend is configured (and in lightweight tests). */
export const disabledSyncAdapter: SyncAdapter = {
  isConfigured: () => false,
  isConnected: () => false,
  connect: () => Promise.reject(new SyncError('notConfigured')),
  disconnect: () => Promise.resolve(),
  listBatches: () => Promise.reject(new SyncError('notConfigured')),
  readBatch: () => Promise.reject(new SyncError('notConfigured')),
  writeBatch: () => Promise.reject(new SyncError('notConfigured')),
};
