import type { Payer, SplitInput, SplitMode, SplitShare } from '@/core/domain/entities';
import { DomainError } from '@/core/domain/errors';
import { allocateLargestRemainder, splitEvenly } from '@/core/domain/money';

/** 100% expressed in basis points. */
export const PERCENT_SCALE = 10_000;

export interface SplitRequest {
  mode: SplitMode;
  /**
   * Inputs per person, interpreted by mode:
   * - equal: participants (any non-zero value includes the person)
   * - exact: owed minor units
   * - percent: basis points (25% = 2500)
   * - shares: share count (may be fractional, e.g. 1.5)
   * - adjustment: extra minor units added on top of an equal split
   */
  inputs: readonly SplitInput[];
}

function assertUniquePeople(ids: readonly string[]): void {
  if (new Set(ids).size !== ids.length) throw new DomainError('splitDuplicatePerson');
}

function assertTotal(total: number): void {
  if (!Number.isSafeInteger(total) || total <= 0) throw new DomainError('invalidAmount');
}

/**
 * Computes how much each person owes for an expense. Results always sum exactly to `total`
 * (largest-remainder rounding, deterministic by input order). People who owe 0 are omitted.
 */
export function computeSplits(total: number, request: SplitRequest): SplitShare[] {
  assertTotal(total);
  const { mode, inputs } = request;
  assertUniquePeople(inputs.map((input) => input.personId));

  let amounts: number[];
  let people: string[];

  switch (mode) {
    case 'equal': {
      people = inputs.filter((input) => input.value !== 0).map((input) => input.personId);
      if (people.length === 0) throw new DomainError('splitNoParticipants');
      amounts = splitEvenly(total, people.length);
      break;
    }
    case 'exact': {
      people = inputs.map((input) => input.personId);
      amounts = inputs.map((input) => input.value);
      if (amounts.some((value) => !Number.isSafeInteger(value) || value < 0)) {
        throw new DomainError('splitNegative');
      }
      const sum = amounts.reduce((acc, value) => acc + value, 0);
      if (sum !== total) throw new DomainError('splitExactMismatch', { difference: total - sum });
      break;
    }
    case 'percent': {
      people = inputs.map((input) => input.personId);
      const basisPoints = inputs.map((input) => input.value);
      if (basisPoints.some((value) => !Number.isInteger(value) || value < 0)) {
        throw new DomainError('splitNegative');
      }
      const sum = basisPoints.reduce((acc, value) => acc + value, 0);
      if (sum !== PERCENT_SCALE) {
        throw new DomainError('splitPercentMismatch', { difference: PERCENT_SCALE - sum });
      }
      amounts = allocateLargestRemainder(total, basisPoints);
      break;
    }
    case 'shares': {
      people = inputs.map((input) => input.personId);
      const shares = inputs.map((input) => input.value);
      if (shares.some((value) => !Number.isFinite(value) || value < 0)) {
        throw new DomainError('splitNegative');
      }
      if (shares.every((value) => value === 0)) throw new DomainError('splitSharesZero');
      amounts = allocateLargestRemainder(total, shares);
      break;
    }
    case 'adjustment': {
      people = inputs.map((input) => input.personId);
      if (people.length === 0) throw new DomainError('splitNoParticipants');
      const adjustments = inputs.map((input) => input.value);
      if (adjustments.some((value) => !Number.isSafeInteger(value) || value < 0)) {
        throw new DomainError('splitNegative');
      }
      const base = total - adjustments.reduce((acc, value) => acc + value, 0);
      if (base < 0) throw new DomainError('splitAdjustmentTooLarge');
      const equalParts = splitEvenly(base, people.length);
      amounts = equalParts.map((part, index) => part + (adjustments[index] ?? 0));
      break;
    }
    default: {
      const exhaustive: never = mode;
      throw new DomainError('validation', { mode: String(exhaustive) });
    }
  }

  const shares: SplitShare[] = [];
  people.forEach((personId, index) => {
    const owedAmount = amounts[index] ?? 0;
    if (owedAmount > 0) shares.push({ personId, owedAmount });
  });
  if (shares.length === 0) throw new DomainError('splitNoParticipants');
  return shares;
}

/** Validates payers: at least one, no duplicates, non-negative, summing to the total. */
export function normalizePayers(total: number, payers: readonly Payer[]): Payer[] {
  assertTotal(total);
  assertUniquePeople(payers.map((payer) => payer.personId));
  if (payers.some((payer) => !Number.isSafeInteger(payer.paidAmount) || payer.paidAmount < 0)) {
    throw new DomainError('splitNegative');
  }
  const nonZero = payers.filter((payer) => payer.paidAmount > 0);
  if (nonZero.length === 0) throw new DomainError('payersRequired');
  const sum = nonZero.reduce((acc, payer) => acc + payer.paidAmount, 0);
  if (sum !== total) throw new DomainError('payersMismatch', { difference: total - sum });
  return nonZero.map((payer) => ({ personId: payer.personId, paidAmount: payer.paidAmount }));
}

/** Default inputs when switching modes in the editor (even distribution). */
export function defaultSplitInputs(
  mode: SplitMode,
  personIds: readonly string[],
  total: number,
): SplitInput[] {
  const count = personIds.length;
  if (count === 0) return [];
  switch (mode) {
    case 'equal':
    case 'shares':
      return personIds.map((personId) => ({ personId, value: 1 }));
    case 'adjustment':
      return personIds.map((personId) => ({ personId, value: 0 }));
    case 'percent': {
      const parts = allocateLargestRemainder(
        PERCENT_SCALE,
        personIds.map(() => 1),
      );
      return personIds.map((personId, index) => ({ personId, value: parts[index] ?? 0 }));
    }
    case 'exact': {
      const parts = total > 0 ? splitEvenly(total, count) : personIds.map(() => 0);
      return personIds.map((personId, index) => ({ personId, value: parts[index] ?? 0 }));
    }
    default:
      return [];
  }
}
