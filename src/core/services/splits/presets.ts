import type { Payer, SplitInput, SplitMode } from '@/core/domain/entities';
import { DomainError } from '@/core/domain/errors';

/**
 * Splitwise-style quick choices for an expense with one payer:
 * - `equal`: the payer paid and everyone, the payer included, splits equally;
 * - `full`: the payer paid and the others owe the full amount (split equally between them).
 *
 * With one friend this gives the four classic options: "You paid, split equally",
 * "You paid, Priya owes the full amount", "Priya paid, split equally" and
 * "Priya paid, you owe the full amount".
 */
export type SplitPresetKind = 'equal' | 'full';

export interface SplitPreset {
  payerId: string;
  kind: SplitPresetKind;
}

export interface PresetSplit {
  payers: Payer[];
  splitMode: SplitMode;
  splitInputs: SplitInput[];
}

/**
 * Payers and equal-split inputs for a preset. Participants keep their order; the payer is added
 * first when missing. Zero is allowed for an unfinished editor draft; saving still requires a
 * positive total. Throws `splitNoParticipants` when nobody would owe anything.
 */
export function presetSplit(
  total: number,
  participantIds: readonly string[],
  preset: SplitPreset,
): PresetSplit {
  if (!Number.isSafeInteger(total) || total < 0) throw new DomainError('invalidAmount');
  const ids = [...new Set(participantIds)];
  if (!ids.includes(preset.payerId)) ids.unshift(preset.payerId);
  const splitInputs = ids.map((personId) => ({
    personId,
    value: preset.kind === 'full' && personId === preset.payerId ? 0 : 1,
  }));
  const owing = splitInputs.filter((input) => input.value !== 0);
  if (owing.length === 0 || (preset.kind === 'equal' && ids.length < 2)) {
    throw new DomainError('splitNoParticipants');
  }
  return {
    payers: [{ personId: preset.payerId, paidAmount: total }],
    splitMode: 'equal',
    splitInputs,
  };
}

/**
 * The preset an expense matches, or null when it is custom: several payers, a non-equal split,
 * or someone listed but left out of an equal split.
 */
export function detectPreset(expense: {
  payers: readonly Payer[];
  splitMode: SplitMode;
  splitInputs: readonly SplitInput[];
}): SplitPreset | null {
  const payers = expense.payers.filter((payer) => payer.paidAmount > 0);
  const [payer] = payers;
  if (payers.length !== 1 || !payer || expense.splitMode !== 'equal') return null;
  let payerIncluded = false;
  let others = 0;
  for (const input of expense.splitInputs) {
    if (input.personId === payer.personId) {
      payerIncluded = input.value !== 0;
      continue;
    }
    if (input.value === 0) return null;
    others++;
  }
  if (others === 0) return null;
  return { payerId: payer.personId, kind: payerIncluded ? 'equal' : 'full' };
}
