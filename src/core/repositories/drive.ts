/**
 * Google Drive backup port (ports layer).
 *
 * The local-first core never talks to Google: it depends on this interface and the
 * `GoogleDriveAdapter` in `src/infrastructure/google-drive` implements it against the Drive REST
 * API (`drive.appDataFolder` space). Tokens are acquired through the adapter's consent flow and
 * live in memory only — never in the repositories or the backup document.
 */
export type DriveErrorCode =
  | 'offline'
  | 'popupBlocked'
  | 'denied'
  | 'expired'
  | 'quota'
  | 'rateLimit'
  | 'notFound'
  | 'generic';

/** Only stable codes reach the UI; the message text never contains file names or amounts. */
export class DriveError extends Error {
  readonly code: DriveErrorCode;

  constructor(code: DriveErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'DriveError';
    this.code = code;
  }
}

/** A backup archive living in the user's private Drive app folder. */
export interface DriveBackupFile {
  id: string;
  name: string;
  sizeBytes: number;
  /** ISO timestamp of the last modification. */
  modifiedTime: string;
}

export interface DriveBackupPort {
  /** Whether a Google OAuth client id is configured for this deployment. */
  isConfigured(): boolean;
  /** Optional: preload sign-in code so a later click opens the consent popup without delay. */
  prepare?(): Promise<void>;
  /** Opens the consent flow and keeps the access token in memory only. */
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  /** Lists the user's DhanNest backups in the private Drive app folder. */
  listBackups(): Promise<DriveBackupFile[]>;
  /** Uploads a backup archive (ZIP bytes + file name) to the private Drive app folder. */
  uploadBackup(bytes: Uint8Array, filename: string): Promise<DriveBackupFile>;
  /** Downloads a backup archive. */
  downloadBackup(fileId: string): Promise<{ file: DriveBackupFile; bytes: Uint8Array }>;
  /** Permanently deletes a Drive backup. */
  deleteBackup(fileId: string): Promise<void>;
  /** Whether a consent flow already granted access on this device (token in memory). */
  isConnected(): boolean;
}
