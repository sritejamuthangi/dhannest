// eslint-disable-next-line no-restricted-imports -- migration test needs the previous schema
import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { CURRENT_SCHEMA_VERSION } from '@/core/domain';
import { DhanNestDB } from '@/infrastructure/storage-local';

const databases: string[] = [];

afterEach(async () => {
  for (const name of databases.splice(0)) await Dexie.delete(name);
});

const ACCOUNT_ID = '00000000-0000-4000-8000-000000000001';
const PERSON_ID = '00000000-0000-4000-8000-000000000002';
const TIMESTAMP = '2026-03-15T10:00:00.000Z';

describe('IndexedDB migrations', () => {
  it('stamps old records with the current schema and adds an empty phone to people', async () => {
    const name = `migration-${crypto.randomUUID()}`;
    databases.push(name);

    // A database created by the previous app version (record schema 1, no phone field).
    const legacy = new Dexie(name);
    legacy.version(2).stores({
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
      syncOutbox: 'opId, hlc',
      syncClocks: 'key',
      syncConflicts: 'id',
    });
    await legacy.open();
    await legacy.table('accounts').put({
      id: ACCOUNT_ID,
      createdAt: TIMESTAMP,
      updatedAt: TIMESTAMP,
      deletedAt: null,
      schemaVersion: 1,
      name: 'Cash',
    });
    await legacy.table('people').put({
      id: PERSON_ID,
      createdAt: TIMESTAMP,
      updatedAt: TIMESTAMP,
      deletedAt: null,
      schemaVersion: 1,
      name: 'Ravi',
      note: '',
      avatarColor: 'violet',
      isSelf: false,
      email: null,
    });
    await legacy.table('budgets').put({
      id: ACCOUNT_ID,
      createdAt: TIMESTAMP,
      updatedAt: TIMESTAMP,
      deletedAt: TIMESTAMP,
      schemaVersion: 1,
      period: 'monthly',
      startMonth: '2026-01',
      endMonth: '2026-06',
      categoryId: null,
      amount: 10000,
      currency: 'INR',
      alertPercent: 80,
    });
    legacy.close();

    const db = new DhanNestDB(name);
    await db.open();
    expect((await db.accounts.get(ACCOUNT_ID))?.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    const person = await db.people.get(PERSON_ID);
    expect(person?.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(person?.phone).toBeNull();
    expect(await db.budgets.get(ACCOUNT_ID)).toMatchObject({
      schemaVersion: CURRENT_SCHEMA_VERSION,
      period: 'monthly',
      startMonth: '2026-01',
      endMonth: '2026-06',
      startDate: null,
      endDate: null,
      deletedAt: TIMESTAMP,
      amount: 10000,
    });
    // Schema 4 adds the statements archive; old databases start with it empty.
    expect(await db.statements.count()).toBe(0);
    db.close();
  });
});
