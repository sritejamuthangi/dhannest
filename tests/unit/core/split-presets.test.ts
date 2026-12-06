import { describe, expect, it } from 'vitest';
import { DomainError } from '@/core/domain';
import { computeSplits, detectPreset, presetSplit } from '@/core/services/splits';

const ME = '00000000-0000-4000-8000-00000000000a';
const PRIYA = '00000000-0000-4000-8000-00000000000b';
const RAVI = '00000000-0000-4000-8000-00000000000c';

function owed(total: number, participants: string[], payerId: string, kind: 'equal' | 'full') {
  const split = presetSplit(total, participants, { payerId, kind });
  return {
    split,
    shares: Object.fromEntries(
      computeSplits(total, { mode: split.splitMode, inputs: split.splitInputs }).map((share) => [
        share.personId,
        share.owedAmount,
      ]),
    ),
  };
}

describe('split presets (one friend)', () => {
  it('you paid, split equally', () => {
    const { split, shares } = owed(90_000, [ME, PRIYA], ME, 'equal');
    expect(split.payers).toEqual([{ personId: ME, paidAmount: 90_000 }]);
    expect(split.splitMode).toBe('equal');
    expect(shares).toEqual({ [ME]: 45_000, [PRIYA]: 45_000 });
  });

  it('you paid, Priya owes the full amount', () => {
    const { split, shares } = owed(90_000, [ME, PRIYA], ME, 'full');
    expect(split.payers).toEqual([{ personId: ME, paidAmount: 90_000 }]);
    expect(shares).toEqual({ [PRIYA]: 90_000 });
  });

  it('Priya paid, split equally', () => {
    const { split, shares } = owed(90_001, [ME, PRIYA], PRIYA, 'equal');
    expect(split.payers).toEqual([{ personId: PRIYA, paidAmount: 90_001 }]);
    // Largest remainder by input order: the first participant gets the extra minor unit.
    expect(shares).toEqual({ [ME]: 45_001, [PRIYA]: 45_000 });
  });

  it('Priya paid, you owe the full amount', () => {
    const { split, shares } = owed(90_000, [ME, PRIYA], PRIYA, 'full');
    expect(split.payers).toEqual([{ personId: PRIYA, paidAmount: 90_000 }]);
    expect(shares).toEqual({ [ME]: 90_000 });
  });
});

describe('split presets (groups)', () => {
  it('rejects invalid money while allowing an unfinished zero-total draft', () => {
    for (const total of [-1, 0.5, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => presetSplit(total, [ME, PRIYA], { payerId: ME, kind: 'equal' })).toThrow(
        DomainError,
      );
    }
    expect(presetSplit(0, [ME, PRIYA], { payerId: ME, kind: 'equal' }).payers[0]?.paidAmount).toBe(
      0,
    );
  });
  it('everyone else owes it all, split equally between them', () => {
    const { shares } = owed(90_000, [ME, PRIYA, RAVI], PRIYA, 'full');
    expect(shares).toEqual({ [ME]: 45_000, [RAVI]: 45_000 });
  });

  it('adds a payer who is not listed as a participant', () => {
    const split = presetSplit(30_000, [ME, RAVI], { payerId: PRIYA, kind: 'equal' });
    expect(split.splitInputs.map((input) => input.personId)).toEqual([PRIYA, ME, RAVI]);
  });

  it('ignores duplicate participants', () => {
    const split = presetSplit(30_000, [ME, PRIYA, ME], { payerId: ME, kind: 'equal' });
    expect(split.splitInputs).toHaveLength(2);
  });

  it('rejects a split with nobody else in it', () => {
    expect(() => presetSplit(1_000, [ME], { payerId: ME, kind: 'full' })).toThrow(DomainError);
    expect(() => presetSplit(1_000, [ME], { payerId: ME, kind: 'equal' })).toThrow(DomainError);
  });
});

describe('detectPreset', () => {
  it('has no quick choice when a payer or another participant is missing', () => {
    expect(detectPreset({ payers: [], splitMode: 'equal', splitInputs: [] })).toBeNull();
    expect(
      detectPreset({
        payers: [{ personId: ME, paidAmount: 100 }],
        splitMode: 'equal',
        splitInputs: [{ personId: ME, value: 1 }],
      }),
    ).toBeNull();
    expect(
      detectPreset({
        payers: [{ personId: ME, paidAmount: 100 }],
        splitMode: 'equal',
        splitInputs: [{ personId: PRIYA, value: 1 }],
      }),
    ).toEqual({ payerId: ME, kind: 'full' });
  });
  it('round-trips every preset', () => {
    for (const payerId of [ME, PRIYA]) {
      for (const kind of ['equal', 'full'] as const) {
        const split = presetSplit(12_000, [ME, PRIYA, RAVI], { payerId, kind });
        expect(detectPreset(split)).toEqual({ payerId, kind });
      }
    }
  });

  it('treats several payers, other modes and partial splits as custom', () => {
    expect(
      detectPreset({
        payers: [
          { personId: ME, paidAmount: 500 },
          { personId: PRIYA, paidAmount: 500 },
        ],
        splitMode: 'equal',
        splitInputs: [
          { personId: ME, value: 1 },
          { personId: PRIYA, value: 1 },
        ],
      }),
    ).toBeNull();
    expect(
      detectPreset({
        payers: [{ personId: ME, paidAmount: 1_000 }],
        splitMode: 'exact',
        splitInputs: [
          { personId: ME, value: 800 },
          { personId: PRIYA, value: 200 },
        ],
      }),
    ).toBeNull();
    expect(
      detectPreset({
        payers: [{ personId: ME, paidAmount: 1_000 }],
        splitMode: 'equal',
        splitInputs: [
          { personId: ME, value: 1 },
          { personId: PRIYA, value: 1 },
          { personId: RAVI, value: 0 },
        ],
      }),
    ).toBeNull();
  });

  it('ignores payers with a zero amount', () => {
    expect(
      detectPreset({
        payers: [
          { personId: ME, paidAmount: 1_000 },
          { personId: PRIYA, paidAmount: 0 },
        ],
        splitMode: 'equal',
        splitInputs: [
          { personId: ME, value: 0 },
          { personId: PRIYA, value: 1 },
        ],
      }),
    ).toEqual({ payerId: ME, kind: 'full' });
  });
});
