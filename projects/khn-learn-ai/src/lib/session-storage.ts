import * as aesjs from 'aes-js';
import * as Crypto from 'expo-crypto';

import { kv } from './kv';
import { secure } from './secure';

/**
 * Supabase session storage for native apps. Sessions exceed the 2 KB keystore
 * limit, so the session is AES-256-CTR encrypted with a fresh random key per
 * write; the key lives in the keystore, the ciphertext in the SQLite KV store.
 * (Pattern recommended by Supabase for React Native.)
 */
async function encrypt(key: string, value: string): Promise<string> {
  const encryptionKey = Crypto.getRandomBytes(32);
  const cipher = new aesjs.ModeOfOperation.ctr(encryptionKey, new aesjs.Counter(1));
  const encrypted = cipher.encrypt(aesjs.utils.utf8.toBytes(value));
  await secure.set(key, aesjs.utils.hex.fromBytes(encryptionKey));
  return aesjs.utils.hex.fromBytes(encrypted);
}

async function decrypt(key: string, value: string): Promise<string | null> {
  const keyHex = await secure.get(key);
  if (!keyHex) return null;
  const cipher = new aesjs.ModeOfOperation.ctr(aesjs.utils.hex.toBytes(keyHex), new aesjs.Counter(1));
  return aesjs.utils.utf8.fromBytes(cipher.decrypt(aesjs.utils.hex.toBytes(value)));
}

export const encryptedSessionStorage = {
  async getItem(key: string): Promise<string | null> {
    const encrypted = await kv.get(key);
    if (!encrypted) return null;
    try {
      return await decrypt(key, encrypted);
    } catch {
      return null;
    }
  },
  async setItem(key: string, value: string): Promise<void> {
    await kv.set(key, await encrypt(key, value));
  },
  async removeItem(key: string): Promise<void> {
    await kv.remove(key);
    await secure.remove(key);
  },
};
