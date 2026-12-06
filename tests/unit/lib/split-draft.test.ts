import { describe, expect, it } from 'vitest';
import { newBase, type SharedExpense } from '@/core/domain';
import { computeSplits, presetSplit } from '@/core/services/splits';
import { initialSplitDraft, previewSplit } from '@/features/people/split-draft';

const ME = '00000000-0000-4000-8000-00000000000a';
const FRIEND = '00000000-0000-4000-8000-00000000000b';
const IDS = [ME, FRIEND];

describe('split form round trips', () => {
  it('keeps the payer excluded when reopening and changing the total', () => {
    const preset = presetSplit(10000, IDS, { payerId: ME, kind: 'full' });
    const expense: SharedExpense = {
      ...newBase(crypto.randomUUID(), new Date('2026-03-15T00:00:00Z')),
      ...preset,
      totalAmount: 10000,
      currency: 'INR',
      date: '2026-03-15',
      description: 'Loan',
      notes: '',
      groupId: null,
      accountId: null,
      createdBy: ME,
      categoryId: null,
      splits: computeSplits(10000, { mode: preset.splitMode, inputs: preset.splitInputs }),
    };
    // Older full-amount expenses can omit the payer from splitInputs altogether.
    for (const inputs of [
      expense.splitInputs,
      expense.splitInputs.filter((input) => input.value > 0),
    ]) {
      const draft = initialSplitDraft(ME, { ...expense, splitInputs: inputs });
      const preview = previewSplit(draft, IDS, 22000, 'INR', 'en');
      expect(preview.error).toBeNull();
      expect(preview.payers).toEqual([{ personId: ME, paidAmount: 22000 }]);
      expect(preview.splits).toEqual([{ personId: FRIEND, owedAmount: 22000 }]);
    }
  });

  it('rejects incomplete and malformed contributions instead of replacing them with zero', () => {
    const draft = {
      ...initialSplitDraft(ME),
      multiple: true,
      paid: { [ME]: '60', [FRIEND]: '30' },
    };
    expect(previewSplit(draft, IDS, 10000, 'INR', 'en').error).toBe('payersMismatch');
    expect(
      previewSplit({ ...draft, paid: { [ME]: '100', [FRIEND]: 'oops' } }, IDS, 10000, 'INR', 'en')
        .error,
    ).toBe('invalidAmount');
    expect(
      previewSplit({ ...draft, paid: { [ME]: '60', [FRIEND]: '40' } }, IDS, 10000, 'INR', 'en')
        .error,
    ).toBeNull();
  });

  it('uses localized input, integer rounding and exact total validation', () => {
    const draft = {
      ...initialSplitDraft(ME),
      mode: 'exact' as const,
      values: { [ME]: '12,34', [FRIEND]: '7,66' },
    };
    expect(previewSplit(draft, IDS, 2000, 'EUR', 'de').splits).toEqual([
      { personId: ME, owedAmount: 1234 },
      { personId: FRIEND, owedAmount: 766 },
    ]);
    expect(previewSplit(draft, IDS, 2100, 'EUR', 'de').error).toBe('splitExactMismatch');
    const percent = {
      ...draft,
      mode: 'percent' as const,
      values: { [ME]: '33.33', [FRIEND]: '66.67' },
    };
    expect(previewSplit(percent, IDS, 100, 'USD', 'en').splits).toEqual([
      { personId: ME, owedAmount: 33 },
      { personId: FRIEND, owedAmount: 67 },
    ]);
  });
});
