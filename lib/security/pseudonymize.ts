import { createHash, createHmac } from 'node:crypto';

const HMAC_ALGORITHM = 'sha256';
const SALT_ROTATION_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const SALT_ROTATION_EPOCH_MS = Date.parse('2026-01-01T00:00:00.000Z');

function currentSaltWindowId(now: number): number {
  return Math.max(0, Math.floor((now - SALT_ROTATION_EPOCH_MS) / SALT_ROTATION_WINDOW_MS));
}

/**
 * Pseudonym for a client network (`rateLimitSubject`: IPv4 address or IPv6
 * /64). It keys the rate limit and is the audited `client_id_hash`: an HMAC
 * whose 30-day window limits long-term linkage. It refuses a missing or short
 * secret, because an unkeyed hash is reversible over the IPv4 space.
 */
export function pseudonymizeClient(subject: string, secret: string, now: number = Date.now()): string {
  const key = secret.trim();
  if (key.length < 32) throw new Error('IP_HASH_SECRET required (at least 32 characters)');
  const windowId = currentSaltWindowId(now);
  return `hmac-sha256:v1:${windowId}:${createHmac(HMAC_ALGORITHM, key).update(`v1:${windowId}:${subject}`).digest('hex')}`;
}

export function hashForAudit(value: string, maxLength: number = 500): string {
  const truncated = value.length > maxLength ? value.slice(0, maxLength) : value;
  return `sha256:${createHash('sha256').update(truncated).digest('hex')}`;
}
