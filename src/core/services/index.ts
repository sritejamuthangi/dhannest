import type { LiveQueryPort, MaintenancePort, StoragePort } from '@/core/repositories';
import type { DriveBackupPort } from '@/core/repositories';
import { createAccountService } from './accounts';
import { createBudgetService } from './budgets';
import { createCategoryService } from './categories';
import { restoreReceipt, type DeletionReceipt, type ServiceContext } from './context';
import { createOnboardingService } from './onboarding';
import { createPeopleService } from './people';
import { createRecurringService } from './recurring';
import { hasSampleData, loadSampleData, removeSampleData, type Translate } from './sample-data';
import { createSettingsService } from './settings';
import { createSharedExpenseService } from './shared-expenses';
import { createDriveService, disabledDrivePort } from './drive';
import { createTemplateService } from './templates';
import { createTransactionService } from './transactions';
import type { CurrencyCode, IsoDate } from '@/core/domain';
import type { BackupExportOptions, RestoreMode } from '@/core/backup/format';

export interface AppServiceDeps extends ServiceContext {
  live: LiveQueryPort;
  storage: StoragePort;
  maintenance: MaintenancePort;
  /** Google Drive backup adapter; optional so in-memory test doubles stay cheap. */
  drive?: DriveBackupPort;
}

/** Wires all services around a storage-agnostic context. */
export function createAppServices(deps: AppServiceDeps) {
  const ctx: ServiceContext = {
    repos: deps.repos,
    uow: deps.uow,
    clock: deps.clock,
    ids: deps.ids,
  };
  const settings = createSettingsService(ctx);
  const accounts = createAccountService(ctx);
  const categories = createCategoryService(ctx);
  const transactions = createTransactionService(ctx);
  const budgets = createBudgetService(ctx);
  const templates = createTemplateService(ctx);
  const recurring = createRecurringService(ctx, transactions);
  const people = createPeopleService(ctx);
  const sharedExpenses = createSharedExpenseService(ctx, transactions);
  const sampleDeps = { accounts, transactions, people, sharedExpenses, budgets, recurring };
  const onboarding = createOnboardingService(ctx, { ...sampleDeps, settings, categories });

  return {
    ctx,
    repos: deps.repos,
    live: deps.live,
    storage: deps.storage,
    maintenance: deps.maintenance,
    settings,
    accounts,
    categories,
    transactions,
    budgets,
    templates,
    recurring,
    people,
    sharedExpenses,
    onboarding,
    // Compression and crypto stay out of the app shell and load only when requested.
    backup: {
      export: async (options: BackupExportOptions) => {
        const { createBackupService } = await import('../backup/service');
        return createBackupService(ctx).export(options);
      },
      inspect: async (bytes: Uint8Array, password?: string) => {
        const { createBackupService } = await import('../backup/service');
        return createBackupService(ctx).inspect(bytes, password);
      },
      restore: async (document: unknown, mode: RestoreMode) => {
        const { createBackupService } = await import('../backup/service');
        return createBackupService(ctx).restore(document, mode);
      },
    },
    sampleData: {
      has: () => hasSampleData(ctx),
      load: (options: { translate: Translate; currency: CurrencyCode; today: IsoDate }) =>
        loadSampleData(ctx, sampleDeps, options),
      remove: () => removeSampleData(ctx),
    },
    /** Optional Google Drive backup backend (local-first: the archive is built on device first). */
    drive: createDriveService(ctx, { port: deps.drive ?? disabledDrivePort }),
    /** Undo a soft delete within the toast window. */
    undo: (receipt: DeletionReceipt) => restoreReceipt(ctx, receipt),
  };
}

export type AppServices = ReturnType<typeof createAppServices>;

export * from './accounts';
export * from './budgets';
export * from './categories';
export * from './context';
export * from './defaults';
export * from './drive';
export * from './onboarding';
export * from './people';
export * from './quick-entry';
export * from './recurring';
export * from './reports';
export * from './sample-data';
export * from './settings';
export * from './shared-expenses';
export * from './splits';
export * from './templates';
export * from './transactions';
