/**
 * SyncAdapter over the private Drive app folder (`drive.appdata`). Each device writes immutable,
 * numbered batch files tagged with appProperties; nobody ever rewrites another device's file, so
 * there are no write races.
 */
import type { SyncAdapter, SyncBatchRef } from '@/core/repositories';
import type { GoogleDriveClient } from './client';

const SYNC_QUERY = "appProperties has { key='kind' and value='sync' } and trashed = false";
const DEVICE_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

export function createDriveSyncAdapter(client: GoogleDriveClient): SyncAdapter {
  return {
    isConfigured: () => client.isConfigured(),
    isConnected: () => client.hasScope('appData'),
    prepare: () => client.prepare(),
    connect: () => client.authorize(['appData']),
    disconnect: () => client.revoke(),
    async listBatches() {
      const files = await client.listFiles({
        scope: 'appData',
        spaces: 'appDataFolder',
        q: SYNC_QUERY,
        pageSize: 1000,
      });
      const refs: SyncBatchRef[] = [];
      for (const file of files) {
        const deviceId = file.appProperties.deviceId ?? '';
        const seq = Number(file.appProperties.seq);
        if (!DEVICE_PATTERN.test(deviceId) || !Number.isSafeInteger(seq) || seq < 1) continue;
        refs.push({ deviceId, seq, ref: file.id });
      }
      return refs;
    },
    readBatch: (ref) => client.downloadFile(ref.ref, 'appData'),
    async writeBatch({ deviceId, seq, bytes }) {
      await client.createFile({
        scope: 'appData',
        name: `dhannest-sync-${deviceId}-${String(seq).padStart(8, '0')}.json`,
        parents: ['appDataFolder'],
        appProperties: { kind: 'sync', deviceId, seq: String(seq) },
        mimeType: 'application/json',
        data: bytes,
      });
    },
  };
}
