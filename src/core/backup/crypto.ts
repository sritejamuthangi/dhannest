import { BackupError } from './errors';
import { KDF_ITERATIONS, type CipherInfo } from './format';

const encoder = new TextEncoder();

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unbase64 = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

async function keyFor(password: string, cipher: CipherInfo): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: unbase64(cipher.salt), iterations: cipher.iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** Random salt and 96-bit IV for every export. Passwords and derived keys are memory-only. */
export async function encrypt(data: Uint8Array, password: string) {
  if (password.length < 8 || password.length > 1024) throw new BackupError('passwordTooShort');
  const cipher: CipherInfo = {
    algorithm: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA-256',
    iterations: KDF_ITERATIONS,
    salt: base64(crypto.getRandomValues(new Uint8Array(16))),
    iv: base64(crypto.getRandomValues(new Uint8Array(12))),
  };
  const key = await keyFor(password, cipher);
  const bytes = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: unbase64(cipher.iv), tagLength: 128 },
      key,
      new Uint8Array(data),
    ),
  );
  return { bytes, cipher };
}

export async function decrypt(
  data: Uint8Array,
  password: string,
  cipher: CipherInfo,
): Promise<Uint8Array> {
  if (password.length > 1024) throw new BackupError('wrongPassword');
  try {
    const key = await keyFor(password, cipher);
    return new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: unbase64(cipher.iv), tagLength: 128 },
        key,
        new Uint8Array(data),
      ),
    );
  } catch {
    throw new BackupError('wrongPassword');
  }
}
