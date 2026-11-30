import { describe, expect, it } from 'vitest';
import type { Settlement, SharedExpense } from '@/core/domain';
import { DomainError } from '@/core/domain';
import {
  balanceWithPerson,
  balancesWithSelf,
  computeSplits,
  defaultSplitInputs,
  expenseDebts,
  expenseNets,
  netsByCurrency,
  normalizePayers,
  owedTotals,
  personLedger,
  simplifyDebts,
} from '@/core/services/splits';

const ME = '00000000-0000-4000-8000-00000000000a';
const FRIEND = '00000000-0000-4000-8000-00000000000b';
const C = '00000000-0000-4000-8000-00000000000c';
const D = '00000000-0000-4000-8000-00000000000d';
const SELF = new Set([ME]);

let seq = 0;
function expense(
  partial: Partial<SharedExpense> & Pick<SharedExpense, 'payers' | 'splits' | 'totalAmount'>,
): SharedExpense {
  seq++;
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    createdAt: `2026-03-01T10:00:${String(seq % 60).padStart(2, '0')}.000Z`,
    updatedAt: '2026-03-01T10:00:00.000Z',
    deletedAt: null,
    schemaVersion: 1,
    groupId: null,
    date: '2026-03-01',
    description: `Expense ${seq}`,
    categoryId: null,
    currency: 'INR',
    splitMode: 'exact',
    splitInputs: [],
    notes: '',
    accountId: null,
    createdBy: ME,
    ...partial,
  };
}

