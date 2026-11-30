import type { CurrencyCode } from '@/core/domain/money';
import type { Payer, Settlement, SharedExpense, SplitShare } from '@/core/domain/entities';

export interface Debt {
  from: string;
  to: string;
  amount: number;
}

type ExpenseLike = Pick<SharedExpense, 'payers' | 'splits'>;
type ExpenseRecord = Pick<
  SharedExpense,
  | 'id'
  | 'payers'
  | 'splits'
  | 'currency'
  | 'deletedAt'
  | 'date'
  | 'createdAt'
  | 'description'
  | 'groupId'
>;
type SettlementRecord = Pick<
  Settlement,
  | 'id'
  | 'fromPersonId'
  | 'toPersonId'
  | 'amount'
  | 'currency'
  | 'deletedAt'
  | 'date'
  | 'createdAt'
  | 'note'
  | 'groupId'
>;

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Per-expense net for each person: paid − owed. Positive = others owe them. */
export function expenseNets(expense: ExpenseLike): Map<string, number> {
  const nets = new Map<string, number>();
  for (const { personId, paidAmount } of expense.payers as readonly Payer[]) {
    nets.set(personId, (nets.get(personId) ?? 0) + paidAmount);
  }
  for (const { personId, owedAmount } of expense.splits as readonly SplitShare[]) {
    nets.set(personId, (nets.get(personId) ?? 0) - owedAmount);
  }
  return nets;
}

/**
 * Pairwise debts inside one expense. Each debtor's debt is allocated to creditors in proportion
 * to what they are owed. Integer rounding keeps BOTH row sums (each debtor owes exactly their
 * net) and column sums (each creditor receives exactly their net), so pairwise balances always
 * add up to the per-person nets. Deterministic (people ordered by id).
 */
export function expenseDebts(expense: ExpenseLike): Debt[] {
  const nets = expenseNets(expense);
  const creditors = [...nets.entries()]
    .filter(([, value]) => value > 0)
    .sort(([a], [b]) => byId(a, b));
  const debtors = [...nets.entries()]
    .filter(([, value]) => value < 0)
    .map(([id, value]) => [id, -value] as [string, number])
    .sort(([a], [b]) => byId(a, b));
  if (creditors.length === 0 || debtors.length === 0) return [];

  const firstCreditor = creditors[0];
  const firstDebtor = debtors[0];
  if (creditors.length === 1 && firstCreditor) {
    return debtors.map(([from, amount]) => ({ from, to: firstCreditor[0], amount }));
  }
  if (debtors.length === 1 && firstDebtor) {
    return creditors.map(([to, amount]) => ({ from: firstDebtor[0], to, amount }));
  }

  const totalCredit = BigInt(creditors.reduce((acc, [, value]) => acc + value, 0));
  const matrix: bigint[][] = [];
  const cells: { d: number; c: number; remainder: bigint }[] = [];
  const rowNeed: bigint[] = [];
  const colNeed: bigint[] = creditors.map(([, value]) => BigInt(value));

  debtors.forEach(([, debt], d) => {
    const row: bigint[] = [];
    let rowSum = 0n;
    creditors.forEach(([, credit], c) => {
      const product = BigInt(debt) * BigInt(credit);
      const quotient = product / totalCredit;
      row.push(quotient);
      rowSum += quotient;
      colNeed[c] = (colNeed[c] ?? 0n) - quotient;
      cells.push({ d, c, remainder: product % totalCredit });
    });
    matrix.push(row);
    rowNeed.push(BigInt(debt) - rowSum);
  });

  cells.sort((a, b) =>
    a.remainder === b.remainder ? a.d - b.d || a.c - b.c : a.remainder > b.remainder ? -1 : 1,
  );
  const bump = (d: number, c: number) => {
    const row = matrix[d];
    if (!row) return;
    row[c] = (row[c] ?? 0n) + 1n;
    rowNeed[d] = (rowNeed[d] ?? 0n) - 1n;
    colNeed[c] = (colNeed[c] ?? 0n) - 1n;
  };
  for (const { d, c, remainder } of cells) {
    if (remainder > 0n && (rowNeed[d] ?? 0n) > 0n && (colNeed[c] ?? 0n) > 0n) bump(d, c);
  }
  // Fallback keeps sums exact in the rare case the greedy pass gets stuck.
  for (let d = 0; d < debtors.length; d++) {
    for (let c = 0; c < creditors.length && (rowNeed[d] ?? 0n) > 0n; c++) {
      while ((rowNeed[d] ?? 0n) > 0n && (colNeed[c] ?? 0n) > 0n) bump(d, c);
    }
  }

  const debts: Debt[] = [];
  matrix.forEach((row, d) => {
    row.forEach((value, c) => {
      const from = debtors[d]?.[0];
      const to = creditors[c]?.[0];
      if (value > 0n && from && to) debts.push({ from, to, amount: Number(value) });
    });
  });
  return debts;
}

