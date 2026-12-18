import type { EncryptedSecret, Env } from '../types';
import { AppError } from './errors';

const KEY_BYTES = 32;
const IV_BYTES = 12;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function encryptionKeyBytes(env: Env): Uint8Array {
  const configured = env.ENCRYPTION_KEY?.trim();
  if (!configured) {
    throw new AppError(
      503,
      'ENCRYPTION_KEY_NOT_CONFIGURED',
      'ENCRYPTION_KEY is required for settings writes and WordPress connection tests. Add a base64-encoded 32-byte Worker secret.',
    );
  }

  try {
    const bytes = /^[0-9a-f]{64}$/i.test(configured)
      ? Uint8Array.from(configured.match(/.{2}/g) ?? [], (pair) => Number.parseInt(pair, 16))
      : base64ToBytes(configured);
    if (bytes.length !== KEY_BYTES) throw new Error('Invalid key length');
    return bytes;
  } catch {
    throw new AppError(
      503,
      'ENCRYPTION_KEY_INVALID',
      'ENCRYPTION_KEY must be a base64-encoded 32-byte key or 64 hexadecimal characters.',
    );
  }
}

export function assertEncryptionKey(env: Env): void {
  encryptionKeyBytes(env);
}

async function importKey(env: Env, usages: Array<'encrypt' | 'decrypt'>): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', encryptionKeyBytes(env), { name: 'AES-GCM' }, false, usages);
}

export async function encryptSecret(plaintext: string, env: Env): Promise<EncryptedSecret> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await importKey(env, ['encrypt']);
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plaintext),
  );
  return {
    version: 1,
    algorithm: 'AES-GCM',
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
  };
}

export async function decryptSecret(secret: EncryptedSecret, env: Env): Promise<string> {
  try {
    if (secret.version !== 1 || secret.algorithm !== 'AES-GCM') {
      throw new AppError(503, 'SETTINGS_SECRET_INVALID', 'The saved credential format is not supported.');
    }
    const key = await importKey(env, ['decrypt']);
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(secret.iv) },
      key,
      base64ToBytes(secret.ciphertext),
    );
    return new TextDecoder().decode(plaintext);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      503,
      'SETTINGS_DECRYPTION_FAILED',
      'The saved credential could not be decrypted. Verify ENCRYPTION_KEY or save a replacement credential.',
    );
  }
}
