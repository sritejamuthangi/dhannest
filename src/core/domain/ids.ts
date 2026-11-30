/** Random UUID helpers (v4 via crypto.randomUUID). For deterministic IDs see stable-id.ts. */

export function newId(): string {
  return globalThis.crypto.randomUUID();
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export interface IdGenerator {
  newId(): string;
}

export const cryptoIdGenerator: IdGenerator = { newId };