function settlement(
  partial: Partial<Settlement> & Pick<Settlement, 'fromPersonId' | 'toPersonId' | 'amount'>,
): Settlement {
  seq++;
  return {
    id: `10000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    createdAt: '2026-03-05T10:00:00.000Z',
    updatedAt: '2026-03-05T10:00:00.000Z',
    deletedAt: null,
    schemaVersion: 1,
    currency: 'INR',
    date: '2026-03-05',
    note: '',
    accountId: null,
    groupId: null,
    ...partial,
  };
}

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    return error instanceof DomainError ? error.code : 'not-domain-error';
  }
  return undefined;
}

describe('computeSplits', () => {
  it('splits equally with largest-remainder rounding (10.00 / 3)', () => {
    const shares = computeSplits(1000, {
      mode: 'equal',
      inputs: [ME, FRIEND, C].map((personId) => ({ personId, value: 1 })),
    });
    expect(shares.map((share) => share.owedAmount)).toEqual([334, 333, 333]);
  });

  it('supports exact amounts and reports the difference when they do not add up', () => {
    expect(
      computeSplits(1000, {
        mode: 'exact',
        inputs: [
          { personId: ME, value: 800 },
          { personId: FRIEND, value: 200 },
        ],
      }),
    ).toEqual([
      { personId: ME, owedAmount: 800 },
      { personId: FRIEND, owedAmount: 200 },
    ]);
    expect(
      codeOf(() => computeSplits(1000, { mode: 'exact', inputs: [{ personId: ME, value: 900 }] })),
    ).toBe('splitExactMismatch');
  });

  it('supports percentages in basis points', () => {
    const shares = computeSplits(999, {
      mode: 'percent',
      inputs: [
        { personId: ME, value: 5000 },
        { personId: FRIEND, value: 3000 },
        { personId: C, value: 2000 },
      ],
    });
    expect(shares.reduce((acc, share) => acc + share.owedAmount, 0)).toBe(999);
    // Remainders .5/.7/.8 → the two leftover units go to the 20% and 30% shares.
    expect(shares.map((share) => share.owedAmount)).toEqual([499, 300, 200]);
    expect(
      codeOf(() =>
        computeSplits(1000, { mode: 'percent', inputs: [{ personId: ME, value: 9000 }] }),
      ),
    ).toBe('splitPercentMismatch');
  });

  it('supports shares (including fractional) and adjustments', () => {
    expect(
      computeSplits(900, {
        mode: 'shares',
        inputs: [
          { personId: ME, value: 1 },
          { personId: FRIEND, value: 2 },
        ],
      }).map((share) => share.owedAmount),
    ).toEqual([300, 600]);
    expect(
      computeSplits(1000, {
        mode: 'shares',
        inputs: [
          { personId: ME, value: 1.5 },
          { personId: FRIEND, value: 0.5 },
        ],
      }).map((share) => share.owedAmount),
    ).toEqual([750, 250]);
    expect(
      computeSplits(1000, {
        mode: 'adjustment',
        inputs: [
          { personId: ME, value: 100 },
          { personId: FRIEND, value: 0 },
          { personId: C, value: 0 },
        ],
      }).map((share) => share.owedAmount),
    ).toEqual([400, 300, 300]);
    expect(
      codeOf(() =>
        computeSplits(100, { mode: 'adjustment', inputs: [{ personId: ME, value: 200 }] }),
      ),
    ).toBe('splitAdjustmentTooLarge');
  });

  it('rejects duplicates, empty and zero-share splits', () => {
    expect(
      codeOf(() =>
        computeSplits(100, {
          mode: 'equal',
          inputs: [
            { personId: ME, value: 1 },
            { personId: ME, value: 1 },
          ],
        }),
      ),
    ).toBe('splitDuplicatePerson');
    expect(codeOf(() => computeSplits(100, { mode: 'equal', inputs: [] }))).toBe(
      'splitNoParticipants',
    );
    expect(
      codeOf(() => computeSplits(100, { mode: 'shares', inputs: [{ personId: ME, value: 0 }] })),
    ).toBe('splitSharesZero');
    expect(
      codeOf(() => computeSplits(0, { mode: 'equal', inputs: [{ personId: ME, value: 1 }] })),
    ).toBe('invalidAmount');
  });

  it('validates payers sum to the total', () => {
    expect(
      normalizePayers(1000, [
        { personId: ME, paidAmount: 1000 },
        { personId: FRIEND, paidAmount: 0 },
      ]),
    ).toEqual([{ personId: ME, paidAmount: 1000 }]);
    expect(codeOf(() => normalizePayers(1000, [{ personId: ME, paidAmount: 900 }]))).toBe(
      'payersMismatch',
    );
    expect(codeOf(() => normalizePayers(1000, [{ personId: ME, paidAmount: 0 }]))).toBe(
      'payersRequired',
    );
  });

  it('creates sensible default inputs per mode', () => {
    expect(defaultSplitInputs('percent', [ME, FRIEND, C], 0).map((input) => input.value)).toEqual([
      3334, 3333, 3333,
    ]);
    expect(defaultSplitInputs('exact', [ME, FRIEND], 1001).map((input) => input.value)).toEqual([
      501, 500,
    ]);
  });
});

describe('balances', () => {
  it('REQUIRED: friend paid 20 (my share 10); I paid 10 (friend share 2) → I owe the friend 8', () => {
    const friendPaid = expense({
      totalAmount: 2000,
      payers: [{ personId: FRIEND, paidAmount: 2000 }],
      splits: [
        { personId: ME, owedAmount: 1000 },
        { personId: FRIEND, owedAmount: 1000 },
      ],
    });
    const iPaid = expense({
      totalAmount: 1000,
      payers: [{ personId: ME, paidAmount: 1000 }],
      splits: [
        { personId: ME, owedAmount: 800 },
        { personId: FRIEND, owedAmount: 200 },
      ],
    });
    // Per expense, net = paid − owed.
    expect(expenseNets(friendPaid).get(ME)).toBe(-1000);
    expect(expenseNets(iPaid).get(ME)).toBe(200);

    const balance = balanceWithPerson(SELF, FRIEND, [friendPaid, iPaid], []);
    expect(balance.get('INR')).toBe(-800); // negative = I owe them 8.00

    const { summaries } = personLedger(SELF, FRIEND, [friendPaid, iPaid], []);
    expect(summaries).toEqual([
      {
        currency: 'INR',
        friendPaid: 2000,
        yourShare: 1000,
        youPaid: 1000,
        theirShare: 200,
        settlementsFromYou: 0,
        settlementsFromThem: 0,
        net: -800,
      },
    ]);
  });

  it('settlements reduce balances (full and partial)', () => {
    const e = expense({
      totalAmount: 2000,
      payers: [{ personId: FRIEND, paidAmount: 2000 }],
      splits: [
        { personId: ME, owedAmount: 1000 },
        { personId: FRIEND, owedAmount: 1000 },
      ],
    });
    const partial = settlement({ fromPersonId: ME, toPersonId: FRIEND, amount: 400 });
    expect(balanceWithPerson(SELF, FRIEND, [e], [partial]).get('INR')).toBe(-600);
    const rest = settlement({ fromPersonId: ME, toPersonId: FRIEND, amount: 600 });
    expect(balancesWithSelf(SELF, [e], [partial, rest]).has(FRIEND)).toBe(false); // settled up
    const overpay = settlement({ fromPersonId: FRIEND, toPersonId: ME, amount: 300 });
    expect(balanceWithPerson(SELF, FRIEND, [e], [partial, rest, overpay]).get('INR')).toBe(-300);
  });

  it('keeps currencies separate and ignores deleted records', () => {
    const inr = expense({
      totalAmount: 1000,
      payers: [{ personId: ME, paidAmount: 1000 }],
      splits: [{ personId: FRIEND, owedAmount: 1000 }],
    });
    const usd = expense({
      currency: 'USD',
      totalAmount: 500,
      payers: [{ personId: FRIEND, paidAmount: 500 }],
      splits: [{ personId: ME, owedAmount: 500 }],
    });
    const deleted = expense({
      deletedAt: '2026-03-02T00:00:00.000Z',
      totalAmount: 999,
      payers: [{ personId: FRIEND, paidAmount: 999 }],
      splits: [{ personId: ME, owedAmount: 999 }],
    });
    const balance = balanceWithPerson(SELF, FRIEND, [inr, usd, deleted], []);
    expect(balance.get('INR')).toBe(1000);
    expect(balance.get('USD')).toBe(-500);
    const totals = owedTotals(balancesWithSelf(SELF, [inr, usd], []));
    expect(totals.owedToMe.get('INR')).toBe(1000);
    expect(totals.iOwe.get('USD')).toBe(500);
  });

  it('treats several self records as one "me"', () => {
    const otherSelf = '00000000-0000-4000-8000-0000000000ee';
    const e = expense({
      totalAmount: 900,
      payers: [{ personId: otherSelf, paidAmount: 900 }],
      splits: [
        { personId: ME, owedAmount: 300 },
        { personId: otherSelf, owedAmount: 300 },
        { personId: FRIEND, owedAmount: 300 },
      ],
    });
    expect(balanceWithPerson(new Set([ME, otherSelf]), FRIEND, [e], []).get('INR')).toBe(300);
  });

  it('allocates multi-payer debts so row and column sums are exact', () => {
    const e = expense({
      totalAmount: 1000,
      payers: [
        { personId: ME, paidAmount: 700 },
        { personId: FRIEND, paidAmount: 300 },
      ],
      splits: [
        { personId: ME, owedAmount: 250 },
        { personId: FRIEND, owedAmount: 250 },
        { personId: C, owedAmount: 250 },
        { personId: D, owedAmount: 250 },
      ],
    });
    const debts = expenseDebts(e);
    const received = (id: string) =>
      debts.filter((debt) => debt.to === id).reduce((a, d) => a + d.amount, 0);
    const paid = (id: string) =>
      debts.filter((debt) => debt.from === id).reduce((a, d) => a + d.amount, 0);
    expect(received(ME)).toBe(450);
    expect(received(FRIEND)).toBe(50);
    expect(paid(C)).toBe(250);
    expect(paid(D)).toBe(250);
  });

  it('pairwise debts always match per-person nets (randomized)', () => {
    let state = 42;
    const rand = (n: number) => {
      state = (state * 1103515245 + 12345) % 2 ** 31;
      return state % n;
    };
    const people = [ME, FRIEND, C, D, '00000000-0000-4000-8000-0000000000ff'];
    for (let round = 0; round < 300; round++) {
      const total = 1 + rand(100_000);
      const payerCount = 1 + rand(3);
      const payerIds = people.slice(0, payerCount);
      const paid = computeSplits(total, {
        mode: 'shares',
        inputs: payerIds.map((personId) => ({ personId, value: 1 + rand(5) })),
      });
      const splitIds = people.slice(rand(2), 2 + rand(4));
      const owed = computeSplits(total, {
        mode: 'shares',
        inputs: splitIds.map((personId) => ({ personId, value: rand(4) + 1 })),
      });
      const e = expense({
        totalAmount: total,
        payers: paid.map((share) => ({ personId: share.personId, paidAmount: share.owedAmount })),
        splits: owed,
      });
      const nets = expenseNets(e);
      const debts = expenseDebts(e);
      for (const [personId, net] of nets) {
        const inflow = debts
          .filter((debt) => debt.to === personId)
          .reduce((a, d) => a + d.amount, 0);
        const outflow = debts
          .filter((debt) => debt.from === personId)
          .reduce((a, d) => a + d.amount, 0);
        expect(inflow - outflow).toBe(net);
      }
      debts.forEach((debt) => expect(Number.isInteger(debt.amount) && debt.amount > 0).toBe(true));
    }
  });

  it('computes group nets with settlements', () => {
    const e = expense({
      totalAmount: 900,
      payers: [{ personId: ME, paidAmount: 900 }],
      splits: [ME, FRIEND, C].map((personId) => ({ personId, owedAmount: 300 })),
    });
    const s = settlement({ fromPersonId: FRIEND, toPersonId: ME, amount: 300 });
    const nets = netsByCurrency([e], [s]).get('INR');
    expect(nets?.get(ME)).toBe(300);
    expect(nets?.get(FRIEND)).toBe(0);
    expect(nets?.get(C)).toBe(-300);
  });
});

describe('simplifyDebts', () => {
  it('collapses chains into fewer payments', () => {
    // A owes B 10, B owes C 10 → A pays C 10.
    const nets = new Map([
      ['A', -1000],
      ['B', 0],
      ['C', 1000],
    ]);
    expect(simplifyDebts(nets)).toEqual([{ from: 'A', to: 'C', amount: 1000 }]);
  });

  it('settles everyone with at most n-1 payments', () => {
    const nets = new Map([
      ['A', -500],
      ['B', -300],
      ['C', 600],
      ['D', 200],
    ]);
    const payments = simplifyDebts(nets);
    expect(payments.length).toBeLessThanOrEqual(3);
    const after = new Map(nets);
    for (const payment of payments) {
      after.set(payment.from, (after.get(payment.from) ?? 0) + payment.amount);
      after.set(payment.to, (after.get(payment.to) ?? 0) - payment.amount);
    }
    expect([...after.values()].every((value) => value === 0)).toBe(true);
  });
});

describe('personLedger', () => {
  it('lists entries oldest first with a running balance', () => {
    const first = expense({
      date: '2026-03-01',
      totalAmount: 2000,
      payers: [{ personId: FRIEND, paidAmount: 2000 }],
      splits: [
        { personId: ME, owedAmount: 1000 },
        { personId: FRIEND, owedAmount: 1000 },
      ],
    });
    const second = expense({
      date: '2026-03-03',
      totalAmount: 1000,
      payers: [{ personId: ME, paidAmount: 1000 }],
      splits: [
        { personId: ME, owedAmount: 800 },
        { personId: FRIEND, owedAmount: 200 },
      ],
    });
    const pay = settlement({
      fromPersonId: ME,
      toPersonId: FRIEND,
      amount: 800,
      date: '2026-03-06',
    });
    const unrelated = expense({
      totalAmount: 500,
      payers: [{ personId: C, paidAmount: 500 }],
      splits: [{ personId: D, owedAmount: 500 }],
    });
    const { entries } = personLedger(SELF, FRIEND, [second, first, unrelated], [pay]);
    expect(entries.map((entry) => [entry.kind, entry.effect, entry.balance])).toEqual([
      ['expense', -1000, -1000],
      ['expense', 200, -800],
      ['settlement', 800, 0],
    ]);
  });
});
