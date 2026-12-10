import { afterEach, describe, expect, it } from 'vitest';
import { statementSchema } from '@/core/domain';
import {
  DEFAULT_CASH_ACCOUNT_ID,
  defaultCategoryId,
  presetSplit,
  statementSnapshot,
  type SpendingItem,
} from '@/core/services';
import { createTestServices, t } from '../helpers/services';

const FOOD = defaultCategoryId('food');
const TRAVEL = defaultCategoryId('travel');

function item(overrides: Partial<SpendingItem> & Pick<SpendingItem, 'id' | 'date'>): SpendingItem {
  return {
    kind: 'expense',
    source: 'transaction',
    amount: 100,
    currency: 'INR',
    categoryId: FOOD,
    title: '',
    ...overrides,
  };
}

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

describe('statement snapshots', () => {
  it('keeps only the chosen currency and range, then orders and totals deterministically', () => {
    const snapshot = statementSnapshot(
      [
        item({ id: 'b', date: '2026-03-02', amount: 300, title: 'Tea' }),
        item({ id: 'a', date: '2026-03-02', amount: 200, title: 'Bus' }),
        item({ id: 'c', date: '2026-03-01', amount: 500, categoryId: TRAVEL, title: 'Train' }),
        item({
          id: 'd',
          date: '2026-03-03',
          kind: 'income',
          amount: 1000,
          categoryId: null,
          title: 'Salary',
        }),
        item({ id: 'e', date: '2026-02-28', amount: 999, title: 'Before' }),
        item({ id: 'f', date: '2026-03-05', amount: 999, currency: 'USD', title: 'Dollars' }),
        item({ id: 'g', date: '2026-03-06', amount: 0, title: 'Zero' }),
      ],
      { from: '2026-03-01', to: '2026-03-31', currency: 'INR' },
    );

    // Same day ties use the id, so the same input always produces the same order.
    expect(snapshot.lines.map((line) => line.title)).toEqual(['Train', 'Bus', 'Tea', 'Salary']);
    expect(snapshot.count).toBe(4);
    expect(snapshot.income).toBe(1000);
    expect(snapshot.expense).toBe(1000);
    // Equal totals fall back to the category id, largest total first.
    expect(snapshot.categories).toEqual([
      { categoryId: FOOD, amount: 500 },
      { categoryId: TRAVEL, amount: 500 },
    ]);
  });

  it('includes both range endpoints and bounds the stored description', () => {
    const longTitle = 'x'.repeat(700);
    const snapshot = statementSnapshot(
      [
        item({ id: 'a', date: '2026-03-01', amount: 100, title: longTitle }),
        item({ id: 'b', date: '2026-03-31', amount: 200 }),
      ],
      { from: '2026-03-01', to: '2026-03-31', currency: 'INR' },
    );
    expect(snapshot.count).toBe(2);
    expect(snapshot.expense).toBe(300);
    expect(snapshot.lines[0]?.title).toHaveLength(500);
    // Missing notes are stored as an empty string, never undefined.
    expect(snapshot.lines[1]?.title).toBe('');
  });
});

