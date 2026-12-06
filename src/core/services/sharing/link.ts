/**
 * Share links carry a group snapshot in the URL *fragment* (`…/app/people#group=1.<payload>`).
 * Browsers never send fragments to a server, so opening a link uploads nothing anywhere.
 *
 *   payload = base64url(zlib(canonical JSON of the group file))
 *
 * Decoding is defensive: the payload length, the inflated size (checked while streaming, so a
 * zip bomb can't exhaust memory) and the content (Zod) are all limited before anything is used.
 * Loaded on demand so compression stays out of the app shell.
 */
import { strFromU8, strToU8, Unzlib, zlibSync } from 'fflate';
import {
  MAX_SHARED_GROUP_BYTES,
  MAX_SHARED_GROUP_LINK_LENGTH,
  SharedGroupError,
  type SharedGroupFile,
} from '@/core/domain';
import { parseSharedGroupFile, serializeSharedGroupFile } from './snapshot';

const LINK_VERSION = 1;
/** Input is fed to the inflater in small steps; each step can only expand ~1000×. */
const INFLATE_STEP = 1024;

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) throw new SharedGroupError('invalid');
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  let binary: string;
  try {
    binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  } catch {
    throw new SharedGroupError('invalid');
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Inflates with a hard cap on the output size. */
export function inflateLimited(bytes: Uint8Array, maxBytes: number): Uint8Array {
  const chunks: Uint8Array[] = [];
  let size = 0;
  let complete = false;
  const stream = new Unzlib((chunk, final) => {
    size += chunk.length;
    if (size > maxBytes) throw new SharedGroupError('tooLarge');
    chunks.push(chunk);
    if (final) complete = true;
  });
  try {
    for (let offset = 0; offset < bytes.length; offset += INFLATE_STEP) {
      const end = Math.min(offset + INFLATE_STEP, bytes.length);
      stream.push(bytes.subarray(offset, end), end === bytes.length);
    }
  } catch (error) {
    if (error instanceof SharedGroupError) throw error;
    throw new SharedGroupError('invalid');
  }
  if (!complete) throw new SharedGroupError('invalid');
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/** Encodes a group file as a link payload (without the `#group=` prefix). */
export function encodeSharedGroupLink(file: SharedGroupFile): string {
  const json = strToU8(serializeSharedGroupFile(file));
  if (json.byteLength > MAX_SHARED_GROUP_BYTES) throw new SharedGroupError('tooLarge');
  const payload = `${LINK_VERSION}.${toBase64Url(zlibSync(json, { level: 9 }))}`;
  if (payload.length > MAX_SHARED_GROUP_LINK_LENGTH) throw new SharedGroupError('tooLarge');
  return payload;
}

/** Decodes and validates a link payload. Errors carry stable codes only. */
export function decodeSharedGroupLink(payload: string): SharedGroupFile {
  const text = payload.trim();
  if (text.length > MAX_SHARED_GROUP_LINK_LENGTH) throw new SharedGroupError('tooLarge');
  const match = /^(\d{1,4})\.(.+)$/.exec(text);
  if (!match?.[1] || !match[2]) throw new SharedGroupError('invalid');
  const version = Number(match[1]);
  if (version > LINK_VERSION) throw new SharedGroupError('newerVersion');
  if (version !== LINK_VERSION) throw new SharedGroupError('invalid');
  const json = inflateLimited(fromBase64Url(match[2]), MAX_SHARED_GROUP_BYTES);
  let value: unknown;
  try {
    value = JSON.parse(strFromU8(json));
  } catch {
    throw new SharedGroupError('invalid');
  }
  return parseSharedGroupFile(value);
}