export type CurrencyBalances = Map<CurrencyCode, number>;

function addTo(
  map: Map<string, CurrencyBalances>,
  personId: string,
  currency: string,
  delta: number,
) {
  if (delta === 0) return;
  let balances = map.get(personId);
  if (!balances) {
    balances = new Map();
    map.set(personId, balances);
  }
  balances.set(currency, (balances.get(currency) ?? 0) + delta);
}

/** Context key for expenses and settlements that are not part of any group. */
export const NO_GROUP = '';

/**
 * Maps every self id to one canonical self id (the smallest), so several "me" records act as a
 * single person. Using the same canonical id everywhere keeps debt simplification deterministic.
 */
export function selfCanonicalizer(selfIds: ReadonlySet<string>): (id: string) => string {
  const canonical = [...selfIds].sort(byId)[0];
  if (canonical === undefined || selfIds.size === 1) return (id) => id;
  return (id) => (selfIds.has(id) ? canonical : id);
}

interface GroupItems {
  expenses: ExpenseRecord[];
  settlements: SettlementRecord[];
}

/** Alive expenses and settlements bucketed by group (records outside groups are skipped). */
function itemsByGroup(
  expenses: readonly ExpenseRecord[],
  settlements: readonly SettlementRecord[],
): Map<string, GroupItems> {
  const result = new Map<string, GroupItems>();
  const bucket = (groupId: string) => {
    let items = result.get(groupId);
    if (!items) {
      items = { expenses: [], settlements: [] };
      result.set(groupId, items);
    }
    return items;
  };
  for (const expense of expenses) {
    if (!expense.deletedAt && expense.groupId) bucket(expense.groupId).expenses.push(expense);
  }
  for (const settlement of settlements) {
    if (!settlement.deletedAt && settlement.groupId) {
      bucket(settlement.groupId).settlements.push(settlement);
    }
  }
  return result;
}

/**
 * Balances between me (any id in `selfIds`) and every other person, split by context — a group
 * id, or `NO_GROUP` — and currency. Positive = they owe me; negative = I owe them.
 *
 * - Outside groups, every expense contributes its pairwise debts and settlements apply directly.
 * - Inside a group, the group's simplified debts are used (see `groupDebts`), so settling up
 *   along the group's suggested payments always brings everyone to zero.
 *
 * Deleted records are ignored and zero balances are dropped ("settled up" = no entry).
 */