describe('statements service', () => {
  it('rejects invalid ranges, currencies and blank titles', async () => {
    const { services } = await fixture();
    const base = { title: 'March', from: '2026-03-01', to: '2026-03-31', currency: 'INR' } as const;
    await expect(
      services.statements.create({ ...base, from: '2026-03-31', to: '2026-03-01', mode: 'share' }),
    ).rejects.toMatchObject({ code: 'invalidDate' });
    await expect(
      services.statements.create({ ...base, from: '2026-02-30', mode: 'share' }),
    ).rejects.toMatchObject({ code: 'invalidDate' });
    await expect(
      services.statements.create({ ...base, currency: 'inr', mode: 'share' }),
    ).rejects.toMatchObject({ code: 'invalidCurrency' });
    await expect(
      services.statements.create({ ...base, title: '   ', mode: 'share' }),
    ).rejects.toMatchObject({ code: 'nameRequired' });
  });

  it('snapshots my share of splits and does not change when the records do', async () => {
    const { services, tick } = await fixture();
    const me = await services.people.ensureSelf();
    const friend = await services.people.create({ name: 'Ravi', email: 'ravi@example.com' });
    const lunch = await services.transactions.create({
      type: 'expense',
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      amount: 45050,
      categoryId: FOOD,
      date: '2026-03-10',
      note: 'Lunch',
    });
    await services.transactions.create({
      type: 'income',
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      amount: 500000,
      categoryId: defaultCategoryId('salary'),
      date: '2026-03-01',
      note: 'Salary',
    });
    await services.sharedExpenses.create({
      date: '2026-03-12',
      description: 'Dinner',
      categoryId: FOOD,
      currency: 'INR',
      totalAmount: 120000,
      ...presetSplit(120000, [me.id, friend.id], { payerId: me.id, kind: 'equal' }),
    });

    const statement = await services.statements.create({
      title: 'March 2026',
      from: '2026-03-01',
      to: '2026-03-31',
      currency: 'INR',
      mode: 'share',
    });
    // Lint: the schema is what the repository stores, not a looser input shape.
    expect(statementSchema.parse(statement)).toEqual(statement);
    expect(statement.income).toBe(500000);
    expect(statement.expense).toBe(45050 + 60000);
    expect(statement.count).toBe(3);
    expect(statement.categories).toEqual([{ categoryId: FOOD, amount: 105050 }]);
    expect(statement.lines.map((line) => line.title)).toEqual(['Salary', 'Lunch', 'Dinner']);
    expect(statement.generatedAt).toBe(statement.createdAt);

    // Editing or deleting the underlying records leaves the saved snapshot untouched.
    tick();
    await services.transactions.remove(lunch.id);
    const stored = await services.repos.statements.get(statement.id);
    expect(stored).toEqual(statement);
    expect((await services.repos.statements.list({ includeDeleted: true }))[0]?.lines).toEqual(
      statement.lines,
    );
  });

  it('counts cash paid from accounts in cash mode and orders by date', async () => {
    const { services } = await fixture();
    const me = await services.people.ensureSelf();
    const friend = await services.people.create({ name: 'Priya', email: 'priya@example.com' });
    await services.sharedExpenses.create({
      date: '2026-03-12',
      description: 'Tickets',
      currency: 'INR',
      totalAmount: 90000,
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      ...presetSplit(90000, [me.id, friend.id], { payerId: me.id, kind: 'equal' }),
    });
    const statement = await services.statements.create({
      title: 'March cash',
      from: '2026-03-01',
      to: '2026-03-31',
      currency: 'INR',
      mode: 'cash',
    });
    expect(statement.mode).toBe('cash');
    expect(statement.expense).toBe(90000);
    expect(statement.count).toBe(1);
    expect(statement.lines[0]).toMatchObject({ title: 'Tickets', kind: 'expense', amount: 90000 });
  });

  it('soft-deletes and restores an archive entry, and reports missing ids', async () => {
    const { services, tick } = await fixture();
    const statement = await services.statements.create({
      title: 'March',
      from: '2026-03-01',
      to: '2026-03-31',
      currency: 'INR',
      mode: 'share',
    });
    tick();
    const receipt = await services.statements.remove(statement.id);
    expect(receipt.items).toEqual([{ entity: 'statements', id: statement.id }]);
    expect(await services.repos.statements.list()).toHaveLength(0);
    const tombstone = await services.repos.statements.get(statement.id);
    expect(tombstone?.deletedAt).not.toBeNull();

    await services.undo(receipt);
    const restored = await services.repos.statements.get(statement.id);
    expect(restored?.deletedAt).toBeNull();
    expect(await services.repos.statements.list()).toHaveLength(1);
    await expect(services.statements.remove(crypto.randomUUID())).rejects.toMatchObject({
      code: 'notFound',
    });
  });

  it('creates one statement per completed month, skips empty months and keeps deletions', async () => {
    const { services, tick } = await fixture();
    await services.transactions.create({
      type: 'expense',
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      amount: 5000,
      categoryId: FOOD,
      date: '2026-02-10',
      note: 'Lunch',
    });
    const months = [
      { month: '2026-02', title: 'February 2026' },
      { month: '2026-01', title: 'January 2026' },
    ] as const;

    const created = await services.statements.createMonthly({
      months,
      currency: 'INR',
      mode: 'share',
    });
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      title: 'February 2026',
      from: '2026-02-01',
      to: '2026-02-28',
      mode: 'share',
      count: 1,
      expense: 5000,
    });
    // Running again changes nothing, including after the user deletes the saved month.
    await expect(
      services.statements.createMonthly({ months, currency: 'INR', mode: 'share' }),
    ).resolves.toEqual([]);
    tick();
    await services.statements.remove(created[0]!.id);
    await expect(
      services.statements.createMonthly({ months, currency: 'INR', mode: 'share' }),
    ).resolves.toEqual([]);

    // A different report mode is a separate snapshot, so both can be kept.
    const cash = await services.statements.createMonthly({
      months,
      currency: 'INR',
      mode: 'cash',
    });
    expect(cash).toHaveLength(1);
    expect(await services.repos.statements.list({ includeDeleted: true })).toHaveLength(2);
  });

  it('keeps statements through a backup round-trip', async () => {
    const { services } = await fixture();
    await services.transactions.create({
      type: 'expense',
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      amount: 12345,
      categoryId: FOOD,
      date: '2026-03-10',
      note: 'Groceries',
    });
    const statement = await services.statements.create({
      title: 'March',
      from: '2026-03-01',
      to: '2026-03-31',
      currency: 'INR',
      mode: 'share',
    });
    const file = await services.backup.export({ appVersion: '0.1.0' });
    const document = await services.backup.inspect(file.bytes);
    expect(document.data.statements).toEqual([statement]);

    const target = await fixture();
    await target.services.backup.restore(document, 'replace');
    expect(await target.services.repos.statements.list()).toEqual([statement]);
  });
});
