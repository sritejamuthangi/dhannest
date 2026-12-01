/**
 * Composition root: the ONLY place that wires infrastructure adapters to core services.
 * UI code imports `getServices()` (via hooks) and never touches Dexie or adapters directly.
 * To move to a server database, build the services with different adapters here.
 */
import { cryptoIdGenerator, systemClock } from '@/core/domain';
import { createAppServices, type AppServices } from '@/core/services';
import { createLocalAdapters } from '@/infrastructure/storage-local';
import { createGoogleDriveAdapter } from '@/infrastructure/google-drive';
import { SITE } from '@/config/site';

let instance: AppServices | null = null;

export function getServices(): AppServices {
  if (typeof window === 'undefined') {
    throw new Error('DhanNest services run in the browser only (IndexedDB).');
  }
  if (!instance) {
    const adapters = createLocalAdapters();
    instance = createAppServices({
      repos: adapters.repos,
      uow: adapters.uow,
      live: adapters.live,
      storage: adapters.storage,
      maintenance: adapters.maintenance,
      clock: systemClock,
      ids: cryptoIdGenerator,
      drive: createGoogleDriveAdapter({ clientId: SITE.googleClientId }),
    });
  }
  return instance;
}

/** Drops the cached instance (after deleting the database). */
export function resetServices(): void {
  instance = null;
}

export type { AppServices };