export function balancesWithSelfByContext(
  selfIds: ReadonlySet<string>,
  expenses: readonly ExpenseRecord[],
  settlements: readonly SettlementRecord[],
): Map<string, Map<string, CurrencyBalances>> {
  const result = new Map<string, Map<string, CurrencyBalances>>();
  const add = (personId: string, context: string, currency: CurrencyCode, delta: number) => {
    if (delta === 0) return;
    let contexts = result.get(personId);
    if (!contexts) {
      contexts = new Map();
      result.set(personId, contexts);
    }
    let balances = contexts.get(context);
    if (!balances) {
      balances = new Map();
      contexts.set(context, balances);
    }
    balances.set(currency, (balances.get(currency) ?? 0) + delta);
  };
  const addDebt = (debt: Debt, context: string, currency: CurrencyCode) => {
    const fromSelf = selfIds.has(debt.from);
    const toSelf = selfIds.has(debt.to);
    if (fromSelf && !toSelf) add(debt.to, context, currency, -debt.amount);
    else if (toSelf && !fromSelf) add(debt.from, context, currency, debt.amount);
  };

  for (const expense of expenses) {
    if (expense.deletedAt || expense.groupId) continue;
    for (const debt of expenseDebts(expense)) addDebt(debt, NO_GROUP, expense.currency);
  }
  for (const settlement of settlements) {
    if (settlement.deletedAt || settlement.groupId) continue;
    // A settlement from A to B reduces what A owes B: it is a debt from B to A.
    addDebt(
      { from: settlement.toPersonId, to: settlement.fromPersonId, amount: settlement.amount },
      NO_GROUP,
      settlement.currency,
    );
  }
  const canonical = selfCanonicalizer(selfIds);
  for (const [groupId, items] of itemsByGroup(expenses, settlements)) {
    for (const [currency, debts] of groupDebts(items.expenses, items.settlements, canonical)) {
      for (const debt of debts) addDebt(debt, groupId, currency);
    }
  }

  for (const [personId, contexts] of result) {
    for (const [context, balances] of contexts) {
      for (const [currency, value] of balances) if (value === 0) balances.delete(currency);
      if (balances.size === 0) contexts.delete(context);
    }
    if (contexts.size === 0) result.delete(personId);
  }
  return result;
}

/**
 * Net balance between me (any id in `selfIds`) and every other person, per currency, across
 * all contexts. Positive = they owe me; negative = I owe them.
 */
export function balancesWithSelf(
  selfIds: ReadonlySet<string>,
  expenses: readonly ExpenseRecord[],
  settlements: readonly SettlementRecord[],
): Map<string, CurrencyBalances> {
  const result = new Map<string, CurrencyBalances>();
  for (const [personId, contexts] of balancesWithSelfByContext(selfIds, expenses, settlements)) {
    for (const balances of contexts.values()) {
      for (const [currency, value] of balances) addTo(result, personId, currency, value);
    }
  }
  // Contexts can cancel out (e.g. I owe them in a group, they owe me outside it).
  for (const [personId, balances] of result) {
    for (const [currency, value] of balances) if (value === 0) balances.delete(currency);
    if (balances.size === 0) result.delete(personId);
  }
  return result;
}

/** Net between me and one friend per currency (positive = they owe me). */
export function balanceWithPerson(
  selfIds: ReadonlySet<string>,
  personId: string,
  expenses: readonly ExpenseRecord[],
  settlements: readonly SettlementRecord[],
): CurrencyBalances {
  return balancesWithSelf(selfIds, expenses, settlements).get(personId) ?? new Map();
}

/** Totals across all friends: what I owe and what I'm owed, per currency. */
export function owedTotals(balances: Map<string, CurrencyBalances>): {
  iOwe: CurrencyBalances;
  owedToMe: CurrencyBalances;
} {
  const iOwe: CurrencyBalances = new Map();
  const owedToMe: CurrencyBalances = new Map();
  for (const perPerson of balances.values()) {
    for (const [currency, value] of perPerson) {
      if (value < 0) iOwe.set(currency, (iOwe.get(currency) ?? 0) - value);
      else if (value > 0) owedToMe.set(currency, (owedToMe.get(currency) ?? 0) + value);
    }
  }
  return { iOwe, owedToMe };
}

