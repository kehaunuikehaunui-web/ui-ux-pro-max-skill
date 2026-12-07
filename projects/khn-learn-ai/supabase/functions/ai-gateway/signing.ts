/**
 * Review tokens: the reviewer step returns an HMAC over the exact content it
 * reviewed, and `course.save` only stores content carrying a valid token. A
 * client therefore cannot save an "AI course" that skipped the review or was
 * altered after it.
 */
const encoder = new TextEncoder();
const TOKEN_TTL_MS = 2 * 60 * 60 * 1000;

function hex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(text: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', encoder.encode(text)));
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** `payload` must be the Zod-parsed objects (stable key order), so both sides hash the same JSON. */
export async function signReview(secret: string, learnerId: string, payload: unknown, now = Date.now()): Promise<string> {
  const expires = now + TOKEN_TTL_MS;
  const digest = await sha256Hex(JSON.stringify(payload));
  return `${expires}.${await hmacHex(secret, `${expires}.${learnerId}.${digest}`)}`;
}

export async function verifyReview(secret: string, learnerId: string, payload: unknown, token: string, now = Date.now()): Promise<boolean> {
  const [expiresRaw, signature] = token.split('.');
  const expires = Number(expiresRaw);
  if (!signature || !Number.isFinite(expires) || expires < now) return false;
  const digest = await sha256Hex(JSON.stringify(payload));
  return timingSafeEqual(signature, await hmacHex(secret, `${expires}.${learnerId}.${digest}`));
}
