import { describe, expect, it } from 'vitest';
import { CURRENT_SCHEMA_VERSION, DomainError, newBase, accountSchema } from '@/core/domain';
import {
  balanceWithPerson,
  budgetsForDate,
  buildSpendingItems,
  categoryBreakdown,
  computeAccountBalances,
  DEFAULT_CASH_ACCOUNT_ID,
  defaultCategoryId,
  filterTransactions,
  monthlyTrend,
  occurrencesBetween,
  presetSplit,
  selfIdsOf,
  summarize,
  transactionsToCsv,
} from '@/core/services';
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

describe('onboarding', () => {
  it('creates settings, me, default categories and a cash account (idempotent)', async () => {
    const { services, db } = createTestServices();
    await onboard(services);
    await onboard(services);
    const settings = await services.settings.get();
    expect(settings.onboardingCompleted).toBe(true);
    expect(settings.primaryCurrency).toBe('INR');
    expect((await db.people.toArray()).filter((person) => person.isSelf)).toHaveLength(1);
    const categories = await db.categories.toArray();
    expect(categories.find((category) => category.id === defaultCategoryId('food'))?.nameKey).toBe(
      'food',
    );
    expect(new Set(categories.map((category) => category.id)).size).toBe(categories.length);
    const cash = await db.accounts.get(DEFAULT_CASH_ACCOUNT_ID);
    expect(cash?.nameKey).toBe('cash');
  });
});

