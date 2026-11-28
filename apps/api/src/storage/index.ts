import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import { config } from '../config.js';

export interface StorageAdapter {
  put(storageKey: string, data: Buffer): Promise<void>;
  get(storageKey: string): Promise<Buffer | null>;
  delete(storageKey: string): Promise<void>;
}

const storageDir = isAbsolute(config.STORAGE_DIR)
  ? config.STORAGE_DIR
  : resolve(process.cwd(), config.STORAGE_DIR);

function objectPath(storageKey: string): string {
  if (storageKey.includes('..') || isAbsolute(storageKey)) {
    throw new Error('Invalid storage key');
  }
  return resolve(storageDir, storageKey);
}

async function ensureDirectory(): Promise<void> {
  await mkdir(storageDir, { recursive: true });
}

const localDriver: StorageAdapter = {
  async put(storageKey, data) {
    await ensureDirectory();
    await writeFile(objectPath(storageKey), data, { flag: 'wx' });
  },
  async get(storageKey) {
    return readFile(objectPath(storageKey)).catch(() => null);
  },
  async delete(storageKey) {
    await unlink(objectPath(storageKey)).catch(() => undefined);
  },
};

function encryptionKey(): Buffer {
  if (!config.STORAGE_ENCRYPTION_KEY) throw new Error('STORAGE_ENCRYPTION_KEY is not configured');
  return Buffer.from(config.STORAGE_ENCRYPTION_KEY, 'hex');
}

const encryptedLocalDriver: StorageAdapter = {
  async put(storageKey, data) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
    const ciphertext = Buffer.concat([cipher.update(data), cipher.final()]);
    const wrapped = Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
    await ensureDirectory();
    await writeFile(objectPath(storageKey), wrapped, { flag: 'wx' });
  },
  async get(storageKey) {
    const wrapped = await readFile(objectPath(storageKey)).catch(() => null);
    if (!wrapped) return null;
    if (wrapped.length < 28) throw new Error('Encrypted document is malformed');
    const iv = wrapped.subarray(0, 12);
    const tag = wrapped.subarray(12, 28);
    const ciphertext = wrapped.subarray(28);
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  },
  async delete(storageKey) {
    await unlink(objectPath(storageKey)).catch(() => undefined);
  },
};

export const storage: StorageAdapter = config.STORAGE_DRIVER === 'local-encrypted'
  ? encryptedLocalDriver
  : localDriver;
