/**
 * Live shared-group ports. The core sharing service depends only on these: Google Drive
 * implements the transport with the `drive.file` scope (files this app created or the user picked),
 * and the test suite uses an in-memory double. Failures are `DriveError`s with stable codes.
 */
import type { SharedGroupErrorCode } from '@/core/domain';

/** A live group file as the transport sees it. */
export interface SharedGroupFileRef {
  fileId: string;
  /** Group id stored on the file (app properties), or null when it has none. */
  groupId: string | null;
  modifiedTime: string;
  /** The signed-in Google account owns the file (it started the live group). */
  ownedByMe: boolean;
}

export interface SharedGroupPort {
  /** Live groups need an OAuth client id and the Picker keys (API key + project number). */
  isConfigured(): boolean;
  /** A valid `drive.file` token is held in memory. */
  isConnected(): boolean;
  /** Preloads Google's scripts so a later click opens the consent popup without delay. */
  prepare?(): Promise<void>;
  /** Interactive Google sign-in for the `drive.file` scope (call from a click handler). */
  connect(): Promise<void>;
  createFile(params: {
    groupId: string;
    name: string;
    bytes: Uint8Array;
  }): Promise<SharedGroupFileRef>;
  readFile(fileId: string): Promise<{ ref: SharedGroupFileRef; bytes: Uint8Array }>;
  updateFile(fileId: string, bytes: Uint8Array): Promise<SharedGroupFileRef>;
  deleteFile(fileId: string): Promise<void>;
  /** Group files this app can already open (my other devices; members who picked the file). */
  findFiles(groupId: string): Promise<SharedGroupFileRef[]>;
  /** Shares the file with a Google account as an editor; Google emails them `message`. */
  invite(fileId: string, email: string, message: string): Promise<void>;
  /** Removes everyone but the owner from the file. */
  removeSharing(fileId: string): Promise<void>;
  /**
   * Opens the Google Picker showing one file, so the user grants this app access to it.
   * Resolves with the picked file id, or null when the user closes the Picker.
   */
  pickFile(fileId: string, locale: string): Promise<string | null>;
}

/** How this device is connected to a live group. Device-local: never backed up or synced. */
export interface LiveGroupConnection {
  groupId: string;
  fileId: string;
  role: 'owner' | 'member';
  lastSyncedAt: string | null;
  lastError: SharedGroupErrorCode | null;
}

export interface LiveGroupStore {
  get(groupId: string): Promise<LiveGroupConnection | undefined>;
  list(): Promise<LiveGroupConnection[]>;
  put(connection: LiveGroupConnection): Promise<void>;
  remove(groupId: string): Promise<void>;
}
