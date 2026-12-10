import { unzip, zip, type Unzipped } from 'fflate';
import { z } from 'zod';
import { CURRENT_SCHEMA_VERSION } from '@/core/domain';
import { decrypt, encrypt, sha256 } from './crypto';
import { BackupError } from './errors';
import {
  canonicalJson,
  MAX_BACKUP_BYTES,
  MAX_DATA_BYTES,
  metaSchema,
  type BackupData,
  type BackupDocument,
  type BackupExportOptions,
  type BackupMeta,
} from './format';
import { migrateDocument } from './migrations';
import { repairMissingPeople } from './repair';
import { validateData } from './validate';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

/** The checksum covers all document fields except itself, before migration or normalization. */
export async function verifyDocument(input: unknown): Promise<BackupDocument> {
  const envelope = z
    .object({ checksum: z.string().regex(/^[a-f0-9]{64}$/) })
    .passthrough()
    .safeParse(input);
  if (!envelope.success) throw new BackupError('invalidFile');
  const { checksum, ...unsigned } = envelope.data;
  if ((await sha256(canonicalJson(unsigned))) !== checksum) throw new BackupError('corrupt');
  const document = migrateDocument(input);
  repairMissingPeople(document.data, document.exportedAt);
  validateData(document.data);
  return document;
}

export async function encodeBackup(
  data: BackupData,
  exportedAt: string,
  options: BackupExportOptions,
): Promise<Uint8Array> {
  validateData(data);
  const unsigned = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    appVersion: options.appVersion,
    exportedAt,
    data,
  };
  const document = migrateDocument({
    ...unsigned,
    checksum: await sha256(canonicalJson(unsigned)),
  });
  const bytes = encoder.encode(canonicalJson(document));
  if (bytes.byteLength > MAX_DATA_BYTES) throw new BackupError('tooLarge');
  let meta: BackupMeta;
  let contents: Uint8Array = bytes;
  if (options.password !== undefined) {
    const encrypted = await encrypt(bytes, options.password);
    contents = encrypted.bytes;
    meta = {
      format: 'dhannest-backup',
      formatVersion: 1,
      encrypted: true,
      dataFile: 'data.enc',
      cipher: encrypted.cipher,
    };
  } else {
    meta = { format: 'dhannest-backup', formatVersion: 1, encrypted: false, dataFile: 'data.json' };
  }
  const result = await new Promise<Uint8Array>((resolve, reject) => {
    zip(
      { 'meta.json': encoder.encode(canonicalJson(meta)), [meta.dataFile]: contents },
      { level: 6 },
      (error, output) => (error ? reject(error) : resolve(output)),
    );
  });
  if (result.byteLength > MAX_BACKUP_BYTES) throw new BackupError('tooLarge');
  return result;
}

export async function decodeBackup(bytes: Uint8Array, password?: string): Promise<BackupDocument> {
  if (bytes.byteLength > MAX_BACKUP_BYTES) throw new BackupError('tooLarge');
  try {
    const files = await new Promise<Unzipped>((resolve, reject) => {
      const names = new Set<string>();
      let size = 0;
      let invalid: BackupError | undefined;
      unzip(
        bytes,
        {
          filter: (file) => {
            size += file.originalSize;
            if (
              size > MAX_DATA_BYTES + 16_384 ||
              (file.name === 'meta.json' && file.originalSize > 16_384)
            )
              invalid = new BackupError('tooLarge');
            if (names.has(file.name) || !['meta.json', 'data.json', 'data.enc'].includes(file.name))
              invalid = new BackupError('invalidFile');
            names.add(file.name);
            return invalid === undefined;
          },
        },
        (error, output) => {
          if (invalid) reject(invalid);
          else if (error) reject(new BackupError('invalidFile'));
          else resolve(output);
        },
      );
    });
    const rawMeta = files['meta.json'];
    if (!rawMeta) throw new BackupError('invalidFile');
    const metadata: unknown = JSON.parse(decoder.decode(rawMeta));
    const version = z.object({ formatVersion: z.number() }).safeParse(metadata);
    if (version.success && version.data.formatVersion > 1) throw new BackupError('newerVersion');
    const parsed = metaSchema.safeParse(metadata);
    if (!parsed.success) throw new BackupError('invalidFile');
    const meta = parsed.data;
    const stored = files[meta.dataFile];
    if (!stored || Object.keys(files).length !== 2) throw new BackupError('invalidFile');
    let data: Uint8Array = stored;
    if (meta.encrypted) {
      if (password === undefined) throw new BackupError('passwordRequired');
      data = await decrypt(data, password, meta.cipher);
    }
    if (data.byteLength > MAX_DATA_BYTES) throw new BackupError('tooLarge');
    return await verifyDocument(JSON.parse(decoder.decode(data)) as unknown);
  } catch (error) {
    if (error instanceof BackupError) throw error;
    throw new BackupError('invalidFile');
  }
}
