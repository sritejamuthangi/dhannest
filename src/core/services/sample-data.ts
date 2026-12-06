import {
  addDays,
  addMonthsToKey,
  currencyExponent,
  monthKey,
  stableId,
  type CurrencyCode,
  type IsoDate,
} from '@/core/domain';
import { defaultCategoryId, DEFAULT_CASH_ACCOUNT_ID } from './defaults';
import type { ServiceContext } from './context';
import type { AccountService } from './accounts';
import type { BudgetService } from './budgets';
import type { PeopleService } from './people';
import type { RecurringService } from './recurring';
import type { SharedExpenseService } from './shared-expenses';
import type { TransactionService } from './transactions';

/** Text keys used by sample data, relative to the `sample` message namespace. */
export type SampleTextKey =
  | 'bank'
  | 'card'
  | 'ravi'
  | 'priya'
  | 'trip'
  | 'notes.groceries'
  | 'notes.metro'
  | 'notes.lunch'
  | 'notes.internet'
  | 'notes.shoes'
  | 'notes.fuel'
  | 'notes.streaming'
  | 'notes.pharmacy'
  | 'notes.dinner'
  | 'notes.course'
  | 'notes.salary'
  | 'notes.atm'
  | 'notes.rent'
  | 'notes.movie'
  | 'notes.hotel'
  | 'notes.cab';

/** Translator for sample-data text (keys under the `sample` namespace). */
export type Translate = (key: SampleTextKey) => string;

const sampleId = (key: string) => stableId(`dhannest:sample:${key}`);

/** Stable ids for sample records so they can be removed precisely later. */
export const SAMPLE_IDS = {
  bank: sampleId('account:bank'),
  card: sampleId('account:card'),
  ravi: sampleId('person:ravi'),
  priya: sampleId('person:priya'),
  trip: sampleId('group:trip'),
  rent: sampleId('recurring:rent'),
  foodBudget: sampleId('budget:food'),
  shoppingBudget: sampleId('budget:shopping'),
  dinner: sampleId('expense:dinner'),
  movie: sampleId('expense:movie'),
  hotel: sampleId('expense:hotel'),
  cab: sampleId('expense:cab'),
} as const;

const SAMPLE_SPEND_DAYS = [1, 2, 3, 5, 8, 11, 13, 16, 21, 26, 33, 38];
const SAMPLE_TRANSACTION_IDS = new Set([
  ...SAMPLE_SPEND_DAYS.map((day) => sampleId(`transaction:spend:${day}`)),
  sampleId('transaction:salary:0'),
  sampleId('transaction:salary:1'),
  sampleId('transaction:atm'),
]);
const SAMPLE_EXPENSE_IDS = new Set<string>([
  SAMPLE_IDS.dinner,
  SAMPLE_IDS.movie,
  SAMPLE_IDS.hotel,
  SAMPLE_IDS.cab,
]);

export const SAMPLE_TAG = 'sample';

export interface SampleDeps {
  accounts: AccountService;
  transactions: TransactionService;
  people: PeopleService;
  sharedExpenses: SharedExpenseService;
  budgets: BudgetService;
  recurring: RecurringService;
}

export async function hasSampleData(ctx: ServiceContext): Promise<boolean> {
  const [budgets, rules, expenses, transactions] = await Promise.all([
    ctx.repos.budgets.list(),
    ctx.repos.recurringRules.list(),
    ctx.repos.sharedExpenses.list(),
    ctx.repos.transactions.list(),
  ]);
  return (
    budgets.some(
      (record) => record.id === SAMPLE_IDS.foodBudget || record.id === SAMPLE_IDS.shoppingBudget,
    ) ||
    rules.some((record) => record.id === SAMPLE_IDS.rent) ||
    expenses.some((record) => SAMPLE_EXPENSE_IDS.has(record.id)) ||
    transactions.some((record) => SAMPLE_TRANSACTION_IDS.has(record.id))
  );
}

