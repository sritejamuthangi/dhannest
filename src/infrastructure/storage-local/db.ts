import Dexie, { type Table, type Transaction as DexieTransaction } from 'dexie';
import {
  CURRENT_SCHEMA_VERSION,
  type Account,
  type ActivityEntry,
  type AppSettings,
  type Budget,
  type Category,
  type Group,
  type Person,
  type QuickTemplate,
  type RecurringRule,
  type Settlement,
  type SharedExpense,
  type Statement,
  type Transaction,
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
 * v3: record schema 2 (people gain an optional phone), stamped on every existing row.
 * v4: device-local activity history (append-only, never backed up or synced).
 * v5: monotonic activity sequence for stable ordering within the same millisecond.
 * v6: record schema 3 (weekly/yearly/custom budgets; old monthly budgets keep their bounds).
 * v7: record schema 4 and the statements table (immutable report snapshots).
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
  declare statements: Table<Statement, string>;
  declare settings: Table<AppSettings, string>;
  declare meta: Table<MetaRecord, string>;
  declare activity: Table<ActivityEntry, string>;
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
    this.version(3)
      .stores({})
      .upgrade(async (tx) => {
        await stampSchemaVersion(tx, [
          'accounts',
          'categories',
          'transactions',
          'budgets',
          'recurringRules',
          'templates',
          'groups',
          'sharedExpenses',
          'settlements',
          'settings',
        ]);
        await tx
          .table<{ schemaVersion: number; phone?: string | null }>('people')
          .toCollection()
          .modify((person) => {
            person.schemaVersion = CURRENT_SCHEMA_VERSION;
            person.phone ??= null;
          });
      });
    this.version(4).stores({
      activity: 'id, createdAt',
    });
    this.version(5)
      .stores({
        activity: 'id, seq, createdAt',
      })
      .upgrade(async (tx) => {
        const table = tx.table<ActivityEntry>('activity');
        const rows = await table.orderBy('createdAt').toArray();
        let seq = 0;
        for (const row of rows) await table.update(row.id, { seq: ++seq });
      });
    this.version(6)
      .stores({})
      .upgrade(async (tx) => {
        await stampSchemaVersion(tx, [
          'accounts',
          'categories',
          'transactions',
          'budgets',
          'recurringRules',
          'templates',
          'people',
          'groups',
          'sharedExpenses',
          'settlements',
          'settings',
          'activity',
        ]);
        await tx
          .table<{ startDate?: string | null; endDate?: string | null }>('budgets')
          .toCollection()
          .modify((budget) => {
            budget.startDate ??= null;
            budget.endDate ??= null;
          });
      });
    this.version(7)
      .stores({
        statements: 'id, from, to, generatedAt, updatedAt, deletedAt',
      })
      .upgrade(async (tx) => {
        await stampSchemaVersion(tx, [
          'accounts',
          'categories',
          'transactions',
          'budgets',
          'recurringRules',
          'templates',
          'people',
          'groups',
          'sharedExpenses',
          'settlements',
          'settings',
        ]);
      });
  }
}

/** Stamps every row of a table with the current record schema version. */
async function stampSchemaVersion(tx: DexieTransaction, tables: readonly string[]): Promise<void> {
  for (const name of tables) {
    await tx
      .table<{ schemaVersion: number }>(name)
      .toCollection()
      .modify((record) => {
        record.schemaVersion = CURRENT_SCHEMA_VERSION;
      });
  }
}
