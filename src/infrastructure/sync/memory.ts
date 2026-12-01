/**
 * In-memory SyncAdapter: a shared "cloud" for tests and local experiments. Several adapters
 * created from one hub behave like devices signed in to the same Drive.
 */
import { SyncError, type SyncAdapter, type SyncBatchRef } from '@/core/repositories';

export interface MemorySyncHub {
  /** Stored batches by reference (inspect or tamper with them in tests). */
  readonly batches: Map<string, { deviceId: string; seq: number; bytes: Uint8Array }>;
  adapter(options?: { connected?: boolean }): MemorySyncAdapter;
}

export interface MemorySyncAdapter extends SyncAdapter {
  setConnected(connected: boolean): void;
}

export function createMemorySyncHub(): MemorySyncHub {
  const batches = new Map<string, { deviceId: string; seq: number; bytes: Uint8Array }>();
  let counter = 0;

  return {
    batches,
    adapter(options = {}) {
      let connected = options.connected ?? true;
      const ensure = () => {
        if (!connected) throw new SyncError('signedOut');
      };
      return {
        isConfigured: () => true,
        isConnected: () => connected,
        setConnected(value) {
          connected = value;
        },
        async connect() {
          connected = true;
        },
        async disconnect() {
          connected = false;
        },
        async listBatches(): Promise<SyncBatchRef[]> {
          ensure();
          return [...batches].map(([ref, batch]) => ({
            deviceId: batch.deviceId,
            seq: batch.seq,
            ref,
          }));
        },
        async readBatch(ref) {
          ensure();
          const batch = batches.get(ref.ref);
          if (!batch) throw new SyncError('generic');
          return batch.bytes.slice();
        },
        async writeBatch(batch) {
          ensure();
          counter += 1;
          batches.set(`batch-${counter}`, { ...batch, bytes: batch.bytes.slice() });
        },
      };
    },
  };
}
