/**
 * storage-cloud — placeholder adapter for a future server database (Supabase, Firebase,
 * Postgres…). It implements the same repository ports as storage-local so features never change
 * when the backend does. Wire it in src/lib/services.ts once implemented.
 *
 * Contract notes for implementers:
 * - Persist records exactly as the domain types (integer minor units + currency, ISO timestamps,
 *   soft-delete tombstones in `deletedAt`, `schemaVersion`).
 * - `UnitOfWork.run` must be atomic (server transaction or RPC).
 * - `LiveQueryPort.observe` can be backed by realtime subscriptions or polling.
 * - Keep local-first: the cloud adapter should sit behind the sync engine (SyncAdapter), not
 *   replace IndexedDB, unless an online-only mode is explicitly added.
 */
import type { BaseEntity, EntityName } from '@/core/domain';
import type { EntityRepository, ListOptions } from '@/core/repositories';

export class NotImplementedError extends Error {
  constructor(feature: string) {
    super(`storage-cloud: ${feature} is not implemented yet`);
    this.name = 'NotImplementedError';
  }
}

export interface CloudStorageConfig {
  endpoint: string;
  /** Returns a short-lived access token for the signed-in user. */
  getAccessToken(): Promise<string>;
}

export class CloudEntityRepository<T extends BaseEntity> implements EntityRepository<T> {
  constructor(
    readonly entity: EntityName,
    protected readonly config: CloudStorageConfig,
  ) {}

  private fail(method: string): never {
    throw new NotImplementedError(`${this.entity}.${method}`);
  }

  get(_id: string): Promise<T | undefined> {
    return this.fail('get');
  }
  getMany(_ids: readonly string[]): Promise<T[]> {
    return this.fail('getMany');
  }
  list(_options?: ListOptions): Promise<T[]> {
    return this.fail('list');
  }
  put(_entity: T): Promise<void> {
    return this.fail('put');
  }
  bulkPut(_entities: readonly T[]): Promise<void> {
    return this.fail('bulkPut');
  }
  softDelete(_id: string, _at: string): Promise<boolean> {
    return this.fail('softDelete');
  }
  restore(_id: string, _at: string): Promise<boolean> {
    return this.fail('restore');
  }
  hardDelete(_ids: readonly string[]): Promise<void> {
    return this.fail('hardDelete');
  }
  purgeDeleted(_deletedBefore?: string): Promise<number> {
    return this.fail('purgeDeleted');
  }
  count(_options?: ListOptions): Promise<number> {
    return this.fail('count');
  }
  clear(): Promise<void> {
    return this.fail('clear');
  }
}
