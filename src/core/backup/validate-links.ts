import type { Transaction } from '@/core/domain';
import { BackupError } from './errors';
import type { BackupData } from './format';

/** A linked cash record must agree with its shared expense or settlement. */
export function validateLinks(data: BackupData): void {
  const selfIds = new Set(
    data.people.filter((person) => person.isSelf && !person.deletedAt).map((person) => person.id),
  );
  const accounts = new Map(data.accounts.map((account) => [account.id, account]));
  const byExpense = new Map<string, Transaction[]>();
  const bySettlement = new Map<string, Transaction[]>();
  for (const tx of data.transactions) {
    if (tx.deletedAt) continue;
    if (tx.sharedExpenseId)
      byExpense.set(tx.sharedExpenseId, [...(byExpense.get(tx.sharedExpenseId) ?? []), tx]);
    if (tx.settlementId)
      bySettlement.set(tx.settlementId, [...(bySettlement.get(tx.settlementId) ?? []), tx]);
  }
  const check = (
    records: Transaction[],
    expected: {
      accountId: string;
      amount: number;
      currency: string;
      type: 'income' | 'expense';
      date: string;
    } | null,
  ) => {
    const tx = records[0];
    if (!expected) {
      if (records.length) throw new BackupError('validation', 'transactions.links');
    } else if (
      records.length !== 1 ||
      !tx ||
      Object.entries(expected).some(([field, value]) => tx[field as keyof Transaction] !== value)
    ) {
      throw new BackupError('validation', 'transactions.links');
    }
  };
  for (const expense of data.sharedExpenses) {
    const amount = expense.payers
      .filter((payer) => selfIds.has(payer.personId))
      .reduce((sum, payer) => sum + payer.paidAmount, 0);
    const account = expense.accountId ? accounts.get(expense.accountId) : undefined;
    check(
      byExpense.get(expense.id) ?? [],
      !expense.deletedAt && account && !account.deletedAt && amount > 0
        ? {
            accountId: account.id,
            amount,
            currency: expense.currency,
            type: 'expense',
            date: expense.date,
          }
        : null,
    );
  }
  for (const settlement of data.settlements) {
    const fromSelf = selfIds.has(settlement.fromPersonId);
    const toSelf = selfIds.has(settlement.toPersonId);
    const account = settlement.accountId ? accounts.get(settlement.accountId) : undefined;
    check(
      bySettlement.get(settlement.id) ?? [],
      !settlement.deletedAt && account && !account.deletedAt && fromSelf !== toSelf
        ? {
            accountId: account.id,
            amount: settlement.amount,
            currency: settlement.currency,
            type: fromSelf ? 'expense' : 'income',
            date: settlement.date,
          }
        : null,
    );
  }
}