/**
 * Loads realistic sample data. Text is produced through `translate` at creation time, so it
 * becomes ordinary user data in the current language (later language changes never rewrite
 * it). Everything is identifiable (stable ids / "sample" tag) for `removeSampleData`.
 */
export async function loadSampleData(
  ctx: ServiceContext,
  deps: SampleDeps,
  options: { translate: Translate; currency: CurrencyCode; today: IsoDate },
): Promise<void> {
  if (await hasSampleData(ctx)) return;
  const { translate: t, currency, today } = options;
  const unit = 10 ** currencyExponent(currency);
  const money = (major: number) => Math.round(major * unit);
  const tags = [SAMPLE_TAG];
  const cat = defaultCategoryId;

  const self = await deps.people.ensureSelf();
  if (!(await ctx.repos.accounts.get(SAMPLE_IDS.bank)))
    await deps.accounts.create(
      { name: t('bank'), type: 'bank', currency, openingBalance: money(42000), color: 'sky' },
      SAMPLE_IDS.bank,
    );
  if (!(await ctx.repos.accounts.get(SAMPLE_IDS.card)))
    await deps.accounts.create(
      { name: t('card'), type: 'card', currency, openingBalance: 0, color: 'violet' },
      SAMPLE_IDS.card,
    );
  const cashAccount = await ctx.repos.accounts.get(DEFAULT_CASH_ACCOUNT_ID);
  const cash =
    cashAccount && !cashAccount.deletedAt && cashAccount.currency === currency
      ? cashAccount.id
      : SAMPLE_IDS.bank;

  const spend: [number, string, number, string, SampleTextKey][] = [
    // [days ago, category key, amount (major), account, note key]
    [1, 'groceries', 1850, SAMPLE_IDS.card, 'notes.groceries'],
    [2, 'transport', 240, cash, 'notes.metro'],
    [3, 'diningOut', 760, SAMPLE_IDS.card, 'notes.lunch'],
    [5, 'bills', 1199, SAMPLE_IDS.bank, 'notes.internet'],
    [8, 'shopping', 2499, SAMPLE_IDS.card, 'notes.shoes'],
    [11, 'fuel', 1500, SAMPLE_IDS.card, 'notes.fuel'],
    [13, 'entertainment', 649, SAMPLE_IDS.card, 'notes.streaming'],
    [16, 'health', 420, cash, 'notes.pharmacy'],
    [21, 'groceries', 2310, SAMPLE_IDS.card, 'notes.groceries'],
    [26, 'diningOut', 980, SAMPLE_IDS.card, 'notes.dinner'],
    [33, 'education', 1200, SAMPLE_IDS.bank, 'notes.course'],
    [38, 'groceries', 1675, SAMPLE_IDS.card, 'notes.groceries'],
  ];
  for (const [daysAgo, category, amount, accountId, noteKey] of spend) {
    await deps.transactions.create(
      {
        type: 'expense',
        accountId,
        amount: money(amount),
        categoryId: cat(category),
        date: addDays(today, -daysAgo),
        note: t(noteKey),
        tags,
      },
      {},
      { rememberAccount: false, activity: false, id: sampleId(`transaction:spend:${daysAgo}`) },
    );
  }

  const thisMonth = monthKey(today);
  const lastMonth = addMonthsToKey(thisMonth, -1);
  for (const [index, month] of [lastMonth, thisMonth].entries()) {
    await deps.transactions.create(
      {
        type: 'income',
        accountId: SAMPLE_IDS.bank,
        amount: money(65000),
        categoryId: cat('salary'),
        date: `${month}-01`,
        note: t('notes.salary'),
        tags,
      },
      {},
      { rememberAccount: false, activity: false, id: sampleId(`transaction:salary:${index}`) },
    );
  }
  if (cash !== SAMPLE_IDS.bank) {
    await deps.transactions.create(
      {
        type: 'transfer',
        accountId: SAMPLE_IDS.bank,
        toAccountId: cash,
        amount: money(3000),
        date: addDays(today, -6),
        note: t('notes.atm'),
        tags,
      },
      {},
      { rememberAccount: false, activity: false, id: sampleId('transaction:atm') },
    );
  }

  await deps.recurring.create(
    {
      type: 'expense',
      accountId: SAMPLE_IDS.bank,
      amount: money(18000),
      categoryId: cat('housing'),
      date: `${lastMonth}-05`,
      note: t('notes.rent'),
      tags,
      frequency: 'monthly',
    },
    SAMPLE_IDS.rent,
  );
  await deps.recurring.materializeDue(today, { activity: false });

  if (!(await ctx.repos.people.get(SAMPLE_IDS.ravi)))
    await deps.people.create({ name: t('ravi'), email: 'ravi@example.com' }, SAMPLE_IDS.ravi);
  if (!(await ctx.repos.people.get(SAMPLE_IDS.priya)))
    await deps.people.create({ name: t('priya'), email: 'priya@example.com' }, SAMPLE_IDS.priya);
  if (!(await ctx.repos.groups.get(SAMPLE_IDS.trip)))
    await deps.people.createGroup(
      {
        name: t('trip'),
        memberIds: [self.id, SAMPLE_IDS.ravi, SAMPLE_IDS.priya],
        currency,
        icon: 'mountain',
      },
      SAMPLE_IDS.trip,
    );

  // Realistic version of the classic example: Ravi paid 2,000 (my share 1,000); I paid 1,000
  // (Ravi's share 200) → I owe Ravi 800.
  await deps.sharedExpenses.create(
    {
      date: addDays(today, -4),
      description: t('notes.dinner'),
      categoryId: cat('diningOut'),
      currency,
      totalAmount: money(2000),
      payers: [{ personId: SAMPLE_IDS.ravi, paidAmount: money(2000) }],
      splitMode: 'equal',
      splitInputs: [
        { personId: self.id, value: 1 },
        { personId: SAMPLE_IDS.ravi, value: 1 },
      ],
    },
    SAMPLE_IDS.dinner,
    { activity: false },
  );
  await deps.sharedExpenses.create(
    {
      date: addDays(today, -3),
      description: t('notes.movie'),
      categoryId: cat('entertainment'),
      currency,
      totalAmount: money(1000),
      payers: [{ personId: self.id, paidAmount: money(1000) }],
      splitMode: 'exact',
      splitInputs: [
        { personId: self.id, value: money(800) },
        { personId: SAMPLE_IDS.ravi, value: money(200) },
      ],
      accountId: cash,
    },
    SAMPLE_IDS.movie,
    { activity: false },
  );
  const tripMembers = [self.id, SAMPLE_IDS.ravi, SAMPLE_IDS.priya];
  await deps.sharedExpenses.create(
    {
      groupId: SAMPLE_IDS.trip,
      date: addDays(today, -9),
      description: t('notes.hotel'),
      categoryId: cat('travel'),
      currency,
      totalAmount: money(9000),
      payers: [{ personId: SAMPLE_IDS.priya, paidAmount: money(9000) }],
      splitMode: 'equal',
      splitInputs: tripMembers.map((personId) => ({ personId, value: 1 })),
    },
    SAMPLE_IDS.hotel,
    { activity: false },
  );
  await deps.sharedExpenses.create(
    {
      groupId: SAMPLE_IDS.trip,
      date: addDays(today, -8),
      description: t('notes.cab'),
      categoryId: cat('transport'),
      currency,
      totalAmount: money(1800),
      payers: [{ personId: self.id, paidAmount: money(1800) }],
      splitMode: 'equal',
      splitInputs: tripMembers.map((personId) => ({ personId, value: 1 })),
      accountId: SAMPLE_IDS.card,
    },
    SAMPLE_IDS.cab,
    { activity: false },
  );

  await deps.budgets.create(
    { categoryId: cat('food'), amount: money(9000), currency, startMonth: lastMonth },
    SAMPLE_IDS.foodBudget,
  );
  await deps.budgets.create(
    { categoryId: cat('shopping'), amount: money(3000), currency, startMonth: lastMonth },
    SAMPLE_IDS.shoppingBudget,
  );
}

