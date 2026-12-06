import { describe, expect, it } from 'vitest';
import { activityEntrySchema, cryptoIdGenerator, newBase } from '@/core/domain';
import { MAX_ACTIVITY_ENTRIES } from '@/core/repositories';
import { DEFAULT_CASH_ACCOUNT_ID, defaultCategoryId } from '@/core/services';
import { createDexieActivityStore } from '@/infrastructure/storage-local';
import { createTestServices, t } from '../helpers/services';

async function onboard(
  services: ReturnType<typeof createTestServices>['services'],
  sampleData = false,
) {
  await services.onboarding.complete({
    locale: 'en',
    currency: 'INR',
    selfName: 'Me',
    sampleData,
    translate: t,
    today: '2026-03-15',
  });
}

describe('activity history', () => {
  it('records transaction creates, edits, deletes and undos with snapshots and times', async () => {
    const { services, tick } = createTestServices('2026-03-15T10:00:00.000Z');
    await onboard(services);

    const tx = await services.transactions.create({
      type: 'expense',
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      amount: 45050,
      categoryId: defaultCategoryId('food'),
      date: '2026-03-10',
      note: 'Lunch',
    });
    tick(60_000);
    await services.transactions.update(tx.id, {
      type: 'expense',
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      amount: 50000,
      categoryId: defaultCategoryId('food'),
      date: '2026-03-10',
      note: 'Lunch with Ravi',
    });
    tick(60_000);
    const receipt = await services.transactions.remove(tx.id);
    tick(60_000);
    await services.undo(receipt);

    const entries = await services.activity.list();
    expect(entries.map((entry) => entry.action)).toEqual([
      'restored',
      'deleted',
      'updated',
      'created',
    ]);
    expect(entries[0]?.createdAt).toBe('2026-03-15T10:03:00.000Z');
    expect(entries[3]).toMatchObject({
      entity: 'transactions',
      entityId: tx.id,
      title: 'Lunch',
      amount: 45050,
      currency: 'INR',
      date: '2026-03-10',
      categoryId: defaultCategoryId('food'),
      transactionType: 'expense',
    });
    expect(entries[2]).toMatchObject({ title: 'Lunch with Ravi', amount: 50000 });
    expect(entries[1]).toMatchObject({ title: 'Lunch with Ravi', amount: 50000 });
  });

  it('records shared expenses and settlements with people and group context', async () => {
    const { services } = createTestServices();
    await onboard(services);
    const me = await services.people.ensureSelf();
    const ravi = await services.people.create({ name: 'Ravi', email: 'ravi@example.com' });
    const group = await services.people.createGroup({
      name: 'Trip',
      memberIds: [ravi.id],
      currency: 'INR',
    });

    const expense = await services.sharedExpenses.create({
      groupId: group.id,
      date: '2026-03-10',
      description: 'Dinner',
      currency: 'INR',
      totalAmount: 120000,
      payers: [{ personId: me.id, paidAmount: 120000 }],
      splitMode: 'equal',
      splitInputs: [
        { personId: me.id, value: 1 },
        { personId: ravi.id, value: 1 },
      ],
      accountId: DEFAULT_CASH_ACCOUNT_ID,
    });
    const settlement = await services.sharedExpenses.createSettlement({
      fromPersonId: ravi.id,
      toPersonId: me.id,
      amount: 60000,
      currency: 'INR',
      date: '2026-03-11',
      note: 'Settle up',
      groupId: group.id,
      accountId: DEFAULT_CASH_ACCOUNT_ID,
    });

    const entries = await services.activity.list();
    expect(entries.map((entry) => entry.entity)).toEqual(['settlements', 'sharedExpenses']);
    expect(entries[1]).toMatchObject({
      action: 'created',
      entity: 'sharedExpenses',
      entityId: expense.id,
      title: 'Dinner',
      amount: 120000,
      currency: 'INR',
      groupId: group.id,
    });
    expect([...(entries[1]?.personIds ?? [])].sort()).toEqual([me.id, ravi.id].sort());
    expect(entries[0]).toMatchObject({
      action: 'created',
      entity: 'settlements',
      entityId: settlement.id,
      title: 'Settle up',
      amount: 60000,
      groupId: group.id,
    });
    expect([...(entries[0]?.personIds ?? [])].sort()).toEqual([me.id, ravi.id].sort());

    // Linked cash transactions belong to the expense/settlement, not to the feed.
    expect(await services.activity.list({ entities: ['transactions'] })).toHaveLength(0);

    // Deleting the group records each removed expense and settlement.
    await services.people.removeGroup(group.id);
    const afterDelete = await services.activity.list();
    expect(afterDelete).toHaveLength(4);
    expect(afterDelete.filter((entry) => entry.action === 'deleted')).toHaveLength(2);
  });

  it('clears the history without touching financial records', async () => {
    const { services } = createTestServices();
    await onboard(services);
    await services.transactions.create({
      type: 'expense',
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      amount: 100,
      date: '2026-03-10',
    });
    expect(await services.activity.list()).toHaveLength(1);

    await services.activity.clear();
    expect(await services.activity.list()).toHaveLength(0);
    expect(await services.repos.transactions.list()).toHaveLength(1);
  });

  it('keeps sample data out of the history', async () => {
    const { services } = createTestServices();
    await onboard(services, true);
    expect(await services.repos.transactions.list()).not.toHaveLength(0);
    expect(await services.activity.list()).toHaveLength(0);
  });

  it('caps the history at the newest entries', async () => {
    const { db } = createTestServices();
    const start = Date.parse('2026-03-15T10:00:00.000Z');
    const rows = Array.from({ length: MAX_ACTIVITY_ENTRIES + 3 }, (_, index) =>
      activityEntrySchema.parse({
        ...newBase(cryptoIdGenerator.newId(), new Date(start + index * 1000)),
        seq: index + 1,
        action: 'created',
        entity: 'transactions',
        entityId: cryptoIdGenerator.newId(),
        title: `Entry ${index}`,
        amount: index,
        currency: 'INR',
        date: '2026-03-15',
        categoryId: null,
        transactionType: 'expense',
        groupId: null,
        personIds: [],
      }),
    );
    await db.activity.bulkPut(rows);

    const store = createDexieActivityStore(db);
    await store.append(
      activityEntrySchema.parse({
        ...newBase(cryptoIdGenerator.newId(), new Date(start + rows.length * 1000)),
        seq: 0,
        action: 'created',
        entity: 'transactions',
        entityId: cryptoIdGenerator.newId(),
        title: 'Newest',
        amount: 0,
        currency: 'INR',
        date: '2026-03-15',
        categoryId: null,
        transactionType: 'expense',
        groupId: null,
        personIds: [],
      }),
    );

    const remaining = await store.list({ limit: MAX_ACTIVITY_ENTRIES + 10 });
    expect(remaining).toHaveLength(MAX_ACTIVITY_ENTRIES);
    expect(remaining[0]?.title).toBe('Newest');
    expect(remaining.at(-1)?.title).toBe('Entry 4');
  });
});
