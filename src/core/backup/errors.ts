export type BackupErrorCode =
  | 'invalidFile'
  | 'corrupt'
  | 'wrongPassword'
  | 'passwordRequired'
  | 'passwordTooShort'
  | 'newerVersion'
  | 'validation'
  | 'tooLarge'
  | 'failed';

/** Only stable codes and field paths reach the UI; never log the file or its records. */
export class BackupError extends Error {
  constructor(
    readonly code: BackupErrorCode,
    readonly details = '',
  ) {
    super(code);
    this.name = 'BackupError';
  }
}
