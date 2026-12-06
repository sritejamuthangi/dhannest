import {
  addDays,
  addMonths,
  addYears,
  DomainError,
  isIsoDate,
  newBase,
  parseIsoDate,
  recurringRuleSchema,
  stableId,
  type Frequency,
  type IsoDate,
  type RecurringRule,
} from '@/core/domain';
import {
  newReceipt,
  normalizeTags,
  nowIso,
  softDeleteMany,
  type DeletionReceipt,
  type ServiceContext,
} from './context';
import type { TransactionInput, TransactionService } from './transactions';

export interface RecurringInput extends TransactionInput {
  frequency: Frequency;
  interval?: number;
  endDate?: IsoDate | null;
}

/** The n-th occurrence (0-based) of a schedule anchored to `startDate`'s day. */
export function nthOccurrence(
  rule: Pick<RecurringRule, 'startDate' | 'frequency' | 'interval'>,
  n: number,
): IsoDate {
  const step = n * rule.interval;
  const anchorDay = parseIsoDate(rule.startDate).day;
  switch (rule.frequency) {
    case 'daily':
      return addDays(rule.startDate, step);
    case 'weekly':
      return addDays(rule.startDate, step * 7);
    case 'monthly':
      return addMonths(rule.startDate, step, anchorDay);
    case 'yearly':
      return addYears(rule.startDate, step, anchorDay);
  }
}

/** Occurrences with from <= date <= to (and <= endDate), ascending. */
export function occurrencesBetween(
  rule: Pick<RecurringRule, 'startDate' | 'frequency' | 'interval' | 'endDate'>,
  from: IsoDate,
  to: IsoDate,
  limit = 5000,
): IsoDate[] {
  const out: IsoDate[] = [];
  const last = rule.endDate && rule.endDate < to ? rule.endDate : to;
  for (let n = 0; n < 100_000 && out.length < limit; n++) {
    const date = nthOccurrence(rule, n);
    if (date > last) break;
    if (date >= from) out.push(date);
  }
  return out;
}

/** First occurrence strictly after `date`, or null when the schedule has ended. */
export function nextOccurrenceAfter(
  rule: Pick<RecurringRule, 'startDate' | 'frequency' | 'interval' | 'endDate'>,
  date: IsoDate,
): IsoDate | null {
  for (let n = 0; n < 100_000; n++) {
    const candidate = nthOccurrence(rule, n);
    if (rule.endDate && candidate > rule.endDate) return null;
    if (candidate > date) return candidate;
  }
  return null;
}

/** Stable id for the transaction generated from a rule on a date (dedupes across devices). */
export function occurrenceTransactionId(ruleId: string, date: IsoDate): string {
  return stableId(`dhannest:recurring:${ruleId}:${date}`);
}

