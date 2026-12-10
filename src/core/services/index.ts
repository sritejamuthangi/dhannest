import type {
  DriveBackupPort,
  LiveGroupStore,
  LiveQueryPort,
  MaintenancePort,
  SharedGroupPort,
  StoragePort,
  SyncAdapter,
  SyncStorePort,
} from '@/core/repositories';
import {
  createSyncRecorder,
  createSyncService,
  disabledSyncAdapter,
  withSyncRecording,
} from '@/core/sync';
import { createAccountService } from './accounts';
import { createActivityService } from './activity';
import { createBudgetService } from './budgets';
import { createCategoryService } from './categories';
import { restoreReceipt, type DeletionReceipt, type ServiceContext } from './context';
import { createOnboardingService } from './onboarding';
import { createPeopleService } from './people';
import { createRecurringService } from './recurring';
import { hasSampleData, loadSampleData, removeSampleData, type Translate } from './sample-data';
import { createSettingsService } from './settings';
import { createSharedExpenseService } from './shared-expenses';
import { createStatementService } from './statements';
import {
  createLiveGroupService,
  createMemoryLiveGroupStore,
  createSharingService,
  disabledSharedGroupPort,
} from './sharing';
import { createDriveService, disabledDrivePort } from './drive';
import { createTemplateService } from './templates';
import { createTransactionService } from './transactions';
import { createTrashService } from './trash';
import type { CurrencyCode, IsoDate } from '@/core/domain';
import type { BackupExportOptions, RestoreMode } from '@/core/backup/format';

export interface AppServiceDeps extends ServiceContext {
  live: LiveQueryPort;
  storage: StoragePort;
  maintenance: MaintenancePort;
  /** Google Drive backup adapter; optional so in-memory test doubles stay cheap. */
  drive?: DriveBackupPort;
  /** Device-local sync bookkeeping (outbox, field clocks, conflicts). */
  syncStore: SyncStorePort;
  /** Transport for opt-in multi-device sync; omitted = sync unavailable. */
  syncAdapter?: SyncAdapter;
  /** Transport for live shared groups (Google Drive); omitted = live groups unavailable. */
  sharedGroups?: SharedGroupPort;
  /** Device-local live-group connections (never backed up or synced). */
  liveGroups?: LiveGroupStore;
}

/** Wires all services around a storage-agnostic context. */
export function createAppServices(deps: AppServiceDeps) {
  const syncAdapter = deps.syncAdapter ?? disabledSyncAdapter;
  // While sync is on, every write through the repositories also records a sync operation.
  const repos = syncAdapter.isConfigured()
    ? withSyncRecording(
        deps.repos,
        createSyncRecorder({ store: deps.syncStore, clock: deps.clock, ids: deps.ids }),
        deps.uow,
      )
    : deps.repos;
  const ctx: ServiceContext = {
    repos,
    uow: deps.uow,
    clock: deps.clock,
    ids: deps.ids,
    activity: deps.activity,
  };
  const settings = createSettingsService(ctx);
  const activity = createActivityService(ctx);
  const accounts = createAccountService(ctx);
  const categories = createCategoryService(ctx);
  const transactions = createTransactionService(ctx);
  const budgets = createBudgetService(ctx);
  const templates = createTemplateService(ctx);
  const recurring = createRecurringService(ctx, transactions);
  const people = createPeopleService(ctx);
  const sharedExpenses = createSharedExpenseService(ctx, transactions);
  const statements = createStatementService(ctx);
  const trash = createTrashService(ctx, deps.maintenance);
  const sampleDeps = { accounts, transactions, people, sharedExpenses, budgets, recurring };
  const onboarding = createOnboardingService(ctx, { ...sampleDeps, settings, categories });
  const sharing = createSharingService(ctx, { sharedExpenses });
  const live = createLiveGroupService(ctx, {
    port: deps.sharedGroups ?? disabledSharedGroupPort,
    store: deps.liveGroups ?? createMemoryLiveGroupStore(),
    sharing,
  });

  return {
    ctx,
    repos,
    live: deps.live,
    storage: deps.storage,
    maintenance: deps.maintenance,
    settings,
    activity,
    accounts,
    categories,
    transactions,
    budgets,
    templates,
    recurring,
    people,
    sharedExpenses,
    /** Saved report snapshots, printable or saved as PDF from the browser. */
    statements,
    /** Recently deleted records: review, restore, and 30-day retention. */
    trash,
    /** Opt-in group sharing: share links, and live groups through the user's Google Drive. */
    sharing: { ...sharing, live },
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
    /** Opt-in multi-device sync through the user's own Drive (see docs/SYNC.md). */
    sync: createSyncService({
      store: deps.syncStore,
      adapter: syncAdapter,
      rawRepos: deps.repos,
      repos,
      uow: deps.uow,
      clock: deps.clock,
      ids: deps.ids,
    }),
    /** Undo a soft delete within the toast window. */
    undo: (receipt: DeletionReceipt) => restoreReceipt(ctx, receipt),
  };
}

export type AppServices = ReturnType<typeof createAppServices>;

export * from './accounts';
export * from './activity';
export * from './budgets';
export * from './categories';
export * from './context';
export * from './defaults';
export * from './drive';
export * from './onboarding';
export * from './people';
export * from './quick-entry';
export * from './recurring';
export * from './reminders';
export * from './reports';
export * from './report-periods';
export * from './sample-data';
export * from './settings';
export * from './shared-expenses';
export * from './sharing';
export * from './splits';
export * from './statements';
export * from './templates';
export * from './transactions';