describe('friends', () => {
  it('requires a phone number or email and prevents duplicates after normalization', async () => {
    const { services } = createTestServices();
    await onboard(services);
    await expect(services.people.create({ name: 'Ravi' })).rejects.toMatchObject({
      code: 'contactRequired',
    });
    const ravi = await services.people.create({
      name: 'Ravi',
      phone: '09876-54321',
      email: 'Ravi@Example.com',
    });
    expect(ravi.phone).toBe('987654321');
    expect(ravi.email).toBe('ravi@example.com');
    await expect(
      services.people.create({ name: 'Ravi again', email: 'ravi@EXAMPLE.com' }),
    ).rejects.toMatchObject({ code: 'duplicateEmail' });
    await expect(
      services.people.create({ name: 'Ravi again', phone: '0987654321' }),
    ).rejects.toMatchObject({ code: 'duplicatePhone' });
    await expect(
      services.people.create({ name: 'Ravi again', email: 'not-an-email' }),
    ).rejects.toMatchObject({ code: 'validation' });

    const priya = await services.people.create({ name: 'Priya', email: 'priya@example.com' });
    await services.people.remove(ravi.id);
    await expect(
      services.people.create({ name: 'Ravi again', email: 'ravi@example.com' }),
    ).resolves.toMatchObject({ name: 'Ravi again' });
    await expect(
      services.people.update(priya.id, { phone: null, email: null }),
    ).rejects.toMatchObject({ code: 'contactRequired' });
  });

  it('keeps "me" contact-free and stamps records with the current schema', async () => {
    const { services } = createTestServices();
    await onboard(services);
    const me = await services.people.ensureSelf();
    expect(me.phone).toBeNull();
    expect(me.email).toBeNull();
    expect(me.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
  });
});

describe('accounts and transactions', () => {
  it('keeps balances in integer minor units and validates input', async () => {
    const { services, db } = createTestServices();
    await onboard(services);
    const bank = await services.accounts.create({
      name: 'Bank',
      type: 'bank',
      currency: 'INR',
      openingBalance: 100000,
    });
    await services.transactions.create({
      type: 'expense',
      accountId: bank.id,
      amount: 45050,
      categoryId: defaultCategoryId('food'),
      date: '2026-03-10',
      note: 'Lunch',
    });
    await services.transactions.create({
      type: 'income',
      accountId: bank.id,
      amount: 500000,
      categoryId: defaultCategoryId('salary'),
      date: '2026-03-01',
    });
    await services.transactions.create({
      type: 'transfer',
      accountId: bank.id,
      toAccountId: DEFAULT_CASH_ACCOUNT_ID,
      amount: 20000,
      date: '2026-03-11',
    });
    const balances = computeAccountBalances(
      await db.accounts.toArray(),
      await db.transactions.toArray(),
    );
    expect(balances.get(bank.id)).toBe(100000 - 45050 + 500000 - 20000);
    expect(balances.get(DEFAULT_CASH_ACCOUNT_ID)).toBe(20000);
    expect((await services.settings.get()).lastAccountId).toBe(bank.id);

    await expect(
      services.transactions.create({
        type: 'expense',
        accountId: bank.id,
        amount: 10.5,
        date: '2026-03-10',
      }),
    ).rejects.toMatchObject({ code: 'invalidAmount' });
    await expect(
      services.transactions.create({
        type: 'expense',
        accountId: bank.id,
        amount: 100,
        categoryId: defaultCategoryId('salary'),
        date: '2026-03-10',
      }),
    ).rejects.toMatchObject({ code: 'categoryKindMismatch' });
    await expect(
      services.transactions.create({
        type: 'transfer',
        accountId: bank.id,
        toAccountId: bank.id,
        amount: 100,
        date: '2026-03-10',
      }),
    ).rejects.toMatchObject({ code: 'transferSameAccount' });
  });

  it('requires a received amount for cross-currency transfers', async () => {
    const { services } = createTestServices();
    await onboard(services);
    const usd = await services.accounts.create({ name: 'USD card', type: 'card', currency: 'USD' });
    await expect(
      services.transactions.create({
        type: 'transfer',
        accountId: DEFAULT_CASH_ACCOUNT_ID,
        toAccountId: usd.id,
        amount: 830000,
        date: '2026-03-10',
      }),
    ).rejects.toMatchObject({ code: 'transferAmountRequired' });
    const tx = await services.transactions.create({
      type: 'transfer',
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      toAccountId: usd.id,
      amount: 830000,
      toAmount: 10000,
      date: '2026-03-10',
    });
    expect(tx.toAmount).toBe(10000);
    await expect(services.accounts.update(usd.id, { currency: 'EUR' })).rejects.toMatchObject({
      code: 'currencyLocked',
    });
  });

  it('soft-deletes with undo, and purges permanently', async () => {
    const { services, db } = createTestServices();
    await onboard(services);
    const tx = await services.transactions.create({
      type: 'expense',
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      amount: 100,
      date: '2026-03-10',
    });
    const receipt = await services.transactions.remove(tx.id);
    expect((await db.transactions.get(tx.id))?.deletedAt).not.toBeNull();
    expect(await services.repos.transactions.list()).toHaveLength(0);
    await services.undo(receipt);
    expect((await db.transactions.get(tx.id))?.deletedAt).toBeNull();
    await services.transactions.remove(tx.id);
    expect(await services.repos.transactions.purgeDeleted()).toBe(1);
    expect(await db.transactions.get(tx.id)).toBeUndefined();
  });

  it('keeps deleted people that shared history still references when purging', async () => {
    const { services } = createTestServices();
    await onboard(services);
    const me = await services.people.ensureSelf();
    const friend = await services.people.create({ name: 'Ravi', email: 'ravi@example.com' });
    const loner = await services.people.create({ name: 'Loner', email: 'loner@example.com' });
    await services.sharedExpenses.create({
      date: '2026-03-10',
      description: 'Dinner',
      currency: 'INR',
      totalAmount: 10000,
      ...presetSplit(10000, [me.id, friend.id], { payerId: me.id, kind: 'equal' }),
    });

    await services.people.remove(loner.id);
    await services.people.remove(friend.id);
    expect(await services.maintenance.purgeDeleted()).toBe(1);
    expect(await services.repos.people.get(loner.id)).toBeUndefined();
    // The shared expense is still alive, so its deleted participant must survive. Otherwise the
    // backup would carry a dangling person reference and no longer import.
    expect((await services.repos.people.get(friend.id))?.deletedAt).not.toBeNull();
    const file = await services.backup.export({ appVersion: '0.1.0' });
    await expect(services.backup.inspect(file.bytes)).resolves.toMatchObject({
      data: { people: expect.arrayContaining([expect.objectContaining({ id: friend.id })]) },
    });
  });

  it('deleting an account cascades to its transactions and undo restores them', async () => {
    const { services } = createTestServices();
    await onboard(services);
    const bank = await services.accounts.create({ name: 'Bank', type: 'bank', currency: 'INR' });
    await services.transactions.create({
      type: 'expense',
      accountId: bank.id,
      amount: 100,
      date: '2026-03-10',
    });
    await services.transactions.create({
      type: 'transfer',
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      toAccountId: bank.id,
      amount: 300,
      date: '2026-03-10',
    });
    const receipt = await services.accounts.remove(bank.id);
    expect(receipt.items.map((item) => item.entity).sort()).toEqual([
      'accounts',
      'transactions',
      'transactions',
    ]);
    expect(await services.repos.transactions.list()).toHaveLength(0);
    await services.undo(receipt);
    expect(await services.repos.transactions.list()).toHaveLength(2);
  });

  it('rolls back atomically when a unit of work fails', async () => {
    const { services, db } = createTestServices();
    await expect(
      services.ctx.uow.run(async () => {
        await services.repos.accounts.put(
          accountSchema.parse({
            ...newBase('00000000-0000-4000-8000-0000000000aa', new Date()),
            name: 'Temp',
            nameKey: null,
            type: 'cash',
            currency: 'INR',
            openingBalance: 0,
            color: 'emerald',
            icon: 'wallet',
            archived: false,
            sortOrder: 0,
            note: '',
          }),
        );
        throw new DomainError('validation');
      }),
    ).rejects.toBeInstanceOf(DomainError);
    expect(await db.accounts.count()).toBe(0);
  });

  it('filters and searches transactions', async () => {
    const { services, db } = createTestServices();
    await onboard(services);
    await services.transactions.create({
      type: 'expense',
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      amount: 45000,
      categoryId: defaultCategoryId('food'),
      date: '2026-03-10',
      note: 'Lunch with Ravi',
      tags: ['work', '#Work', ' team '],
    });
    await services.transactions.create({
      type: 'expense',
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      amount: 12000,
      categoryId: defaultCategoryId('transport'),
      date: '2026-03-12',
      note: 'Cab',
    });
    const all = await db.transactions.toArray();
    expect(all.find((tx) => tx.note === 'Lunch with Ravi')?.tags).toEqual(['work', 'team']);
    expect(filterTransactions(all, { query: 'ravi' }).map((tx) => tx.note)).toEqual([
      'Lunch with Ravi',
    ]);
    expect(filterTransactions(all, { query: '450' })).toHaveLength(1);
    expect(filterTransactions(all, { from: '2026-03-11' }).map((tx) => tx.note)).toEqual(['Cab']);
    expect(filterTransactions(all, { tags: ['WORK'] })).toHaveLength(1);
    expect(filterTransactions(all, {}).map((tx) => tx.note)).toEqual(['Cab', 'Lunch with Ravi']);
  });
});

describe('shared expenses, settlements and personal reports', () => {
  it('changes who paid without leaving duplicate cash entries and preserves deleted friends when editing history', async () => {
    const { services, tick } = createTestServices();
    await onboard(services);
    const me = await services.people.ensureSelf();
    const friend = await services.people.create({
      name: 'Priya',
      email: 'priya@example.com',
    });
    const ids = [me.id, friend.id];
    const input = {
      date: '2026-03-10',
      description: 'Tickets',
      currency: 'INR',
      totalAmount: 90000,
      accountId: DEFAULT_CASH_ACCOUNT_ID,
    };
    const expense = await services.sharedExpenses.create({
      ...input,
      ...presetSplit(90000, ids, { payerId: me.id, kind: 'full' }),
    });
    const [linked] = await services.repos.transactions.findBySharedExpense(expense.id);
    expect(linked?.amount).toBe(90000);
    tick();
    await services.sharedExpenses.update(expense.id, {
      ...input,
      ...presetSplit(90000, ids, { payerId: friend.id, kind: 'full' }),
    });
    expect(await services.repos.transactions.findBySharedExpense(expense.id)).toHaveLength(0);
    await services.people.remove(friend.id);
    tick();
    const updated = await services.sharedExpenses.update(expense.id, {
      ...input,
      ...presetSplit(90000, ids, { payerId: me.id, kind: 'equal' }),
    });
    expect(updated.createdAt).toBe(expense.createdAt);
    expect(updated.updatedAt).not.toBe(expense.updatedAt);
    const restored = await services.repos.transactions.findBySharedExpense(expense.id);
    expect(restored).toHaveLength(1);
    expect(restored[0]?.id).toBe(linked?.id);
    await expect(
      services.sharedExpenses.create({
        ...input,
        ...presetSplit(90000, ids, { payerId: me.id, kind: 'equal' }),
      }),
    ).rejects.toMatchObject({ code: 'notFound' });
  });

  it('links the cash I paid to my account and counts only my share in reports', async () => {
    const { services, db } = createTestServices();
    await onboard(services);
    const me = await services.people.ensureSelf();
    const ravi = await services.people.create({ name: 'Ravi', email: 'ravi@example.com' });

    const dinner = await services.sharedExpenses.create({
      date: '2026-03-10',
      description: 'Dinner',
      categoryId: defaultCategoryId('food'),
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
    const linked = await services.repos.transactions.findBySharedExpense(dinner.id);
    expect(linked).toHaveLength(1);
    expect(linked[0]?.amount).toBe(120000);

    const selfIds = selfIdsOf(await db.people.toArray());
    const share = buildSpendingItems(
      await db.transactions.toArray(),
      await db.sharedExpenses.toArray(),
      selfIds,
      'share',
    );
    const cash = buildSpendingItems(
      await db.transactions.toArray(),
      await db.sharedExpenses.toArray(),
      selfIds,
      'cash',
    );
    expect(summarize(share, 'INR', '2026-03-01', '2026-03-31').expense).toBe(60000);
    expect(summarize(cash, 'INR', '2026-03-01', '2026-03-31').expense).toBe(120000);

    // Editing recalculates the linked transaction and balances.
    await services.sharedExpenses.update(dinner.id, {
      date: '2026-03-10',
      description: 'Dinner',
      categoryId: defaultCategoryId('food'),
      currency: 'INR',
      totalAmount: 100000,
      payers: [{ personId: me.id, paidAmount: 100000 }],
      splitMode: 'equal',
      splitInputs: [
        { personId: me.id, value: 1 },
        { personId: ravi.id, value: 1 },
      ],
      accountId: DEFAULT_CASH_ACCOUNT_ID,
    });
    expect((await services.repos.transactions.findBySharedExpense(dinner.id))[0]?.amount).toBe(
      100000,
    );
    expect(
      balanceWithPerson(
        selfIds,
        ravi.id,
        await db.sharedExpenses.toArray(),
        await db.settlements.toArray(),
      ).get('INR'),
    ).toBe(50000);

    // Linked transactions cannot be edited directly.
    await expect(services.transactions.remove(linked[0]?.id ?? '')).rejects.toMatchObject({
      code: 'linkedToSharedExpense',
    });

    // Settle up into my account creates an income transaction.
    await services.sharedExpenses.createSettlement({
      fromPersonId: ravi.id,
      toPersonId: me.id,
      amount: 50000,
      currency: 'INR',
      date: '2026-03-12',
      accountId: DEFAULT_CASH_ACCOUNT_ID,
    });
    expect(
      balanceWithPerson(
        selfIds,
        ravi.id,
        await db.sharedExpenses.toArray(),
        await db.settlements.toArray(),
      ).size,
    ).toBe(0);
    const balances = computeAccountBalances(
      await db.accounts.toArray(),
      await db.transactions.toArray(),
    );
    expect(balances.get(DEFAULT_CASH_ACCOUNT_ID)).toBe(-100000 + 50000);

    // Deleting the expense removes its linked transaction (undoable).
    const receipt = await services.sharedExpenses.remove(dinner.id);
    expect(await services.repos.transactions.findBySharedExpense(dinner.id)).toHaveLength(0);
    await services.undo(receipt);
    expect(await services.repos.transactions.findBySharedExpense(dinner.id)).toHaveLength(1);
  });

  it('rejects paying from an account in another currency', async () => {
    const { services } = createTestServices();
    await onboard(services);
    const me = await services.people.ensureSelf();
    const friend = await services.people.create({ name: 'Ana', email: 'ana@example.com' });
    const usd = await services.accounts.create({ name: 'USD', type: 'bank', currency: 'USD' });
    await expect(
      services.sharedExpenses.create({
        date: '2026-03-10',
        description: 'Taxi',
        currency: 'INR',
        totalAmount: 1000,
        payers: [{ personId: me.id, paidAmount: 1000 }],
        splitMode: 'equal',
        splitInputs: [
          { personId: me.id, value: 1 },
          { personId: friend.id, value: 1 },
        ],
        accountId: usd.id,
      }),
    ).rejects.toMatchObject({ code: 'currencyMismatch' });
  });

  it('handles groups: multi-payer splits, group settle up and cascading delete with undo', async () => {
    const { services, db } = createTestServices();
    await onboard(services);
    const me = await services.people.ensureSelf();
    const ravi = await services.people.create({ name: 'Ravi', email: 'ravi@example.com' });
    const priya = await services.people.create({ name: 'Priya', email: 'priya@example.com' });
    const trip = await services.people.createGroup({
      name: 'Trip',
      memberIds: [ravi.id, priya.id],
      currency: 'INR',
    });
    expect(trip.memberIds).toEqual([me.id, ravi.id, priya.id]);

    // I paid 600 and Ravi paid 400 of a 1,000 bill split 50/30/20.
    const fuel = await services.sharedExpenses.create({
      groupId: trip.id,
      date: '2026-03-10',
      description: 'Fuel',
      currency: 'INR',
      totalAmount: 100000,
      payers: [
        { personId: me.id, paidAmount: 60000 },
        { personId: ravi.id, paidAmount: 40000 },
      ],
      splitMode: 'percent',
      splitInputs: [
        { personId: me.id, value: 5000 },
        { personId: ravi.id, value: 3000 },
        { personId: priya.id, value: 2000 },
      ],
      accountId: DEFAULT_CASH_ACCOUNT_ID,
    });
    expect(fuel.splits.map((split) => split.owedAmount)).toEqual([50000, 30000, 20000]);
    // Only what I paid is recorded in my account.
    expect((await services.repos.transactions.findBySharedExpense(fuel.id))[0]?.amount).toBe(60000);

    // Nets: me +100, Ravi +100, Priya −200 → Priya pays each of us 100.
    const selfIds = selfIdsOf(await db.people.toArray());
    const balanceOf = async (personId: string) =>
      balanceWithPerson(
        selfIds,
        personId,
        await db.sharedExpenses.toArray(),
        await db.settlements.toArray(),
      ).get('INR') ?? 0;
    expect(await balanceOf(priya.id)).toBe(10000);
    expect(await balanceOf(ravi.id)).toBe(0);

    await services.sharedExpenses.createSettlement({
      fromPersonId: priya.id,
      toPersonId: me.id,
      amount: 10000,
      currency: 'INR',
      date: '2026-03-11',
      groupId: trip.id,
      accountId: DEFAULT_CASH_ACCOUNT_ID,
    });
    expect(await balanceOf(priya.id)).toBe(0);
    expect(
      computeAccountBalances(await db.accounts.toArray(), await db.transactions.toArray()).get(
        DEFAULT_CASH_ACCOUNT_ID,
      ),
    ).toBe(-60000 + 10000);

    // Updating members keeps me in the group; a group needs at least one friend.
    await expect(services.people.updateGroup(trip.id, { memberIds: [me.id] })).rejects.toThrow(
      DomainError,
    );

    // Deleting the group removes its expenses, settlements and linked transactions — undoable.
    const receipt = await services.people.removeGroup(trip.id);
    expect(await services.repos.sharedExpenses.listByGroup(trip.id)).toHaveLength(0);
    expect(await services.repos.settlements.listByGroup(trip.id)).toHaveLength(0);
    expect((await services.repos.transactions.list()).length).toBe(0);
    await services.undo(receipt);
    expect(await services.repos.sharedExpenses.listByGroup(trip.id)).toHaveLength(1);
    expect(await services.repos.settlements.listByGroup(trip.id)).toHaveLength(1);
    expect((await services.repos.transactions.list()).length).toBe(2);
    expect(await balanceOf(priya.id)).toBe(0);
  });
});

describe('budgets, trends and CSV', () => {
  it('tracks budget progress with warnings and overspend', async () => {
    const { services, db } = createTestServices();
    await onboard(services);
    const food = defaultCategoryId('food');
    await services.budgets.create({
      categoryId: food,
      amount: 100000,
      currency: 'INR',
      startMonth: '2026-03',
    });
    await services.transactions.create({
      type: 'expense',
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      amount: 85000,
      categoryId: defaultCategoryId('groceries'),
      date: '2026-03-05',
    });
    const selfIds = selfIdsOf(await db.people.toArray());
    const items = () =>
      Promise.all([db.transactions.toArray(), db.sharedExpenses.toArray()]).then(([txs, exps]) =>
        buildSpendingItems(txs, exps, selfIds, 'share'),
      );
    let [progress] = budgetsForDate(
      await db.budgets.toArray(),
      '2026-03-15',
      await items(),
      await db.categories.toArray(),
    );
    expect(progress?.status).toBe('warning');
    expect(progress?.ratio).toBe(8500);
    await services.transactions.create({
      type: 'expense',
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      amount: 20000,
      categoryId: food,
      date: '2026-03-06',
    });
    [progress] = budgetsForDate(
      await db.budgets.toArray(),
      '2026-03-15',
      await items(),
      await db.categories.toArray(),
    );
    expect(progress?.status).toBe('over');
    expect(progress?.remaining).toBe(-5000);
    expect(
      budgetsForDate(
        await db.budgets.toArray(),
        '2026-02-15',
        await items(),
        await db.categories.toArray(),
      ),
    ).toHaveLength(0);
  });

  it('applies end months and overall budgets', async () => {
    const { services, db } = createTestServices();
    await onboard(services);
    await services.budgets.create({
      categoryId: null,
      amount: 50000,
      currency: 'INR',
      startMonth: '2026-01',
      endMonth: '2026-02',
    });
    await services.transactions.create({
      type: 'expense',
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      amount: 60000,
      date: '2026-02-10',
    });
    const selfIds = selfIdsOf(await db.people.toArray());
    const items = buildSpendingItems(
      await db.transactions.toArray(),
      await db.sharedExpenses.toArray(),
      selfIds,
      'share',
    );
    const february = budgetsForDate(
      await db.budgets.toArray(),
      '2026-02-15',
      items,
      await db.categories.toArray(),
    );
    expect(february[0]?.status).toBe('over');
    expect(february[0]?.spent).toBe(60000);
    expect(
      budgetsForDate(
        await db.budgets.toArray(),
        '2026-03-15',
        items,
        await db.categories.toArray(),
      ),
    ).toHaveLength(0);
  });

  it('builds category breakdowns with rollups and monthly trends', async () => {
    const { services, db } = createTestServices();
    await onboard(services);
    await services.transactions.create({
      type: 'expense',
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      amount: 3000,
      categoryId: defaultCategoryId('groceries'),
      date: '2026-03-05',
    });
    await services.transactions.create({
      type: 'expense',
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      amount: 1000,
      categoryId: defaultCategoryId('food'),
      date: '2026-03-06',
    });
    await services.transactions.create({
      type: 'expense',
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      amount: 4000,
      categoryId: defaultCategoryId('transport'),
      date: '2026-02-06',
    });
    const items = buildSpendingItems(await db.transactions.toArray(), [], new Set(), 'share');
    const breakdown = categoryBreakdown(items, {
      currency: 'INR',
      from: '2026-03-01',
      to: '2026-03-31',
      categories: await db.categories.toArray(),
      rollup: true,
    });
    expect(breakdown).toEqual([
      { categoryId: defaultCategoryId('food'), amount: 4000, share: 10000 },
    ]);
    expect(
      monthlyTrend(items, 'INR', ['2026-02', '2026-03']).map((point) => point.expense),
    ).toEqual([4000, 4000]);
  });

  it('exports CSV safely', async () => {
    const { services, db } = createTestServices();
    await onboard(services);
    await services.transactions.create({
      type: 'expense',
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      amount: 123456,
      date: '2026-03-05',
      note: '=HYPERLINK("x"), "quoted"',
    });
    const csv = transactionsToCsv(await db.transactions.toArray(), {
      headers: {
        date: 'Date',
        type: 'Type',
        account: 'Account',
        toAccount: 'To',
        category: 'Category',
        amount: 'Amount',
        currency: 'Currency',
        toAmount: 'To amount',
        note: 'Note',
        tags: 'Tags',
      },
      typeLabel: (type) => type,
      accountLabel: () => 'Cash',
      categoryLabel: () => '',
    });
    const [header, row] = csv.split('\r\n');
    expect(header).toBe('Date,Type,Account,To,Category,Amount,Currency,To amount,Note,Tags');
    expect(row).toContain('1234.56,INR');
    expect(row).toContain(`"'=HYPERLINK(""x""), ""quoted"""`);
  });
});

describe('recurring transactions', () => {
  it('anchors monthly occurrences to the start day', () => {
    const rule = {
      startDate: '2026-01-31',
      frequency: 'monthly' as const,
      interval: 1,
      endDate: null,
    };
    expect(occurrencesBetween(rule, '2026-01-01', '2026-04-30')).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ]);
    expect(
      occurrencesBetween(
        { ...rule, frequency: 'weekly', startDate: '2026-03-01', interval: 2 },
        '2026-03-01',
        '2026-03-31',
      ),
    ).toEqual(['2026-03-01', '2026-03-15', '2026-03-29']);
  });

  it('materializes due occurrences idempotently with stable ids', async () => {
    const { services, db } = createTestServices();
    await onboard(services);
    const rule = await services.recurring.create({
      type: 'expense',
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      amount: 1800000,
      categoryId: defaultCategoryId('housing'),
      date: '2026-01-31',
      frequency: 'monthly',
    });
    expect(await services.recurring.materializeDue('2026-03-15')).toBe(2);
    expect(await services.recurring.materializeDue('2026-03-15')).toBe(0);
    expect((await db.recurringRules.get(rule.id))?.nextDate).toBe('2026-03-31');
    expect(await services.recurring.materializeDue('2026-03-31')).toBe(1);
    const generated = await services.repos.transactions.findByRecurringRule(rule.id);
    expect(generated.map((tx) => tx.date).sort()).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
    ]);
  });
});