/** Removes identified examples, retaining reference records now used by the user's own data. */
export async function removeSampleData(ctx: ServiceContext): Promise<number> {
  const { repos } = ctx;
  return ctx.uow.run(async () => {
    const options = { includeDeleted: true };
    const [transactions, expenses, settlements, rules, templates, groups] = await Promise.all([
      repos.transactions.list(options),
      repos.sharedExpenses.list(options),
      repos.settlements.list(options),
      repos.recurringRules.list(options),
      repos.templates.list(options),
      repos.groups.list(options),
    ]);
    const removeTransaction = (tx: (typeof transactions)[number]) =>
      SAMPLE_TRANSACTION_IDS.has(tx.id) ||
      tx.recurringRuleId === SAMPLE_IDS.rent ||
      (tx.sharedExpenseId !== null && SAMPLE_EXPENSE_IDS.has(tx.sharedExpenseId));
    const keptTransactions = transactions.filter((tx) => !removeTransaction(tx));
    const keptExpenses = expenses.filter((expense) => !SAMPLE_EXPENSE_IDS.has(expense.id));
    const keptRules = rules.filter((rule) => rule.id !== SAMPLE_IDS.rent);
    const keepTrip = [...keptExpenses, ...settlements].some(
      (record) => record.groupId === SAMPLE_IDS.trip,
    );
    const keptGroups = groups.filter((group) => group.id !== SAMPLE_IDS.trip || keepTrip);
    const usedAccounts = new Set([
      ...[...keptTransactions, ...keptRules].flatMap((record) => [
        record.accountId,
        record.toAccountId,
      ]),
      ...[...keptExpenses, ...settlements, ...templates].map((record) => record.accountId),
    ]);
    const usedPeople = new Set([
      ...keptGroups.flatMap((group) => group.memberIds),
      ...keptExpenses.flatMap((expense) => [
        expense.createdBy,
        ...expense.payers.map((payer) => payer.personId),
        ...expense.splits.map((split) => split.personId),
      ]),
      ...settlements.flatMap((record) => [record.fromPersonId, record.toPersonId]),
      ...templates.flatMap((template) => template.personIds),
    ]);
    const accountIds = [SAMPLE_IDS.bank, SAMPLE_IDS.card].filter((id) => !usedAccounts.has(id));
    const personIds = [SAMPLE_IDS.ravi, SAMPLE_IDS.priya].filter((id) => !usedPeople.has(id));
    const transactionIds = transactions.filter(removeTransaction).map((tx) => tx.id);
    const expenseIds = expenses
      .filter((expense) => SAMPLE_EXPENSE_IDS.has(expense.id))
      .map((expense) => expense.id);

    await repos.transactions.hardDelete(transactionIds);
    await repos.sharedExpenses.hardDelete(expenseIds);
    await repos.recurringRules.hardDelete([SAMPLE_IDS.rent]);
    await repos.budgets.hardDelete([SAMPLE_IDS.foodBudget, SAMPLE_IDS.shoppingBudget]);
    if (!keepTrip) await repos.groups.hardDelete([SAMPLE_IDS.trip]);
    await repos.people.hardDelete(personIds);
    await repos.accounts.hardDelete(accountIds);
    const settings = await repos.settings.get();
    if (settings?.lastAccountId && accountIds.includes(settings.lastAccountId)) {
      await repos.settings.put({
        ...settings,
        lastAccountId: null,
        updatedAt: ctx.clock.now().toISOString(),
      });
    }
    return (
      transactionIds.length +
      expenseIds.length +
      personIds.length +
      accountIds.length +
      3 +
      Number(!keepTrip)
    );
  });
}
