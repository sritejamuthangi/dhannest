import { cryptoIdGenerator, type Clock } from '@/core/domain';
import { createAppServices } from '@/core/services';
import { createLocalAdapters, DhanNestDB } from '@/infrastructure/storage-local';
import type { DriveBackupPort, SharedGroupPort, SyncAdapter } from '@/core/repositories';

/** No-op Drive port: deployments without an OAuth client id and unit tests. */
const disabledDrivePort: DriveBackupPort = {
  isConfigured: () => false,
  connect: async () => {},
  disconnect: async () => {},
  listBackups: async () => [],
  uploadBackup: async () => {
    throw new Error('Drive backup port is disabled');
  },
  downloadBackup: async () => {
    throw new Error('Drive backup port is disabled');
  },
  deleteBackup: async () => {},
  isConnected: () => false,
};

/** Real services over a fresh fake-indexeddb database with a controllable clock. */
export function createTestServices(
  startIso = '2026-03-15T10:00:00.000Z',
  drive: DriveBackupPort = disabledDrivePort,
  syncAdapter?: SyncAdapter,
  sharedGroups?: SharedGroupPort,
) {
  let current = new Date(startIso);
  const clock: Clock = { now: () => new Date(current) };
  const db = new DhanNestDB(`test-${crypto.randomUUID()}`);
  const adapters = createLocalAdapters(db);
  const services = createAppServices({
    repos: adapters.repos,
    uow: adapters.uow,
    live: adapters.live,
    storage: adapters.storage,
    maintenance: adapters.maintenance,
    clock,
    ids: cryptoIdGenerator,
    drive,
    syncStore: adapters.syncStore,
    activity: adapters.activity,
    liveGroups: adapters.liveGroups,
    ...(syncAdapter ? { syncAdapter } : {}),
    ...(sharedGroups ? { sharedGroups } : {}),
  });
  return {
    services,
    db,
    store: adapters.syncStore,
    setNow(iso: string) {
      current = new Date(iso);
    },
    tick(ms = 1000) {
      current = new Date(current.getTime() + ms);
    },
  };
}

/** Identity translator for sample data/onboarding in tests. */
export const t = (key: string) => key;
