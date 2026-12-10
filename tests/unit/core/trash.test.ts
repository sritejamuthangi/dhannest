import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_CASH_ACCOUNT_ID, defaultCategoryId, presetSplit } from '@/core/services';
import { createTestServices, t } from '../helpers/services';

const fixtures: ReturnType<typeof createTestServices>[] = [];
async function fixture() {
  const fixture = createTestServices();
  fixtures.push(fixture);
  await fixture.services.onboarding.complete({
    locale: 'en',
    currency: 'INR',
    selfName: 'Me',
    sampleData: false,
    translate: t,
    today: '2026-03-15',
  });
  return fixture;
}
afterEach(async () => {
  for (const { db } of fixtures.splice(0)) await db.delete();
});

describe('recently deleted records', () => {
  it('lists tombstones with their deletion time and restores them', async () => {
    const { services, tick } = await fixture();
    const transaction = await services.transactions.create({
      type: 'expense',
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      amount: 4200,
      categoryId: defaultCategoryId('food'),
      date: '2026-03-10',
      note: 'Coffee',
    });
    tick();
    await services.transactions.remove(transaction.id);

    const trashed = await services.trash.list();
    expect(trashed).toContainEqual({
      entity: 'transactions',
      record: expect.objectContaining({ id: transaction.id, deletedAt: expect.any(String) }),
    });

    await services.trash.restore('transactions', transaction.id);
    expect((await services.repos.transactions.get(transaction.id))?.deletedAt).toBeNull();
    expect((await services.trash.list()).some((item) => item.record.id === transaction.id)).toBe(
      false,
    );
  });

  it('restores the linked cash entry together with a shared expense', async () => {
    const { services } = await fixture();
    const me = await services.people.ensureSelf();
    const friend = await services.people.create({ name: 'Ravi', email: 'ravi@example.com' });
    const expense = await services.sharedExpenses.create({
      date: '2026-03-10',
      description: 'Dinner',
      currency: 'INR',
      totalAmount: 100000,
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      ...presetSplit(100000, [me.id, friend.id], { payerId: me.id, kind: 'equal' }),
    });
    const [linked] = await services.repos.transactions.findBySharedExpense(expense.id);
    expect(linked).toBeDefined();

    await services.sharedExpenses.remove(expense.id);
    expect((await services.repos.transactions.get(linked!.id))?.deletedAt).not.toBeNull();

    await services.trash.restore('sharedExpenses', expense.id);
    expect((await services.repos.sharedExpenses.get(expense.id))?.deletedAt).toBeNull();
    expect((await services.repos.transactions.get(linked!.id))?.deletedAt).toBeNull();
  });

  it('purges only tombstones older than the retention window', async () => {
    const { services } = await fixture();
    const transaction = await services.transactions.create({
      type: 'expense',
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      amount: 4200,
      categoryId: defaultCategoryId('food'),
      date: '2026-03-10',
      note: 'Coffee',
    });
    await services.transactions.remove(transaction.id);

    // Still inside 30 days: kept.
    await expect(services.trash.purgeExpired(new Date('2026-04-10T10:00:00.000Z'))).resolves.toBe(
      0,
    );
    // Past 30 days: permanently removed.
    await expect(services.trash.purgeExpired(new Date('2026-04-15T10:00:00.000Z'))).resolves.toBe(
      1,
    );
    expect(await services.repos.transactions.get(transaction.id)).toBeUndefined();
    expect(await services.trash.list()).toEqual([]);
  });
});
