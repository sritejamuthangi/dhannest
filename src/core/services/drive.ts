import type { DriveBackupFile, DriveBackupPort } from '@/core/repositories';
import { DriveError } from '@/core/repositories';
import type { ServiceContext } from './context';

/** No-op port for deployments without a Google OAuth client id and for unit tests. */
export const disabledDrivePort: DriveBackupPort = {
  isConfigured: () => false,
  connect: async () => {
    throw new DriveError('generic');
  },
  disconnect: async () => {},
  listBackups: async () => {
    throw new DriveError('generic');
  },
  uploadBackup: async () => {
    throw new DriveError('generic');
  },
  downloadBackup: async () => {
    throw new DriveError('generic');
  },
  deleteBackup: async () => {
    throw new DriveError('generic');
  },
  isConnected: () => false,
};

export interface DriveBackupResult {
  file: DriveBackupFile;
  exportedAt: string;
}

export interface DriveService {
  isConfigured(): boolean;
  /** Preloads Google sign-in so the consent popup can open straight from a click. */
  prepare(): Promise<void>;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  listBackups(): Promise<DriveBackupFile[]>;
  uploadBackup(bytes: Uint8Array, filename: string): Promise<DriveBackupFile>;
  downloadBackup(fileId: string): Promise<{ file: DriveBackupFile; bytes: Uint8Array }>;
  deleteBackup(fileId: string): Promise<void>;
  isConnected(): boolean;
  /**
   * Creates a fresh backup through the backup service and uploads it to the user's private
   * Google Drive app folder. Shared only through the composition root, so the archive is built
   * (and checksummed) on the device before it leaves it.
   */
  backUpNow(options: { appVersion: string; password?: string }): Promise<DriveBackupResult>;
}

export function createDriveService(
  ctx: ServiceContext,
  deps: { port: DriveBackupPort },
): DriveService {
  const port = deps.port;

  return {
    isConfigured: () => port.isConfigured(),
    prepare: () => (port.prepare ? port.prepare() : Promise.resolve()),
    connect: () => port.connect(),
    disconnect: () => port.disconnect(),
    listBackups: () => port.listBackups(),
    uploadBackup: (bytes, filename) => port.uploadBackup(bytes, filename),
    downloadBackup: (fileId) => port.downloadBackup(fileId),
    deleteBackup: (fileId) => port.deleteBackup(fileId),
    isConnected: () => port.isConnected(),
    async backUpNow({ appVersion, password }) {
      const { createBackupService } = await import('../backup/service');
      const backup = await createBackupService(ctx).export({ appVersion, password });
      const file = await port.uploadBackup(backup.bytes, backup.filename);
      return { file, exportedAt: backup.exportedAt };
    },
  };
}