describe('sample data', () => {
  it('loads a realistic dataset including the "you owe 800" example and removes it cleanly', async () => {
    const { services, db } = createTestServices();
    await onboard(services, true);
    expect(await services.sampleData.has()).toBe(true);
    const selfIds = selfIdsOf(await db.people.toArray());
    const people = await db.people.toArray();
    const ravi = people.find((person) => person.name === 'ravi');
    expect(ravi).toBeDefined();
    const all = await db.sharedExpenses.toArray();
    const expenses = all.filter((expense) => expense.groupId === null);
    expect(balanceWithPerson(selfIds, ravi?.id ?? '', expenses, []).get('INR')).toBe(-80000);

    // The trip group is simplified: Ravi pays Priya directly, so overall I still owe Ravi
    // exactly ₹800, and I owe Priya ₹1,800 (not the pairwise ₹2,400).
    const priya = people.find((person) => person.name === 'priya');
    expect(balanceWithPerson(selfIds, ravi?.id ?? '', all, []).get('INR')).toBe(-80000);
    expect(balanceWithPerson(selfIds, priya?.id ?? '', all, []).get('INR')).toBe(-180000);

    await services.sampleData.remove();
    expect(await services.sampleData.has()).toBe(false);
    expect(await db.sharedExpenses.count()).toBe(0);
    expect(await db.transactions.count()).toBe(0);
    expect((await db.people.toArray()).every((person) => person.isSelf)).toBe(true);
    expect(await db.accounts.get(DEFAULT_CASH_ACCOUNT_ID)).toBeDefined();
  });
});

describe('quick templates', () => {
  it('creates, reorders by recent use and removes templates', async () => {
    const { services, tick } = createTestServices();
    await onboard(services);
    const personA = crypto.randomUUID();
    const personB = crypto.randomUUID();
    const first = await services.templates.create({
      name: '  Coffee  ',
      type: 'expense',
      amount: 15000,
      currency: 'INR',
      note: 'Morning coffee',
      personIds: [personA, personA, personB],
    });
    expect(first.name).toBe('Coffee');
    expect(first.personIds).toEqual([personA, personB]);
    tick();
    const second = await services.templates.create({ name: 'Salary', type: 'income' });
    expect((await services.templates.list()).map((template) => template.name)).toEqual([
      'Salary',
      'Coffee',
    ]);
    tick();
    await services.templates.touch(first.id);
    expect((await services.templates.list())[0]?.name).toBe('Coffee');
    await services.templates.remove(second.id);
    expect((await services.templates.list()).map((template) => template.name)).toEqual(['Coffee']);
    await expect(
      services.templates.create({ name: '   ', type: 'expense' }),
    ).rejects.toBeInstanceOf(DomainError);
  });
});
