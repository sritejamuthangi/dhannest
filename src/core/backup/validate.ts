import {
  CURRENT_SCHEMA_VERSION,
  ENTITY_NAMES,
  SETTINGS_ID,
  isCurrencyCode,
  type Transaction,
  type RecurringRule,
} from '@/core/domain';
import { computeSplits } from '@/core/services/splits';
import { BackupError } from './errors';
import { MAX_RECORDS, type BackupData } from './format';
import { validateLinks } from './validate-links';

function requireValid(condition: unknown, path: string): asserts condition {
  if (!condition) throw new BackupError('validation', path);
}

/** Cross-record invariants, including deleted references needed to preserve history. */
export function validateData(data: BackupData): void {
  let count = 0;
  for (const name of ENTITY_NAMES) {
    const records = data[name];
    count += records.length;
    requireValid(new Set(records.map((record) => record.id)).size === records.length, `${name}.id`);
    for (const record of records) {
      if (record.schemaVersion > CURRENT_SCHEMA_VERSION) throw new BackupError('newerVersion');
      requireValid(record.schemaVersion === CURRENT_SCHEMA_VERSION, `${name}.schemaVersion`);
      if ('currency' in record && record.currency !== null) {
        requireValid(isCurrencyCode(record.currency), `${name}.currency`);
      }
    }
  }
  if (count > MAX_RECORDS) throw new BackupError('tooLarge');
  const accounts = new Map(data.accounts.map((record) => [record.id, record]));
  const categories = new Map(data.categories.map((record) => [record.id, record]));
  const people = new Map(data.people.map((record) => [record.id, record]));
  const groups = new Map(data.groups.map((record) => [record.id, record]));
  const expenses = new Map(data.sharedExpenses.map((record) => [record.id, record]));
  const settlements = new Map(data.settlements.map((record) => [record.id, record]));
  const rules = new Set(data.recurringRules.map((record) => record.id));

  for (const category of data.categories) {
    const seen = new Set([category.id]);
    let parent = category.parentId;
    while (parent) {
      const record = categories.get(parent);
      requireValid(
        record && !seen.has(parent) && record.kind === category.kind,
        'categories.parentId',
      );
      seen.add(parent);
      parent = record.parentId;
    }
  }

  function transaction(record: Transaction | RecurringRule, path: string) {
    const account = accounts.get(record.accountId);
    requireValid(account && account.currency === record.currency, `${path}.accountId`);
    if (record.type === 'transfer') {
      const to = record.toAccountId ? accounts.get(record.toAccountId) : undefined;
      requireValid(to && to.id !== account.id, `${path}.toAccountId`);
      requireValid(
        to.currency === account.currency || record.toAmount !== null,
        `${path}.toAmount`,
      );
      requireValid(record.categoryId === null, `${path}.categoryId`);
    } else {
      requireValid(record.toAccountId === null && record.toAmount === null, `${path}.toAccountId`);
      if (record.categoryId)
        requireValid(categories.get(record.categoryId)?.kind === record.type, `${path}.categoryId`);
    }
  }
  for (const record of data.transactions) {
    transaction(record, 'transactions');
    requireValid(
      !record.recurringRuleId || rules.has(record.recurringRuleId),
      'transactions.recurringRuleId',
    );
    requireValid(
      !record.sharedExpenseId || expenses.has(record.sharedExpenseId),
      'transactions.sharedExpenseId',
    );
    requireValid(
      !record.settlementId || settlements.has(record.settlementId),
      'transactions.settlementId',
    );
    requireValid(!(record.sharedExpenseId && record.settlementId), 'transactions.links');
  }
  for (const record of data.recurringRules) {
    transaction(record, 'recurringRules');
    requireValid(!record.endDate || record.endDate >= record.startDate, 'recurringRules.endDate');
  }
  for (const record of data.budgets) {
    requireValid(
      !record.categoryId || categories.get(record.categoryId)?.kind === 'expense',
      'budgets.categoryId',
    );
    requireValid(!record.endMonth || record.endMonth >= record.startMonth, 'budgets.endMonth');
  }
  for (const record of data.templates) {
    requireValid(!record.accountId || accounts.has(record.accountId), 'templates.accountId');
    requireValid(!record.categoryId || categories.has(record.categoryId), 'templates.categoryId');
    requireValid(
      record.personIds.every((id) => people.has(id)),
      'templates.personIds',
    );
  }
  for (const group of data.groups) {
    requireValid(new Set(group.memberIds).size === group.memberIds.length, 'groups.memberIds');
    requireValid(
      group.memberIds.every((id) => people.has(id)),
      'groups.memberIds',
    );
  }
  for (const expense of data.sharedExpenses) {
    requireValid(!expense.groupId || groups.has(expense.groupId), 'sharedExpenses.groupId');
    requireValid(!expense.accountId || accounts.has(expense.accountId), 'sharedExpenses.accountId');
    requireValid(
      !expense.categoryId || categories.get(expense.categoryId)?.kind === 'expense',
      'sharedExpenses.categoryId',
    );
    requireValid(!expense.createdBy || people.has(expense.createdBy), 'sharedExpenses.createdBy');
    requireValid(
      [...expense.payers, ...expense.splits].every(({ personId }) => people.has(personId)),
      'sharedExpenses.people',
    );
    try {
      const splits = computeSplits(expense.totalAmount, {
        mode: expense.splitMode,
        inputs: expense.splitInputs,
      });
      const owed = new Map(splits.map((split) => [split.personId, split.owedAmount]));
      requireValid(
        splits.length === expense.splits.length &&
          expense.splits.every((split) => owed.get(split.personId) === split.owedAmount),
        'sharedExpenses.splitInputs',
      );
    } catch {
      throw new BackupError('validation', 'sharedExpenses.splitInputs');
    }
  }
  for (const record of data.settlements) {
    requireValid(
      people.has(record.fromPersonId) && people.has(record.toPersonId),
      'settlements.people',
    );
    requireValid(!record.groupId || groups.has(record.groupId), 'settlements.groupId');
    requireValid(
      !record.accountId || accounts.get(record.accountId)?.currency === record.currency,
      'settlements.accountId',
    );
  }
  const settings = data.settings[0];
  if (settings) {
    requireValid(settings.id === SETTINGS_ID && settings.deletedAt === null, 'settings.id');
    requireValid(isCurrencyCode(settings.primaryCurrency), 'settings.primaryCurrency');
    requireValid(
      !settings.lastAccountId || accounts.has(settings.lastAccountId),
      'settings.lastAccountId',
    );
    requireValid(
      !settings.onboardingCompleted ||
        data.people.some((person) => person.isSelf && !person.deletedAt),
      'people.isSelf',
    );
    requireValid(
      settings.exchangeRates.every(
        (rate) => isCurrencyCode(rate.from) && isCurrencyCode(rate.to) && Number(rate.rate) > 0,
      ),
      'settings.exchangeRates',
    );
  }
  validateLinks(data);
}
