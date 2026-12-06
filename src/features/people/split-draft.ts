import {
  DomainError,
  isDomainError,
  parseAmount,
  parseDecimal,
  toInputString,
  type CurrencyCode,
  type DomainErrorCode,
  type Payer,
  type SharedExpense,
  type SplitInput,
  type SplitMode,
  type SplitShare,
} from '@/core/domain';
import { computeSplits, normalizePayers } from '@/core/services/splits';

/** Text is kept verbatim while typing; only validated minor units reach a service. */
export interface SplitDraft {
  payerId: string;
  multiple: boolean;
  paid: Record<string, string>;
  mode: SplitMode;
  values: Record<string, string>;
  excluded: string[];
}

export function splitValueText(mode: SplitMode, value: number, currency: CurrencyCode): string {
  if (mode === 'percent') return String(value / 100);
  if (mode === 'shares') return String(value);
  if (mode === 'equal') return '';
  return toInputString(value, currency);
}

export function initialSplitDraft(selfId: string, expense?: SharedExpense | null): SplitDraft {
  return {
    payerId: expense?.payers[0]?.personId ?? selfId,
    multiple: (expense?.payers.length ?? 0) > 1,
    paid: Object.fromEntries(
      expense?.payers.map(({ personId, paidAmount }) => [
        personId,
        toInputString(paidAmount, expense.currency),
      ]) ?? [],
    ),
    mode: expense?.splitMode ?? 'equal',
    values: Object.fromEntries(
      expense?.splitInputs.map(({ personId, value }) => [
        personId,
        splitValueText(expense.splitMode, value, expense.currency),
      ]) ?? [],
    ),
    excluded:
      expense?.splitMode === 'equal'
        ? [
            ...new Set(
              [...expense.payers, ...expense.splits, ...expense.splitInputs].map(
                ({ personId }) => personId,
              ),
            ),
          ].filter(
            (id) =>
              !expense.splitInputs.some((input) => input.personId === id && input.value !== 0),
          )
        : [],
  };
}

export function splitDraftInputs(
  draft: SplitDraft,
  ids: readonly string[],
  currency: CurrencyCode,
  locale: string,
): SplitInput[] {
  return ids.map((personId) => {
    if (draft.mode === 'equal') {
      return { personId, value: draft.excluded.includes(personId) ? 0 : 1 };
    }
    const text = draft.values[personId]?.trim() ?? '';
    let value: number | null;
    if (!text) value = 0;
    else if (draft.mode === 'shares') value = parseDecimal(text, locale);
    else if (draft.mode === 'percent') {
      const decimal = parseDecimal(text, locale);
      value = decimal === null ? null : Math.round(decimal * 100);
    } else value = parseAmount(text, currency, locale);
    if (value === null || value < 0) throw new DomainError('validation');
    return { personId, value };
  });
}

export interface SplitPreview {
  payers: Payer[];
  splits: SplitShare[];
  inputs: SplitInput[];
  error: DomainErrorCode | null;
}

/** Paid and owed totals are checked independently so a partial entry still has a useful preview. */
export function previewSplit(
  draft: SplitDraft,
  ids: readonly string[],
  total: number | null,
  currency: CurrencyCode,
  locale: string,
): SplitPreview {
  const result: SplitPreview = { payers: [], splits: [], inputs: [], error: null };
  if (!total || total <= 0) return result;
  try {
    result.inputs = splitDraftInputs(draft, ids, currency, locale);
    result.splits = computeSplits(total, { mode: draft.mode, inputs: result.inputs });
  } catch (error) {
    result.error = isDomainError(error) ? error.code : 'validation';
  }
  try {
    if (!draft.multiple) {
      if (!ids.includes(draft.payerId)) throw new DomainError('payersRequired');
      result.payers = [{ personId: draft.payerId, paidAmount: total }];
    } else {
      result.payers = ids.map((personId) => {
        const text = draft.paid[personId]?.trim() ?? '';
        const amount = text ? parseAmount(text, currency, locale) : 0;
        if (amount === null || amount < 0) throw new DomainError('invalidAmount');
        return { personId, paidAmount: amount };
      });
    }
    result.payers = normalizePayers(total, result.payers);
  } catch (error) {
    result.error ??= isDomainError(error) ? error.code : 'validation';
  }
  return result;
}
