import { createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';

interface ScryptParams {
  N: number;
  r: number;
  p: number;
}

/**
 * Password hashing cost. N=2^15, r=8, p=3 is one of the combinations OWASP recommends for scrypt (about 0.1 to 0.3 s on a
 * server). Tests use a cheap setting so the suite stays fast; it is never reachable in production.
 */
const CURRENT: ScryptParams = process.env.NODE_ENV === 'test' ? { N: 4096, r: 8, p: 1 } : { N: 32768, r: 8, p: 3 };
const KEYLEN = 32;

function scryptAsync(password: string, salt: Buffer, params: ScryptParams): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, KEYLEN, { N: params.N, r: params.r, p: params.p, maxmem: 256 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key),
    ),
  );
}

/** "scrypt$N$r$p$salt$hash" (base64url). The parameters travel with each hash, so the cost can be raised later. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, CURRENT);
  return ['scrypt', CURRENT.N, CURRENT.r, CURRENT.p, salt.toString('base64url'), key.toString('base64url')].join('$');
}

function parse(stored: string): { params: ScryptParams; salt: Buffer; key: Buffer } | null {
  const [kind, n, r, p, saltB64, keyB64] = stored.split('$');
  const params = { N: Number(n), r: Number(r), p: Number(p) };
  // Refuse absurd parameters from a corrupted record rather than burning memory on them.
  if (
    kind !== 'scrypt' ||
    !saltB64 ||
    !keyB64 ||
    !(params.N >= 1024 && params.N <= 2 ** 20) ||
    !(params.r >= 1 && params.r <= 16) ||
    !(params.p >= 1 && params.p <= 16)
  )
    return null;
  return { params, salt: Buffer.from(saltB64, 'base64url'), key: Buffer.from(keyB64, 'base64url') };
}

// Unknown accounts still cost a hash at the current cost, so response time does not reveal whether an email is registered.
const DUMMY_HASH = [
  'scrypt',
  CURRENT.N,
  CURRENT.r,
  CURRENT.p,
  'AAAAAAAAAAAAAAAAAAAAAA',
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
].join('$');

export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  const parsed = parse(stored ?? DUMMY_HASH);
  if (!parsed) return false;
  const key = await scryptAsync(password, parsed.salt, parsed.params);
  return stored != null && parsed.key.length === key.length && timingSafeEqual(parsed.key, key);
}

/** True if this hash was made with a lower cost than today's: re-hash it while the person's password is in hand. */
export function needsRehash(stored: string): boolean {
  const parsed = parse(stored);
  return !parsed || parsed.params.N < CURRENT.N || parsed.params.r < CURRENT.r || parsed.params.p < CURRENT.p;
}

/** An unguessable token for a cookie. Only its keyed hash is stored. */
export const newToken = () => randomBytes(32).toString('base64url');

export const keyedHash = (secret: string, value: string) =>
  createHmac('sha256', secret).update(value).digest('base64url');

export const sixDigitCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
