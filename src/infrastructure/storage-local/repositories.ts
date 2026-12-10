import type { Table } from 'dexie';
import {
  SETTINGS_ID,
  type AppSettings,
  type BaseEntity,
  type EntityName,
  type IsoDate,
  type Settlement,
  type SharedExpense,
  type Transaction,
} from '@/core/domain';
import type {
  EntityRepository,
  ListOptions,
  Repositories,
  SettingsRepository,
  SettlementRepository,
  SharedExpenseRepository,
  TransactionRepository,
} from '@/core/repositories';
import type { DhanNestDB } from './db';

const alive = <T extends BaseEntity>(row: T) => row.deletedAt === null;

export class DexieEntityRepository<T extends BaseEntity> implements EntityRepository<T> {
  constructor(
    readonly entity: EntityName,
    protected readonly table: Table<T, string>,
  ) {}

  get(id: string): Promise<T | undefined> {
    return this.table.get(id);
  }

  async getMany(ids: readonly string[]): Promise<T[]> {
    if (ids.length === 0) return [];
    const rows = await this.table.bulkGet([...ids]);
    return rows.filter((row): row is T => row !== undefined);
  }

  async list(options?: ListOptions): Promise<T[]> {
    const rows = await this.table.toArray();
    return options?.includeDeleted ? rows : rows.filter(alive);
  }

  async put(entity: T): Promise<void> {
    await this.table.put(entity);
  }

  async bulkPut(entities: readonly T[]): Promise<void> {
    if (entities.length) await this.table.bulkPut([...entities]);
  }

  softDelete(id: string, at: string): Promise<boolean> {
    return this.table.db.transaction('rw', this.table, async () => {
      const current = await this.table.get(id);
      if (!current || current.deletedAt) return false;
      await this.table.put({ ...current, deletedAt: at, updatedAt: at });
      return true;
    });
  }

  restore(id: string, at: string): Promise<boolean> {
    return this.table.db.transaction('rw', this.table, async () => {
      const current = await this.table.get(id);
      if (!current || !current.deletedAt) return false;
      await this.table.put({ ...current, deletedAt: null, updatedAt: at });
      return true;
    });
  }

  async hardDelete(ids: readonly string[]): Promise<void> {
    if (ids.length) await this.table.bulkDelete([...ids]);
  }

  purgeDeleted(deletedBefore?: string): Promise<number> {
    const tombstones = deletedBefore
      ? this.table.where('deletedAt').below(deletedBefore)
      : this.table.where('deletedAt').above('');
    return tombstones.delete();
  }

  count(options?: ListOptions): Promise<number> {
    return options?.includeDeleted ? this.table.count() : this.table.filter(alive).count();
  }

  async clear(): Promise<void> {
    await this.table.clear();
  }
}

class DexieTransactionRepository
  extends DexieEntityRepository<Transaction>
  implements TransactionRepository
{
  async listBetween(from: IsoDate, to: IsoDate): Promise<Transaction[]> {
    const rows = await this.table.where('date').between(from, to, true, true).toArray();
    return rows.filter(alive);
  }

  async listByAccount(accountId: string): Promise<Transaction[]> {
    const [source, destination] = await Promise.all([
      this.table.where('accountId').equals(accountId).toArray(),
      this.table.where('toAccountId').equals(accountId).toArray(),
    ]);
    const byId = new Map<string, Transaction>();
    for (const row of [...source, ...destination]) if (alive(row)) byId.set(row.id, row);
    return [...byId.values()];
  }

  private async byIndex(
    index: string,
    value: string,
    options?: ListOptions,
  ): Promise<Transaction[]> {
    const rows = await this.table.where(index).equals(value).toArray();
    return options?.includeDeleted ? rows : rows.filter(alive);
  }

  findBySharedExpense(sharedExpenseId: string, options?: ListOptions) {
    return this.byIndex('sharedExpenseId', sharedExpenseId, options);
  }

  findBySettlement(settlementId: string, options?: ListOptions) {
    return this.byIndex('settlementId', settlementId, options);
  }

  findByRecurringRule(ruleId: string, options?: ListOptions) {
    return this.byIndex('recurringRuleId', ruleId, options);
  }
}

class DexieSharedExpenseRepository
  extends DexieEntityRepository<SharedExpense>
  implements SharedExpenseRepository
{
  async listByGroup(groupId: string, options?: ListOptions): Promise<SharedExpense[]> {
    const rows = await this.table.where('groupId').equals(groupId).toArray();
    return options?.includeDeleted ? rows : rows.filter(alive);
  }
}

class DexieSettlementRepository
  extends DexieEntityRepository<Settlement>
  implements SettlementRepository
{
  async listByGroup(groupId: string, options?: ListOptions): Promise<Settlement[]> {
    const rows = await this.table.where('groupId').equals(groupId).toArray();
    return options?.includeDeleted ? rows : rows.filter(alive);
  }
}

class DexieSettingsRepository implements SettingsRepository {
  constructor(private readonly table: Table<AppSettings, string>) {}

  get(): Promise<AppSettings | undefined> {
    return this.table.get(SETTINGS_ID);
  }

  async put(settings: AppSettings): Promise<void> {
    await this.table.put({ ...settings, id: SETTINGS_ID });
  }

  async clear(): Promise<void> {
    await this.table.clear();
  }
}

export function createDexieRepositories(db: DhanNestDB): Repositories {
  return {
    accounts: new DexieEntityRepository('accounts', db.accounts),
    categories: new DexieEntityRepository('categories', db.categories),
    transactions: new DexieTransactionRepository('transactions', db.transactions),
    budgets: new DexieEntityRepository('budgets', db.budgets),
    recurringRules: new DexieEntityRepository('recurringRules', db.recurringRules),
    templates: new DexieEntityRepository('templates', db.templates),
    people: new DexieEntityRepository('people', db.people),
    groups: new DexieEntityRepository('groups', db.groups),
    sharedExpenses: new DexieSharedExpenseRepository('sharedExpenses', db.sharedExpenses),
    settlements: new DexieSettlementRepository('settlements', db.settlements),
    statements: new DexieEntityRepository('statements', db.statements),
    settings: new DexieSettingsRepository(db.settings),
  };
}
