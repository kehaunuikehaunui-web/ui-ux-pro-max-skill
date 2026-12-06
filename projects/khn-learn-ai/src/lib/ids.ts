import * as Crypto from 'expo-crypto';

/** RFC 4122 v4 UUID generated from the platform CSPRNG. */
export function newId(): string {
  return Crypto.randomUUID();
}