export function createRecurringService(ctx: ServiceContext, transactions: TransactionService) {
  const { repos, uow, clock, ids } = ctx;

  function validateSchedule(input: RecurringInput): void {
    const interval = input.interval ?? 1;
    if (!Number.isInteger(interval) || interval < 1 || interval > 366)
      throw new DomainError('invalidRecurrence');
    if (!isIsoDate(input.date)) throw new DomainError('invalidDate');
    if (input.endDate && (!isIsoDate(input.endDate) || input.endDate < input.date)) {
      throw new DomainError('invalidDate');
    }
  }

  async function create(input: RecurringInput, id: string = ids.newId()): Promise<RecurringRule> {
    validateSchedule(input);
    return uow.run(async () => {
      const data = await transactions.normalize(input);
      const rule = recurringRuleSchema.parse({
        ...newBase(id, clock.now()),
        type: data.type,
        accountId: data.accountId,
        toAccountId: data.toAccountId,
        amount: data.amount,
        currency: data.currency,
        toAmount: data.toAmount,
        categoryId: data.categoryId,
        note: data.note,
        tags: normalizeTags(data.tags),
        frequency: input.frequency,
        interval: input.interval ?? 1,
        startDate: input.date,
        endDate: input.endDate ?? null,
        nextDate: input.date,
        paused: false,
      });
      await repos.recurringRules.put(rule);
      return rule;
    });
  }

  async function update(id: string, input: RecurringInput): Promise<RecurringRule> {
    validateSchedule(input);
    return uow.run(async () => {
      const current = await repos.recurringRules.get(id);
      if (!current || current.deletedAt) throw new DomainError('notFound');
      const data = await transactions.normalize(input);
      const scheduleChanged =
        current.startDate !== input.date ||
        current.frequency !== input.frequency ||
        current.interval !== (input.interval ?? 1);
      const draft = {
        ...current,
        startDate: input.date,
        frequency: input.frequency,
        interval: input.interval ?? 1,
        endDate: input.endDate ?? null,
      };
      // Keep progress: next occurrence after what was already generated.
      const generatedUpTo = addDays(current.nextDate, -1);
      const nextDate = scheduleChanged
        ? (nextOccurrenceAfter(
            draft,
            generatedUpTo < input.date ? addDays(input.date, -1) : generatedUpTo,
          ) ?? input.date)
        : current.nextDate;
      const next = recurringRuleSchema.parse({
        ...draft,
        type: data.type,
        accountId: data.accountId,
        toAccountId: data.toAccountId,
        amount: data.amount,
        currency: data.currency,
        toAmount: data.toAmount,
        categoryId: data.categoryId,
        note: data.note,
        tags: data.tags,
        nextDate,
        updatedAt: nowIso(ctx),
      });
      await repos.recurringRules.put(next);
      return next;
    });
  }

  async function setPaused(id: string, paused: boolean): Promise<void> {
    await uow.run(async () => {
      const current = await repos.recurringRules.get(id);
      if (!current || current.deletedAt) throw new DomainError('notFound');
      await repos.recurringRules.put({ ...current, paused, updatedAt: nowIso(ctx) });
    });
  }

  /** Deletes the rule; transactions it already created are kept. */
  async function remove(id: string): Promise<DeletionReceipt> {
    const receipt = newReceipt(ctx);
    await uow.run(async () => softDeleteMany(ctx, receipt, 'recurringRules', [id]));
    if (receipt.items.length === 0) throw new DomainError('notFound');
    return receipt;
  }

  /**
   * Creates transactions for every due occurrence up to `today`. Idempotent: occurrence ids are
   * stable, so re-running (or running on two synced devices) never duplicates.
   */
  async function materializeDue(
    today: IsoDate,
    options: { activity?: boolean } = {},
  ): Promise<number> {
    return uow.run(async () => {
      let created = 0;
      const rules = await repos.recurringRules.list();
      for (const rule of rules) {
        if (rule.paused || rule.nextDate > today) continue;
        const dates = occurrencesBetween(rule, rule.nextDate, today, 1000);
        const account = await repos.accounts.get(rule.accountId);
        if (!account || account.deletedAt) continue;
        for (const date of dates) {
          const id = occurrenceTransactionId(rule.id, date);
          if (await repos.transactions.get(id)) continue;
          await transactions.create(
            {
              type: rule.type,
              accountId: rule.accountId,
              toAccountId: rule.toAccountId,
              amount: rule.amount,
              toAmount: rule.toAmount,
              categoryId: rule.categoryId,
              date,
              note: rule.note,
              tags: rule.tags,
            },
            { recurringRuleId: rule.id },
            { id, rememberAccount: false, activity: options.activity },
          );
          created++;
        }
        const lastDone = dates.at(-1) ?? addDays(rule.nextDate, -1);
        const nextDate = nextOccurrenceAfter(rule, lastDone < today ? today : lastDone);
        await repos.recurringRules.put({
          ...rule,
          nextDate: nextDate ?? addDays(rule.endDate ?? today, 1),
          paused: nextDate === null ? true : rule.paused,
          updatedAt: nowIso(ctx),
        });
      }
      return created;
    });
  }

  return { create, update, setPaused, remove, materializeDue };
}

export type RecurringService = ReturnType<typeof createRecurringService>;
