/**
 * Composition root: the ONLY place that wires infrastructure adapters to core services.
 * UI code imports `getServices()` (via hooks) and never touches Dexie or adapters directly.
 * To move to a server database, build the services with different adapters here.
 */
import { cryptoIdGenerator, systemClock } from '@/core/domain';
import { createAppServices, type AppServices } from '@/core/services';
import { createLocalAdapters } from '@/infrastructure/storage-local';
import {
  createDriveBackupAdapter,
  createDriveSharedGroupAdapter,
  createDriveSyncAdapter,
  GoogleDriveClient,
} from '@/infrastructure/google-drive';
import { SITE } from '@/config/site';

let instance: AppServices | null = null;

export function getServices(): AppServices {
  if (typeof window === 'undefined') {
    throw new Error('DhanNest services run in the browser only (IndexedDB).');
  }
  if (!instance) {
    const adapters = createLocalAdapters();
    // One client = one in-memory Google token shared by backup, sync and shared groups.
    const google = new GoogleDriveClient({ clientId: SITE.googleClientId });
    instance = createAppServices({
      repos: adapters.repos,
      uow: adapters.uow,
      live: adapters.live,
      storage: adapters.storage,
      maintenance: adapters.maintenance,
      clock: systemClock,
      ids: cryptoIdGenerator,
      drive: createDriveBackupAdapter(google),
      syncStore: adapters.syncStore,
      syncAdapter: createDriveSyncAdapter(google),
      activity: adapters.activity,
      sharedGroups: createDriveSharedGroupAdapter(google, {
        apiKey: SITE.googleApiKey,
        appId: SITE.googleAppId,
      }),
      liveGroups: adapters.liveGroups,
    });
  }
  return instance;
}

/** Drops the cached instance (after deleting the database). */
export function resetServices(): void {
  instance = null;
}

export type { AppServices };