/**
 * Every member's overall net inside a set of expenses/settlements (e.g. a group), per currency.
 * Positive = the group owes them. A settlement from A to B raises A's net and lowers B's.
 */
export function netsByCurrency(
  expenses: readonly ExpenseRecord[],
  settlements: readonly SettlementRecord[],
  canonical: (id: string) => string = (id) => id,
): Map<CurrencyCode, Map<string, number>> {
  const result = new Map<CurrencyCode, Map<string, number>>();
  const add = (currency: string, personId: string, delta: number) => {
    let nets = result.get(currency);
    if (!nets) {
      nets = new Map();
      result.set(currency, nets);
    }
    const key = canonical(personId);
    nets.set(key, (nets.get(key) ?? 0) + delta);
  };
  for (const expense of expenses) {
    if (expense.deletedAt) continue;
    for (const [personId, net] of expenseNets(expense)) add(expense.currency, personId, net);
  }
  for (const settlement of settlements) {
    if (settlement.deletedAt) continue;
    add(settlement.currency, settlement.fromPersonId, settlement.amount);
    add(settlement.currency, settlement.toPersonId, -settlement.amount);
  }
  return result;
}

/**
 * Who owes whom inside a group, per currency: the members' nets simplified into as few
 * payments as possible (Splitwise-style "simplify debts"). These are the group's balances —
 * friend balances use them too, so recording these payments always settles everyone.
 */
export function groupDebts(
  expenses: readonly ExpenseRecord[],
  settlements: readonly SettlementRecord[],
  canonical: (id: string) => string = (id) => id,
): Map<CurrencyCode, Debt[]> {
  const result = new Map<CurrencyCode, Debt[]>();
  for (const [currency, nets] of netsByCurrency(expenses, settlements, canonical)) {
    const debts = simplifyDebts(nets);
    if (debts.length > 0) result.set(currency, debts);
  }
  return result;
}

/**
 * "Simplify debts": greedy matching of the largest debtor with the largest creditor. Produces at
 * most n−1 payments that settle everyone. Suggestions only — nothing is recorded automatically.
 */
export function simplifyDebts(nets: ReadonlyMap<string, number>): Debt[] {
  const creditors = [...nets.entries()]
    .filter(([, value]) => value > 0)
    .map(([id, value]) => ({ id, value }));
  const debtors = [...nets.entries()]
    .filter(([, value]) => value < 0)
    .map(([id, value]) => ({ id, value: -value }));
  const order = (a: { id: string; value: number }, b: { id: string; value: number }) =>
    b.value - a.value || byId(a.id, b.id);
  const payments: Debt[] = [];
  let guard = 0;
  while (creditors.length > 0 && debtors.length > 0 && guard++ < 10_000) {
    creditors.sort(order);
    debtors.sort(order);
    const creditor = creditors[0];
    const debtor = debtors[0];
    if (!creditor || !debtor) break;
    const amount = Math.min(creditor.value, debtor.value);
    if (amount > 0) payments.push({ from: debtor.id, to: creditor.id, amount });
    creditor.value -= amount;
    debtor.value -= amount;
    if (creditor.value === 0) creditors.shift();
    if (debtor.value === 0) debtors.shift();
  }
  return payments;
}

export interface LedgerEntry {
  /**
   * `groupAdjustment`: inside a group, balances follow the group's simplified debts, which can
   * differ from the sum of the pairwise effects of its expenses. One adjustment per group and
   * currency makes the running balance end at the real balance.
   */
  kind: 'expense' | 'settlement' | 'groupAdjustment';
  id: string;
  date: string;
  createdAt: string;
  currency: CurrencyCode;
  title: string;
  groupId: string | null;
  /** Change to the balance: positive = friend owes me more. */
  effect: number;
  /** Running balance in this currency after the entry. */
  balance: number;
  /** Amount paid by the friend / by me in this expense. */
  friendPaid: number;
  myPaid: number;
  /** Shares owed in this expense. */
  myShare: number;
  friendShare: number;
}

