/**
 * Google Drive backup adapter factory. The composition root wires this into the app services;
 * the local-first core only ever sees the `DriveBackupPort` interface.
 */
import type { DriveBackupPort } from '@/core/repositories';
import { GoogleDriveClient } from './client';

export interface GoogleDriveAdapterConfig {
  clientId: string;
  fetchImpl?: typeof fetch;
}

export function createGoogleDriveAdapter(config: GoogleDriveAdapterConfig): DriveBackupPort {
  const client = new GoogleDriveClient(config);
  return {
    isConfigured: () => client.isConfigured(),
    connect: () => client.connect(),
    disconnect: () => client.disconnect(),
    listBackups: () => client.listBackups(),
    uploadBackup: (bytes, filename) => client.uploadBackup(bytes, filename),
    downloadBackup: (fileId) => client.downloadBackup(fileId),
    deleteBackup: (fileId) => client.deleteBackup(fileId),
    isConnected: () => client.isConnected(),
  };
}
