import * as Crypto from 'expo-crypto';

import { afterAttempt, initialPinLock, isLocked, minutesLeft, type PinLockState } from '@/domain/pin-lock';
import { secure } from '@/lib/secure';

/**
 * Parental PIN, stored on this device only: salted SHA-256 in the OS keystore
 * (Keychain / Keystore). It gates leaving child mode and the parental settings
 * screen on this device. Server-side rules (parental_controls) apply anyway.
 */
const PIN_KEY = 'khn.parent_pin';
const LOCK_KEY = 'khn.parent_pin_lock';

const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

async function hash(salt: string, pin: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${salt}:${pin}`);
}

export async function hasParentPin(): Promise<boolean> {
  return (await secure.get(PIN_KEY)) !== null;
}

export async function setParentPin(pin: string): Promise<void> {
  const salt = toHex(Crypto.getRandomBytes(16));
  await secure.set(PIN_KEY, JSON.stringify({ salt, hash: await hash(salt, pin) }));
  await secure.remove(LOCK_KEY);
}

async function readLock(): Promise<PinLockState> {
  try {
    const raw = await secure.get(LOCK_KEY);
    return raw ? (JSON.parse(raw) as PinLockState) : initialPinLock;
  } catch {
    return initialPinLock;
  }
}

export type PinCheck = { ok: true } | { ok: false; lockedMinutes: number | null };

export async function verifyParentPin(pin: string): Promise<PinCheck> {
  const now = Date.now();
  const lock = await readLock();
  if (isLocked(lock, now)) return { ok: false, lockedMinutes: minutesLeft(lock, now) };
  const raw = await secure.get(PIN_KEY);
  if (!raw) return { ok: false, lockedMinutes: null };
  const stored = JSON.parse(raw) as { salt: string; hash: string };
  const ok = (await hash(stored.salt, pin)) === stored.hash;
  const next = afterAttempt(lock, ok, now);
  await secure.set(LOCK_KEY, JSON.stringify(next));
  if (ok) return { ok: true };
  return { ok: false, lockedMinutes: isLocked(next, now) ? minutesLeft(next, now) : null };
}

/** Forget the parent code (sign-out or account deletion on this device). */
export async function clearParentPin(): Promise<void> {
  await secure.remove(PIN_KEY);
  await secure.remove(LOCK_KEY);
}