export interface LedgerSummary {
  currency: CurrencyCode;
  /** Expenses where the friend fronted money for me. */
  friendPaid: number;
  yourShare: number;
  /** Expenses where I fronted money for the friend. */
  youPaid: number;
  theirShare: number;
  settlementsFromYou: number;
  settlementsFromThem: number;
  /** Change from simplifying debts inside groups (positive = they owe me more). */
  groupAdjustment: number;
  /** Final net: positive = they owe me. */
  net: number;
}

/**
 * Ledger between me and a friend: every shared expense and settlement involving both of us,
 * oldest first, with a running balance per currency and the numbers needed for the
 * "They paid 20, your share 10; you paid 10, their share 2; net: you owe 8" breakdown.
 * Group activity adds a `groupAdjustment` entry where simplified group debts differ from the
 * pairwise history, so the final running balance always equals `balanceWithPerson`.
 */
export function personLedger(
  selfIds: ReadonlySet<string>,
  friendId: string,
  expenses: readonly ExpenseRecord[],
  settlements: readonly SettlementRecord[],
): { entries: LedgerEntry[]; summaries: LedgerSummary[] } {
  type Draft = Omit<LedgerEntry, 'balance'>;
  const drafts: Draft[] = [];
  const summaries = new Map<CurrencyCode, LedgerSummary>();
  const summaryFor = (currency: CurrencyCode) => {
    let summary = summaries.get(currency);
    if (!summary) {
      summary = {
        currency,
        friendPaid: 0,
        yourShare: 0,
        youPaid: 0,
        theirShare: 0,
        settlementsFromYou: 0,
        settlementsFromThem: 0,
        groupAdjustment: 0,
        net: 0,
      };
      summaries.set(currency, summary);
    }
    return summary;
  };

  for (const expense of expenses) {
    if (expense.deletedAt) continue;
    const involvesFriend =
      expense.payers.some((payer) => payer.personId === friendId) ||
      expense.splits.some((split) => split.personId === friendId);
    const involvesMe =
      expense.payers.some((payer) => selfIds.has(payer.personId)) ||
      expense.splits.some((split) => selfIds.has(split.personId));
    if (!involvesFriend || !involvesMe) continue;

    let iOweFriend = 0;
    let friendOwesMe = 0;
    for (const debt of expenseDebts(expense)) {
      if (selfIds.has(debt.from) && debt.to === friendId) iOweFriend += debt.amount;
      if (debt.from === friendId && selfIds.has(debt.to)) friendOwesMe += debt.amount;
    }
    const paidBy = (match: (id: string) => boolean) =>
      expense.payers.reduce(
        (acc, payer) => (match(payer.personId) ? acc + payer.paidAmount : acc),
        0,
      );
    const owedBy = (match: (id: string) => boolean) =>
      expense.splits.reduce(
        (acc, split) => (match(split.personId) ? acc + split.owedAmount : acc),
        0,
      );
    const friendPaid = paidBy((id) => id === friendId);
    const myPaid = paidBy((id) => selfIds.has(id));
    const friendShare = owedBy((id) => id === friendId);
    const myShare = owedBy((id) => selfIds.has(id));

    const summary = summaryFor(expense.currency);
    if (iOweFriend > 0) {
      summary.friendPaid += friendPaid;
      summary.yourShare += iOweFriend;
    }
    if (friendOwesMe > 0) {
      summary.youPaid += myPaid;
      summary.theirShare += friendOwesMe;
    }
    drafts.push({
      kind: 'expense',
      id: expense.id,
      date: expense.date,
      createdAt: expense.createdAt,
      currency: expense.currency,
      title: expense.description,
      groupId: expense.groupId,
      effect: friendOwesMe - iOweFriend,
      friendPaid,
      myPaid,
      myShare,
      friendShare,
    });
  }

  for (const settlement of settlements) {
    if (settlement.deletedAt) continue;
    const fromMe = selfIds.has(settlement.fromPersonId) && settlement.toPersonId === friendId;
    const fromFriend = settlement.fromPersonId === friendId && selfIds.has(settlement.toPersonId);
    if (!fromMe && !fromFriend) continue;
    const summary = summaryFor(settlement.currency);
    if (fromMe) summary.settlementsFromYou += settlement.amount;
    else summary.settlementsFromThem += settlement.amount;
    drafts.push({
      kind: 'settlement',
      id: settlement.id,
      date: settlement.date,
      createdAt: settlement.createdAt,
      currency: settlement.currency,
      title: settlement.note,
      groupId: settlement.groupId,
      effect: fromMe ? settlement.amount : -settlement.amount,
      friendPaid: fromFriend ? settlement.amount : 0,
      myPaid: fromMe ? settlement.amount : 0,
      myShare: 0,
      friendShare: 0,
    });
  }

  // Inside groups the real balance is the group's simplified debt between us. Add the
  // difference to the pairwise history as one adjustment per group and currency.
  const pairwiseByGroup = new Map<string, CurrencyBalances>();
  for (const draft of drafts) {
    if (!draft.groupId) continue;
    let sums = pairwiseByGroup.get(draft.groupId);
    if (!sums) {
      sums = new Map();
      pairwiseByGroup.set(draft.groupId, sums);
    }
    sums.set(draft.currency, (sums.get(draft.currency) ?? 0) + draft.effect);
  }
  const canonical = selfCanonicalizer(selfIds);
  for (const [groupId, items] of itemsByGroup(expenses, settlements)) {
    const debtsByCurrency = groupDebts(items.expenses, items.settlements, canonical);
    const pairwise = pairwiseByGroup.get(groupId) ?? new Map<CurrencyCode, number>();
    const currencies = new Set<CurrencyCode>([...debtsByCurrency.keys(), ...pairwise.keys()]);
    for (const currency of currencies) {
      let simplified = 0;
      for (const debt of debtsByCurrency.get(currency) ?? []) {
        if (debt.from === friendId && selfIds.has(debt.to)) simplified += debt.amount;
        else if (selfIds.has(debt.from) && debt.to === friendId) simplified -= debt.amount;
      }
      const adjustment = simplified - (pairwise.get(currency) ?? 0);
      if (adjustment === 0) continue;
      // Shown after the group's latest activity in this currency.
      let latest = { date: '', createdAt: '' };
      for (const item of [...items.expenses, ...items.settlements]) {
        if (item.currency !== currency) continue;
        if (
          item.date > latest.date ||
          (item.date === latest.date && item.createdAt > latest.createdAt)
        ) {
          latest = { date: item.date, createdAt: item.createdAt };
        }
      }
      summaryFor(currency).groupAdjustment += adjustment;
      drafts.push({
        kind: 'groupAdjustment',
        id: `${groupId}:${currency}`,
        date: latest.date,
        createdAt: latest.createdAt,
        currency,
        title: '',
        groupId,
        effect: adjustment,
        friendPaid: 0,
        myPaid: 0,
        myShare: 0,
        friendShare: 0,
      });
    }
  }

  const rank = (draft: Draft) => (draft.kind === 'groupAdjustment' ? 1 : 0);
  drafts.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      rank(a) - rank(b) ||
      a.createdAt.localeCompare(b.createdAt) ||
      byId(a.id, b.id),
  );
  const running = new Map<CurrencyCode, number>();
  const entries: LedgerEntry[] = drafts.map((draft) => {
    const balance = (running.get(draft.currency) ?? 0) + draft.effect;
    running.set(draft.currency, balance);
    return { ...draft, balance };
  });
  for (const summary of summaries.values()) summary.net = running.get(summary.currency) ?? 0;
  return { entries, summaries: [...summaries.values()] };
}
