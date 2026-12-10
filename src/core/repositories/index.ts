/**
 * Ports (interfaces) between services and storage adapters. Services depend only on these;
 * `src/infrastructure/storage-local` implements them with Dexie/IndexedDB and a future
 * `storage-cloud` adapter can implement them against a server database.
 */
import type {
  Account,
  AppSettings,
  BaseEntity,
  Budget,
  Category,
  EntityMap,
  EntityName,
  Group,
  IsoDate,
  Person,
  QuickTemplate,
  RecurringRule,
  Settlement,
  SharedExpense,
  Statement,
  Transaction,
} from '@/core/domain';

export interface ListOptions {
  /** Include soft-deleted records (default false). */
  includeDeleted?: boolean;
}

export interface EntityRepository<T extends BaseEntity> {
  readonly entity: EntityName;
  get(id: string): Promise<T | undefined>;
  getMany(ids: readonly string[]): Promise<T[]>;
  list(options?: ListOptions): Promise<T[]>;
  /** Insert or replace a full record. Callers (services) own timestamps. */
  put(entity: T): Promise<void>;
  bulkPut(entities: readonly T[]): Promise<void>;
  /** Marks a record deleted (tombstone). Returns false when missing or already deleted. */
  softDelete(id: string, at: string): Promise<boolean>;
  /** Clears the tombstone. Returns false when missing or not deleted. */
  restore(id: string, at: string): Promise<boolean>;
  /** Permanently removes records. */
  hardDelete(ids: readonly string[]): Promise<void>;
  /** Permanently removes soft-deleted records (optionally only those deleted before a time). */
  purgeDeleted(deletedBefore?: string): Promise<number>;
  count(options?: ListOptions): Promise<number>;
  clear(): Promise<void>;
}

export interface TransactionRepository extends EntityRepository<Transaction> {
  /** Alive transactions with from <= date <= to (inclusive). */
  listBetween(from: IsoDate, to: IsoDate): Promise<Transaction[]>;
  /** Alive transactions where the account is the source or the transfer destination. */
  listByAccount(accountId: string): Promise<Transaction[]>;
  findBySharedExpense(sharedExpenseId: string, options?: ListOptions): Promise<Transaction[]>;
  findBySettlement(settlementId: string, options?: ListOptions): Promise<Transaction[]>;
  findByRecurringRule(ruleId: string, options?: ListOptions): Promise<Transaction[]>;
}

export interface SharedExpenseRepository extends EntityRepository<SharedExpense> {
  listByGroup(groupId: string, options?: ListOptions): Promise<SharedExpense[]>;
}

export interface SettlementRepository extends EntityRepository<Settlement> {
  listByGroup(groupId: string, options?: ListOptions): Promise<Settlement[]>;
}

export interface SettingsRepository {
  get(): Promise<AppSettings | undefined>;
  put(settings: AppSettings): Promise<void>;
  clear(): Promise<void>;
}

export interface Repositories {
  accounts: EntityRepository<Account>;
  categories: EntityRepository<Category>;
  transactions: TransactionRepository;
  budgets: EntityRepository<Budget>;
  recurringRules: EntityRepository<RecurringRule>;
  templates: EntityRepository<QuickTemplate>;
  people: EntityRepository<Person>;
  groups: EntityRepository<Group>;
  sharedExpenses: SharedExpenseRepository;
  settlements: SettlementRepository;
  statements: EntityRepository<Statement>;
  settings: SettingsRepository;
}

export type CollectionName = Exclude<EntityName, 'settings'>;

export function repositoryFor<K extends CollectionName>(
  repos: Repositories,
  name: K,
): EntityRepository<EntityMap[K]> {
  return repos[name] as unknown as EntityRepository<EntityMap[K]>;
}

/** Runs work atomically: everything inside commits together or rolls back on error. */
export interface UnitOfWork {
  run<T>(work: () => Promise<T>): Promise<T>;
}

export type Unsubscribe = () => void;

/** Reactive reads: re-runs `query` whenever data it read changes (also across tabs). */
export interface LiveQueryPort {
  observe<T>(
    query: () => Promise<T>,
    onNext: (value: T) => void,
    onError?: (error: unknown) => void,
  ): Unsubscribe;
}

export interface StorageEstimateInfo {
  usage: number | null;
  quota: number | null;
}

/** Browser storage durability/usage (navigator.storage). */
export interface StoragePort {
  isPersisted(): Promise<boolean | null>;
  requestPersistence(): Promise<boolean | null>;
  estimate(): Promise<StorageEstimateInfo>;
}

/** Whole-database maintenance used by the danger zone and backup restore. */
export interface MaintenancePort {
  /** Deletes every record in every table (keeps the database schema). */
  clearAllTables(): Promise<void>;
  /** Deletes the IndexedDB database entirely. */
  deleteDatabase(): Promise<void>;
  /**
   * Permanently removes soft-deleted records; with `deletedBefore` only tombstones older than
   * that ISO timestamp are purged.
   */
  purgeDeleted(deletedBefore?: string): Promise<number>;
}

export * from './activity';
export * from './drive';
export * from './shared-groups';
export * from './sync';
