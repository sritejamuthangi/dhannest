/**
 * Google Drive adapters. The composition root creates ONE `GoogleDriveClient` (one in-memory
 * token) and hands it to each adapter; the core only sees the port interfaces.
 */
import type { DriveBackupFile, DriveBackupPort } from '@/core/repositories';
import type { DriveFile, GoogleDriveClient } from './client';

export { GoogleDriveClient, DRIVE_SCOPES, type DriveFile, type DriveScope } from './client';
export { createDriveSharedGroupAdapter } from './shared-group-adapter';
export { createDriveSyncAdapter } from './sync-adapter';

/** Backups live in the private app folder, tagged so sync files never show up in the list. */
const BACKUP_QUERY = "appProperties has { key='kind' and value='backup' } and trashed = false";

function toBackupFile(file: DriveFile): DriveBackupFile {
  return { id: file.id, name: file.name, sizeBytes: file.size, modifiedTime: file.modifiedTime };
}

export function createDriveBackupAdapter(client: GoogleDriveClient): DriveBackupPort {
  return {
    isConfigured: () => client.isConfigured(),
    prepare: () => client.prepare(),
    connect: () => client.authorize(['appData']),
    disconnect: () => client.revoke(),
    isConnected: () => client.hasScope('appData'),
    async listBackups() {
      const files = await client.listFiles({
        scope: 'appData',
        spaces: 'appDataFolder',
        q: BACKUP_QUERY,
        orderBy: 'modifiedTime desc',
      });
      return files.map(toBackupFile);
    },
    async uploadBackup(bytes, filename) {
      const file = await client.createFile({
        scope: 'appData',
        name: filename,
        parents: ['appDataFolder'],
        appProperties: { kind: 'backup' },
        mimeType: 'application/zip',
        data: bytes,
      });
      return toBackupFile(file);
    },
    async downloadBackup(fileId) {
      const [file, bytes] = await Promise.all([
        client.getFile(fileId, 'appData'),
        client.downloadFile(fileId, 'appData'),
      ]);
      return { file: toBackupFile(file), bytes };
    },
    deleteBackup: (fileId) => client.deleteFile(fileId, 'appData'),
  };
}
