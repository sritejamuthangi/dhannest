// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createTestServices } from '../helpers/services';
import { DriveError, type DriveBackupFile, type DriveBackupPort } from '@/core/repositories';

function createFakeDrivePort(initial: DriveBackupFile[] = []) {
  const files = new Map<string, DriveBackupFile>(initial.map((file) => [file.id, file]));
  const calls: string[] = [];
  const port: DriveBackupPort = {
    isConfigured: () => true,
    connect: async () => {},
    disconnect: async () => {},
    listBackups: async () => {
      calls.push('list');
      return [...files.values()].sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime));
    },
    uploadBackup: async (bytes, filename) => {
      calls.push('upload');
      const file: DriveBackupFile = {
        id: `drive-${files.size + 1}`,
        name: filename,
        sizeBytes: bytes.byteLength,
        modifiedTime: new Date().toISOString(),
      };
      files.set(file.id, file);
      return file;
    },
    downloadBackup: async (fileId) => {
      calls.push('download');
      const file = files.get(fileId);
      if (!file) throw new DriveError('notFound');
      return { file, bytes: new Uint8Array([1, 2, 3]) };
    },
    deleteBackup: async (fileId) => {
      calls.push('delete');
      files.delete(fileId);
    },
    isConnected: () => true,
  };
  return { port, files, calls };
}

describe('google drive backup service', () => {
  it('is not configured when the deployment has no Google OAuth client id', async () => {
    const { services } = createTestServices('2026-03-15T10:00:00.000Z');
    expect(services.drive.isConfigured()).toBe(false);
  });

  it('uploads a fresh device backup to the private Drive app folder', async () => {
    const { port } = createFakeDrivePort();
    const { services } = createTestServices('2026-03-15T10:00:00.000Z', port);
    expect(services.drive.isConfigured()).toBe(true);
    const result = await services.drive.backUpNow({ appVersion: '0.1.0' });
    expect(result.exportedAt).toBeTruthy();
    expect(result.file.name.startsWith('dhannest-')).toBe(true);
    expect(result.file.sizeBytes).toBeGreaterThan(0);
  });

  it('lists backups, restores downloads and deletes through the port', async () => {
    const { port, files, calls } = createFakeDrivePort([
      {
        id: 'drive-1',
        name: 'dhannest-2026-03-15T10-00-00-00.zip',
        sizeBytes: 2048,
        modifiedTime: '2026-03-15T10:00:00.000Z',
      },
    ]);
    const { services } = createTestServices('2026-03-15T10:00:00.000Z', port);
    await expect(services.drive.listBackups()).resolves.toHaveLength(1);
    expect(calls).toContain('list');
    await expect(services.drive.downloadBackup('drive-1')).resolves.toMatchObject({
      file: expect.objectContaining({ id: 'drive-1' }),
      bytes: expect.any(Uint8Array),
    });
    await expect(services.drive.downloadBackup('missing')).rejects.toMatchObject({
      code: 'notFound',
    });
    await services.drive.deleteBackup('drive-1');
    await expect(services.drive.listBackups()).resolves.toHaveLength(0);
    expect(files.size).toBe(0);
  });
});
