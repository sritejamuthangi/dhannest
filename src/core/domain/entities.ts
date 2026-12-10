import { z } from 'zod';
import { baseEntitySchema, idSchema, timestampSchema } from './base';

/* ---------------------------------------------------------------- primitives */

export const currencySchema = z.string().regex(/^[A-Z]{3}$/, 'ISO 4217 currency code');
export const isoDateSchema = z.iso.date();
export const monthKeySchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'YYYY-MM');
const minor = z.int();
const positiveMinor = z.int().positive();
const nonNegativeMinor = z.int().nonnegative();
const shortText = (max: number) => z.string().max(max);
const tagsSchema = z.array(z.string().trim().min(1).max(40)).max(20);

/* ---------------------------------------------------------------- accounts */

export const ACCOUNT_TYPES = ['cash', 'bank', 'card', 'wallet'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const accountSchema = baseEntitySchema.extend({
  name: shortText(80),
  /** Translation key for app-created defaults (e.g. "cash"); display falls back to it. */
  nameKey: shortText(60).nullable(),
  type: z.enum(ACCOUNT_TYPES),
  currency: currencySchema,
  /** Opening balance in minor units (negative for card debt). */
  openingBalance: minor,
  color: shortText(32),
  icon: shortText(40),
  archived: z.boolean(),
  sortOrder: z.int(),
  note: shortText(500),
});
export type Account = z.infer<typeof accountSchema>;

/* ---------------------------------------------------------------- categories */

export const CATEGORY_KINDS = ['expense', 'income'] as const;
export type CategoryKind = (typeof CATEGORY_KINDS)[number];

export const categorySchema = baseEntitySchema.extend({
  name: shortText(60),
  /** Translation key for default categories (`categories.defaults.<key>`). */
  nameKey: shortText(60).nullable(),
  kind: z.enum(CATEGORY_KINDS),
  parentId: idSchema.nullable(),
  icon: shortText(40),
  color: shortText(32),
  sortOrder: z.int(),
  archived: z.boolean(),
  /** Extra words for offline natural-language matching ("uber", "swiggy"). */
  keywords: z.array(shortText(40)).max(50),
});
export type Category = z.infer<typeof categorySchema>;

/* ---------------------------------------------------------------- transactions */

export const TRANSACTION_TYPES = ['expense', 'income', 'transfer'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const transactionSchema = baseEntitySchema.extend({
  type: z.enum(TRANSACTION_TYPES),
  accountId: idSchema,
  /** Destination account for transfers. */
  toAccountId: idSchema.nullable(),
  /** Always positive minor units in the account currency. */
  amount: positiveMinor,
  currency: currencySchema,
  /** Received amount for transfers (differs from `amount` across currencies). */
  toAmount: positiveMinor.nullable(),
  categoryId: idSchema.nullable(),
  date: isoDateSchema,
  note: shortText(500),
  tags: tagsSchema,
  recurringRuleId: idSchema.nullable(),
  /** Set when this is the cash I paid for a shared expense. */
  sharedExpenseId: idSchema.nullable(),
  /** Set when this transaction records a settle-up payment. */
  settlementId: idSchema.nullable(),
});
export type Transaction = z.infer<typeof transactionSchema>;

/* ---------------------------------------------------------------- budgets */

export const BUDGET_PERIODS = ['weekly', 'monthly', 'yearly', 'custom'] as const;
export type BudgetPeriod = (typeof BUDGET_PERIODS)[number];

export const budgetSchema = baseEntitySchema
  .extend({
    /** null = overall spending budget. */
    categoryId: idSchema.nullable(),
    amount: positiveMinor,
    currency: currencySchema,
    period: z.enum(BUDGET_PERIODS),
    /** Calendar-month bounds for monthly budgets, retained for older backups. */
    startMonth: monthKeySchema,
    endMonth: monthKeySchema.nullable(),
    /** Inclusive bounds for other periods. Weekly cycles are anchored to startDate. */
    startDate: isoDateSchema.nullable().default(null),
    endDate: isoDateSchema.nullable().default(null),
    /** Warn when spending reaches this percentage. */
    alertPercent: z.int().min(1).max(100),
  })
  .refine(
    (budget) => {
      if (budget.period === 'monthly') {
        return (
          budget.startDate === null &&
          budget.endDate === null &&
          (budget.endMonth === null || budget.endMonth >= budget.startMonth)
        );
      }
      return (
        budget.startDate !== null &&
        (budget.endDate === null || budget.endDate >= budget.startDate) &&
        (budget.period !== 'custom' || budget.endDate !== null)
      );
    },
    { message: 'Invalid budget period', path: ['endDate'] },
  );
export type Budget = z.infer<typeof budgetSchema>;

/* ---------------------------------------------------------------- recurring */

export const FREQUENCIES = ['daily', 'weekly', 'monthly', 'yearly'] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export const recurringRuleSchema = baseEntitySchema.extend({
  type: z.enum(TRANSACTION_TYPES),
  accountId: idSchema,
  toAccountId: idSchema.nullable(),
  amount: positiveMinor,
  currency: currencySchema,
  toAmount: positiveMinor.nullable(),
  categoryId: idSchema.nullable(),
  note: shortText(500),
  tags: tagsSchema,
  frequency: z.enum(FREQUENCIES),
  interval: z.int().min(1).max(366),
  startDate: isoDateSchema,
  endDate: isoDateSchema.nullable(),
  /** Next occurrence that has not been materialized yet. */
  nextDate: isoDateSchema,
  paused: z.boolean(),
});
export type RecurringRule = z.infer<typeof recurringRuleSchema>;

/* ---------------------------------------------------------------- quick-add templates */

export const templateSchema = baseEntitySchema.extend({
  name: z.string().trim().min(1).max(60),
  type: z.enum(TRANSACTION_TYPES),
  amount: positiveMinor.nullable(),
  currency: currencySchema.nullable(),
  accountId: idSchema.nullable(),
  categoryId: idSchema.nullable(),
  note: shortText(500),
  /** People to split with when the template is used. */
  personIds: z.array(idSchema).max(50),
  sortOrder: z.int(),
});
export type QuickTemplate = z.infer<typeof templateSchema>;

/* ---------------------------------------------------------------- people & groups */

export const personSchema = baseEntitySchema.extend({
  name: shortText(80),
  note: shortText(500),
  avatarColor: shortText(32),
  /** The device owner ("You"). Several self records may exist after merging devices. */
  isSelf: z.boolean(),
  /**
   * Digits only, normalized by the people service (leading zeros stripped). Friends need a
   * phone number or an email so they stay unique; self records may have neither.
   */
  phone: z.string().max(32).nullable().default(null),
  /** Google account email, used to recognise members of shared groups. */
  email: z.email().nullable().default(null),
});
export type Person = z.infer<typeof personSchema>;

export const groupSchema = baseEntitySchema.extend({
  name: z.string().trim().min(1).max(80),
  memberIds: z.array(idSchema).max(100),
  currency: currencySchema,
  /** True when the group is shared through Google Drive with other people. */
  shared: z.boolean(),
  icon: shortText(40),
  color: shortText(32),
});
export type Group = z.infer<typeof groupSchema>;

/* ---------------------------------------------------------------- shared expenses */

export const SPLIT_MODES = ['equal', 'exact', 'percent', 'shares', 'adjustment'] as const;
export type SplitMode = (typeof SPLIT_MODES)[number];

export const payerSchema = z.object({ personId: idSchema, paidAmount: nonNegativeMinor });
export type Payer = z.infer<typeof payerSchema>;

export const splitShareSchema = z.object({ personId: idSchema, owedAmount: nonNegativeMinor });
export type SplitShare = z.infer<typeof splitShareSchema>;

/**
 * Raw split inputs kept so the expense can be re-edited in the same mode:
 * exact → minor units, percent → basis points (100% = 10000), shares → share count,
 * adjustment → extra minor units on top of an equal split, equal → 1 for participants.
 */
export const splitInputSchema = z.object({ personId: idSchema, value: z.number().finite() });
export type SplitInput = z.infer<typeof splitInputSchema>;

export const sharedExpenseObjectSchema = baseEntitySchema.extend({
  groupId: idSchema.nullable(),
  date: isoDateSchema,
  description: z.string().trim().min(1).max(120),
  categoryId: idSchema.nullable(),
  currency: currencySchema,
  totalAmount: positiveMinor,
  payers: z.array(payerSchema).min(1).max(100),
  splits: z.array(splitShareSchema).min(1).max(100),
  splitMode: z.enum(SPLIT_MODES),
  splitInputs: z.array(splitInputSchema).max(100),
  notes: shortText(1000),
  /** My account used to pay (personal; never shared with a group). */
  accountId: idSchema.nullable(),
  /** Person who created the expense (activity feed). */
  createdBy: idSchema.nullable(),
});

function sum(values: readonly number[]): number {
  return values.reduce((acc, value) => acc + value, 0);
}

function hasDuplicates(values: readonly string[]): boolean {
  return new Set(values).size !== values.length;
}

/** Invariants: sum(payers) == totalAmount == sum(splits); no duplicate people per list. */
export const sharedExpenseSchema = sharedExpenseObjectSchema.superRefine((expense, ctx) => {
  if (sum(expense.payers.map((payer) => payer.paidAmount)) !== expense.totalAmount) {
    ctx.addIssue({
      code: 'custom',
      path: ['payers'],
      message: 'sum(payers) must equal totalAmount',
    });
  }
  if (sum(expense.splits.map((split) => split.owedAmount)) !== expense.totalAmount) {
    ctx.addIssue({
      code: 'custom',
      path: ['splits'],
      message: 'sum(splits) must equal totalAmount',
    });
  }
  if (hasDuplicates(expense.payers.map((payer) => payer.personId))) {
    ctx.addIssue({ code: 'custom', path: ['payers'], message: 'duplicate payer' });
  }
  if (hasDuplicates(expense.splits.map((split) => split.personId))) {
    ctx.addIssue({ code: 'custom', path: ['splits'], message: 'duplicate split participant' });
  }
});
export type SharedExpense = z.infer<typeof sharedExpenseObjectSchema>;

/** All people involved in an expense (payers ∪ participants), in first-seen order. */
export function expenseParticipantIds(expense: Pick<SharedExpense, 'payers' | 'splits'>): string[] {
  const ids: string[] = [];
  for (const { personId } of [...expense.payers, ...expense.splits]) {
    if (!ids.includes(personId)) ids.push(personId);
  }
  return ids;
}

/* ---------------------------------------------------------------- settlements */

export const settlementObjectSchema = baseEntitySchema.extend({
  fromPersonId: idSchema,
  toPersonId: idSchema,
  amount: positiveMinor,
  currency: currencySchema,
  date: isoDateSchema,
  note: shortText(500),
  /** My account the payment went out of / into (personal). */
  accountId: idSchema.nullable(),
  groupId: idSchema.nullable(),
});

export const settlementSchema = settlementObjectSchema.refine(
  (settlement) => settlement.fromPersonId !== settlement.toPersonId,
  { message: 'A settlement needs two different people', path: ['toPersonId'] },
);
export type Settlement = z.infer<typeof settlementObjectSchema>;

/* ---------------------------------------------------------------- statements */

/** A saved report snapshot is either my share of splits or the cash that actually moved. */
export const STATEMENT_MODES = ['share', 'cash'] as const;
export type StatementMode = (typeof STATEMENT_MODES)[number];

/** One printable statement keeps a bounded snapshot so backups and sync stay small. */
export const MAX_STATEMENT_LINES = 10_000;

export const statementLineSchema = z.object({
  date: isoDateSchema,
  /** Note or shared-expense description at the time the statement was generated. */
  title: shortText(500),
  categoryId: idSchema.nullable(),
  kind: z.enum(['expense', 'income']),
  amount: positiveMinor,
});
export type StatementLine = z.infer<typeof statementLineSchema>;

export const statementCategorySchema = z.object({
  categoryId: idSchema.nullable(),
  amount: nonNegativeMinor,
});
export type StatementCategoryTotal = z.infer<typeof statementCategorySchema>;

/**
 * An immutable, bank-style statement: a snapshot of one report range that can be reopened and
 * printed later. Lines, totals and category totals never change when the underlying records do.
 * Category names are resolved in the current language at render time.
 */
export const statementObjectSchema = baseEntitySchema.extend({
  title: z.string().trim().min(1).max(80),
  from: isoDateSchema,
  to: isoDateSchema,
  currency: currencySchema,
  mode: z.enum(STATEMENT_MODES),
  /** When the snapshot was taken (may differ from createdAt after a restore). */
  generatedAt: timestampSchema,
  income: nonNegativeMinor,
  expense: nonNegativeMinor,
  /** Number of lines, including income and expense. */
  count: z.int().nonnegative(),
  /** Expense totals per category, largest first. */
  categories: z.array(statementCategorySchema).max(500),
  /** Chronological, one entry per counted transaction or share. */
  lines: z.array(statementLineSchema).max(MAX_STATEMENT_LINES),
});

export const statementSchema = statementObjectSchema
  .refine((statement) => statement.from <= statement.to, {
    message: 'Statement end must not be before its start',
    path: ['to'],
  })
  .refine((statement) => statement.count === statement.lines.length, {
    message: 'Statement count must match its lines',
    path: ['count'],
  })
  .refine(
    (statement) => {
      let income = 0;
      let expense = 0;
      for (const line of statement.lines) {
        if (line.kind === 'income') income += line.amount;
        else expense += line.amount;
      }
      return statement.income === income && statement.expense === expense;
    },
    { message: 'Statement totals must match its lines', path: ['lines'] },
  )
  .refine(
    (statement) => {
      let total = 0;
      const seen = new Set<string | null>();
      for (const category of statement.categories) {
        if (seen.has(category.categoryId)) return false;
        seen.add(category.categoryId);
        total += category.amount;
      }
      return total === statement.expense;
    },
    { message: 'Category totals must match the expense total', path: ['categories'] },
  );
export type Statement = z.infer<typeof statementObjectSchema>;

/* ---------------------------------------------------------------- settings */

export const THEMES = ['system', 'light', 'dark'] as const;
export type ThemePreference = (typeof THEMES)[number];

export const ACCENTS = ['indigo', 'violet', 'emerald', 'rose', 'amber', 'sky'] as const;
export type AccentColor = (typeof ACCENTS)[number];

export const MOTION_PREFERENCES = ['system', 'reduced', 'full'] as const;
export type MotionPreference = (typeof MOTION_PREFERENCES)[number];

export const exchangeRateSchema = z.object({
  from: currencySchema,
  to: currencySchema,
  /** Decimal string: 1 `from` = rate `to`. */
  rate: z.string().regex(/^\d+(\.\d{1,12})?$/),
});
export type ExchangeRate = z.infer<typeof exchangeRateSchema>;

/** The single settings record (id = SETTINGS_ID). */
export const settingsSchema = baseEntitySchema.extend({
  /** UI locale; null until chosen/detected. */
  locale: shortText(10).nullable(),
  theme: z.enum(THEMES),
  accent: z.enum(ACCENTS),
  motion: z.enum(MOTION_PREFERENCES),
  primaryCurrency: currencySchema,
  numberGrouping: z.enum(['auto', 'indian', 'international']),
  /** 0 = Sunday … 6 = Saturday */
  firstDayOfWeek: z.int().min(0).max(6),
  /** Personal reports count my share of splits ("share") or cash actually paid ("cash"). */
  reportsMode: z.enum(['share', 'cash']),
  lastAccountId: idSchema.nullable(),
  onboardingCompleted: z.boolean(),
  budgetAlerts: z.boolean(),
  /** Remind to back up after N days (0 = never). */
  backupReminderDays: z.int().min(0).max(365),
  lastBackupAt: timestampSchema.nullable(),
  exchangeRates: z.array(exchangeRateSchema).max(200),
  showFeedbackButton: z.boolean(),
});
export type AppSettings = z.infer<typeof settingsSchema>;

export const SETTINGS_ID = '00000000-0000-4000-8000-000000000001';

/** Settings that describe this device rather than the user's data; never synced. */
export const DEVICE_LOCAL_SETTINGS: readonly (keyof AppSettings)[] = [
  'locale',
  'theme',
  'accent',
  'motion',
  'lastAccountId',
  'reportsMode',
  'showFeedbackButton',
];

/* ---------------------------------------------------------------- activity */

export const ACTIVITY_ACTIONS = ['created', 'updated', 'deleted', 'restored'] as const;
export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];

/** Records the activity feed can describe. The log is device-local, never backed up or synced. */
export const ACTIVITY_ENTITIES = ['transactions', 'sharedExpenses', 'settlements'] as const;
export type ActivityEntity = (typeof ACTIVITY_ENTITIES)[number];

/**
 * One entry in the local activity history. Fields are snapshots taken when the action happened,
 * so later edits and deletes never rewrite history. `createdAt` is the time of the action.
 */
export const activityEntrySchema = baseEntitySchema.extend({
  /** Monotonic per-device sequence; breaks ties when several actions share a millisecond. */
  seq: z.int().nonnegative(),
  action: z.enum(ACTIVITY_ACTIONS),
  entity: z.enum(ACTIVITY_ENTITIES),
  entityId: idSchema,
  /** The note, description or settlement note at the time of the action. */
  title: shortText(500),
  amount: nonNegativeMinor.nullable(),
  currency: currencySchema.nullable(),
  date: isoDateSchema.nullable(),
  categoryId: idSchema.nullable(),
  transactionType: z.enum(TRANSACTION_TYPES).nullable(),
  groupId: idSchema.nullable(),
  personIds: z.array(idSchema).max(100),
});
export type ActivityEntry = z.infer<typeof activityEntrySchema>;

/* ---------------------------------------------------------------- registry */

export const ENTITY_NAMES = [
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
  'statements',
  'settings',
] as const;
export type EntityName = (typeof ENTITY_NAMES)[number];

export interface EntityMap {
  accounts: Account;
  categories: Category;
  transactions: Transaction;
  budgets: Budget;
  recurringRules: RecurringRule;
  templates: QuickTemplate;
  people: Person;
  groups: Group;
  sharedExpenses: SharedExpense;
  settlements: Settlement;
  statements: Statement;
  settings: AppSettings;
}

/** Strict validators per entity (used by backup import and sync). */
export const ENTITY_SCHEMAS = {
  accounts: accountSchema,
  categories: categorySchema,
  transactions: transactionSchema,
  budgets: budgetSchema,
  recurringRules: recurringRuleSchema,
  templates: templateSchema,
  people: personSchema,
  groups: groupSchema,
  sharedExpenses: sharedExpenseSchema,
  settlements: settlementSchema,
  statements: statementSchema,
  settings: settingsSchema,
} as const;
