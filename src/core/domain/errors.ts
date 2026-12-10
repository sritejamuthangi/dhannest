/**
 * Domain errors carry a stable `code` that the UI maps to a translated message
 * (`errors.<code>` in the message catalogs), plus optional interpolation params.
 */
export type DomainErrorCode =
  | 'notFound'
  | 'invalidAmount'
  | 'invalidDate'
  | 'invalidCurrency'
  | 'accountRequired'
  | 'accountArchived'
  | 'transferSameAccount'
  | 'transferAmountRequired'
  | 'currencyMismatch'
  | 'currencyLocked'
  | 'nameRequired'
  | 'contactRequired'
  | 'duplicatePhone'
  | 'duplicateEmail'
  | 'categoryKindMismatch'
  | 'linkedToSharedExpense'
  | 'linkedToSettlement'
  | 'splitNoParticipants'
  | 'splitExactMismatch'
  | 'splitPercentMismatch'
  | 'splitSharesZero'
  | 'splitAdjustmentTooLarge'
  | 'splitNegative'
  | 'splitDuplicatePerson'
  | 'payersMismatch'
  | 'payersRequired'
  | 'selfRequired'
  | 'settlementSamePerson'
  | 'groupMemberRequired'
  | 'invalidRecurrence'
  | 'tooManyLines'
  | 'validation';

export class DomainError extends Error {
  readonly code: DomainErrorCode;
  readonly params: Record<string, string | number>;

  constructor(
    code: DomainErrorCode,
    params: Record<string, string | number> = {},
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'DomainError';
    this.code = code;
    this.params = params;
  }
}

export function isDomainError(error: unknown): error is DomainError {
  return error instanceof DomainError;
}
