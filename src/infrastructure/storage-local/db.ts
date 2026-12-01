import Dexie, { type Table } from 'dexie';
import type {
  Account,
  AppSettings,
  Budget,
  Category,
  Group,
  Person,
  QuickTemplate,
  RecurringRule,
  Settlement,
  SharedExpense,
  Transaction,
} from '@/core/domain';
import type { SyncConflict, SyncOp } from '@/core/repositories';

export const DB_NAME = 'dhannest';

/** Device-local key/value metadata (device id, sync cursors, clocks). Never backed up. */
export interface MetaRecord {
  key: string;
  value: unknown;
}

/** Per-field sync versions of one record (`key` = `${entity}:${id}`). */
export interface SyncClockRecord {
  key: string;
  clocks: Record<string, string>;
}

/**
 * IndexedDB schema. NEVER edit a version that has shipped: add `this.version(n + 1)` with the
 * new `stores()` and an `.upgrade(tx => …)` migration. When a *record shape* changes, also bump
 * CURRENT_SCHEMA_VERSION in core/domain/base.ts and add the matching backup migration in
 * core/backup/migrations.ts (device-local tables such as the sync tables are never backed up).
 *
 * Indexes: only fields used in `where()` queries. `deletedAt` is indexed so purges are cheap
 * (null values are not indexed, so the index only holds tombstones).
 *
 * v2: sync outbox, per-field clocks and conflicts (device-local metadata, no record changes).
 */
export class DhanNestDB extends Dexie {
  declare accounts: Table<Account, string>;
  declare categories: Table<Category, string>;
  declare transactions: Table<Transaction, string>;
  declare budgets: Table<Budget, string>;
  declare recurringRules: Table<RecurringRule, string>;
  declare templates: Table<QuickTemplate, string>;
  declare people: Table<Person, string>;
  declare groups: Table<Group, string>;
  declare sharedExpenses: Table<SharedExpense, string>;
  declare settlements: Table<Settlement, string>;
  declare settings: Table<AppSettings, string>;
  declare meta: Table<MetaRecord, string>;
  declare syncOutbox: Table<SyncOp, string>;
  declare syncClocks: Table<SyncClockRecord, string>;
  declare syncConflicts: Table<SyncConflict, string>;

  constructor(name: string = DB_NAME) {
    super(name);
    this.version(1).stores({
      accounts: 'id, updatedAt, deletedAt',
      categories: 'id, parentId, updatedAt, deletedAt',
      transactions:
        'id, date, accountId, toAccountId, categoryId, sharedExpenseId, settlementId, recurringRuleId, updatedAt, deletedAt',
      budgets: 'id, categoryId, updatedAt, deletedAt',
      recurringRules: 'id, nextDate, updatedAt, deletedAt',
      templates: 'id, updatedAt, deletedAt',
      people: 'id, updatedAt, deletedAt',
      groups: 'id, updatedAt, deletedAt',
      sharedExpenses: 'id, groupId, date, updatedAt, deletedAt',
      settlements: 'id, groupId, fromPersonId, toPersonId, date, updatedAt, deletedAt',
      settings: 'id',
      meta: 'key',
    });
    this.version(2).stores({
      syncOutbox: 'opId, hlc',
      syncClocks: 'key',
      syncConflicts: 'id',
    });
  }
}
