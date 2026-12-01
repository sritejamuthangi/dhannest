/**
 * Batch files exchanged through a SyncAdapter:
 *
 *   { format: "dhannest-sync", version: 1, deviceId, seq, createdAt, encrypted, data, [salt, iv, iterations] }
 *
 * `data` is base64 of gzip(JSON array of ops), AES-256-GCM-encrypted first when a passphrase is
 * set (PBKDF2-SHA-256 key; the passphrase and keys never leave memory). Everything read back is
 * validated with Zod before it can touch the database.
 */
import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate';
import { z } from 'zod';
import { ENTITY_NAMES, timestampSchema } from '@/core/domain';
import { SyncError, type SyncOp } from '@/core/repositories';
import { HLC_PATTERN } from './hlc';
import { isValidPassphrase } from './ops';

export const SYNC_FORMAT = 'dhannest-sync';
export const SYNC_FORMAT_VERSION = 1;
export const SYNC_KDF_ITERATIONS = 600_000;
export const MAX_BATCH_OPS = 2000;
const MAX_BATCH_BYTES = 24 * 1024 * 1024;
const MAX_JSON_BYTES = 96 * 1024 * 1024;

const encoder = new TextEncoder();

export const syncOpSchema = z.strictObject({
  opId: z.string().min(1).max(64),
  deviceId: z.string().min(1).max(64),
  hlc: z.string().regex(HLC_PATTERN),
  entity: z.enum(ENTITY_NAMES),
  id: z.string().min(1).max(64),
  op: z.enum(['put', 'delete']),
  create: z.boolean(),
  fields: z.array(z.string().min(1).max(64)).max(200),
  payload: z.record(z.string().max(64), z.unknown()),
}) satisfies z.ZodType<SyncOp>;

const envelopeBase = {
  format: z.literal(SYNC_FORMAT),
  version: z.int().min(1),
  deviceId: z.string().min(1).max(64),
  seq: z.int().positive(),
  createdAt: timestampSchema,
  data: z.string().max(MAX_BATCH_BYTES * 2),
};

const envelopeSchema = z.discriminatedUnion('encrypted', [
  z.strictObject({ ...envelopeBase, encrypted: z.literal(false) }),
  z.strictObject({
    ...envelopeBase,
    encrypted: z.literal(true),
    salt: z.string().min(8).max(64),
    iv: z.string().min(8).max(64),
    iterations: z.int().min(100_000).max(10_000_000),
  }),
]);

/* ------------------------------------------------------------------ base64 (chunked) */

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/* ------------------------------------------------------------------ passphrase crypto */

export interface SyncCipher {
  encrypt(
    plain: Uint8Array,
  ): Promise<{ salt: string; iv: string; iterations: number; data: Uint8Array }>;
  decrypt(
    params: { salt: string; iv: string; iterations: number },
    data: Uint8Array,
  ): Promise<Uint8Array>;
}

export function assertPassphrase(passphrase: string): void {
  if (!isValidPassphrase(passphrase)) throw new SyncError('passphraseTooShort');
}

/** Derives each key once per session and salt; every batch gets a fresh 96-bit IV. */
export function createSyncCipher(passphrase: string): SyncCipher {
  assertPassphrase(passphrase);
  const keys = new Map<string, Promise<CryptoKey>>();
  const writeSalt = toBase64(crypto.getRandomValues(new Uint8Array(16)));

  function keyFor(salt: string, iterations: number): Promise<CryptoKey> {
    const cacheKey = `${salt}:${iterations}`;
    let key = keys.get(cacheKey);
    if (!key) {
      key = crypto.subtle
        .importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey'])
        .then((material) =>
          crypto.subtle.deriveKey(
            { name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(fromBase64(salt)), iterations },
            material,
            { name: 'AES-GCM', length: 256 },
            false,
            ['encrypt', 'decrypt'],
          ),
        );
      keys.set(cacheKey, key);
    }
    return key;
  }

  return {
    async encrypt(plain) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const key = await keyFor(writeSalt, SYNC_KDF_ITERATIONS);
      const data = new Uint8Array(
        await crypto.subtle.encrypt(
          { name: 'AES-GCM', iv, tagLength: 128 },
          key,
          new Uint8Array(plain),
        ),
      );
      return { salt: writeSalt, iv: toBase64(iv), iterations: SYNC_KDF_ITERATIONS, data };
    },
    async decrypt(params, data) {
      try {
        const key = await keyFor(params.salt, params.iterations);
        return new Uint8Array(
          await crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: new Uint8Array(fromBase64(params.iv)), tagLength: 128 },
            key,
            new Uint8Array(data),
          ),
        );
      } catch {
        throw new SyncError('passphraseWrong');
      }
    },
  };
}

/* ------------------------------------------------------------------ batches */

export interface DecodedBatch {
  deviceId: string;
  seq: number;
  ops: SyncOp[];
}

export async function encodeBatch(batch: {
  deviceId: string;
  seq: number;
  createdAt: string;
  ops: readonly SyncOp[];
  cipher: SyncCipher | null;
}): Promise<Uint8Array> {
  const packed = gzipSync(strToU8(JSON.stringify(batch.ops)));
  const base = {
    format: SYNC_FORMAT,
    version: SYNC_FORMAT_VERSION,
    deviceId: batch.deviceId,
    seq: batch.seq,
    createdAt: batch.createdAt,
  };
  if (!batch.cipher) {
    return encoder.encode(JSON.stringify({ ...base, encrypted: false, data: toBase64(packed) }));
  }
  const sealed = await batch.cipher.encrypt(packed);
  return encoder.encode(
    JSON.stringify({
      ...base,
      encrypted: true,
      salt: sealed.salt,
      iv: sealed.iv,
      iterations: sealed.iterations,
      data: toBase64(sealed.data),
    }),
  );
}

export async function decodeBatch(
  bytes: Uint8Array,
  cipher: SyncCipher | null,
): Promise<DecodedBatch> {
  if (bytes.byteLength > MAX_BATCH_BYTES * 2) throw new SyncError('invalidData');
  let envelope: z.infer<typeof envelopeSchema>;
  try {
    envelope = envelopeSchema.parse(JSON.parse(strFromU8(bytes)));
  } catch {
    throw new SyncError('invalidData');
  }
  if (envelope.version > SYNC_FORMAT_VERSION) throw new SyncError('invalidData');
  let packed: Uint8Array;
  try {
    packed = fromBase64(envelope.data);
  } catch {
    throw new SyncError('invalidData');
  }
  if (envelope.encrypted) {
    if (!cipher) throw new SyncError('passphraseRequired');
    packed = await cipher.decrypt(envelope, packed);
  }
  let ops: SyncOp[];
  try {
    const json = gunzipSync(packed);
    if (json.byteLength > MAX_JSON_BYTES) throw new Error('too large');
    ops = z
      .array(syncOpSchema)
      .max(MAX_BATCH_OPS * 2)
      .parse(JSON.parse(strFromU8(json)));
  } catch {
    throw new SyncError('invalidData');
  }
  return { deviceId: envelope.deviceId, seq: envelope.seq, ops };
}
