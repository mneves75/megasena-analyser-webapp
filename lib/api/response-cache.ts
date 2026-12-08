import { getDatabase } from '@/lib/db';
import { APP_INFO } from '@/lib/constants';

interface ResponseCacheEntry {
  version: string | number | null;
  body: string;
  expiresAt: number;
}

const DEFAULT_MAX_ENTRIES = 32;
const DEFAULT_TTL_MS = 10 * 60 * 1000;

/**
 * Builds a release-scoped cache key from the handler's VALIDATED effective options only.
 * Never key on raw query strings: unknown or duplicate parameters would let
 * clients force cache misses (eviction attack) or collapse semantically
 * different requests into one entry.
 */
export function buildResponseCacheKey(
  route: string,
  options: Record<string, boolean | number | string> = {},
  buildVersion: string = APP_INFO.VERSION
): string {
  const entries = Object.entries(options).sort(([keyA], [keyB]) => keyA.localeCompare(keyB));
  const search = new URLSearchParams({ build: buildVersion });
  for (const [key, value] of entries) {
    search.append(key, String(value));
  }
  return `${route}?${search}`;
}

export function getDrawsVersion(): string | null {
  const row = getDatabase()
    .prepare("SELECT revision FROM cache_revisions WHERE name = 'draws'")
    .get() as { revision: number } | undefined;

  if (!row) {
    return null;
  }

  return String(row.revision);
}

export class ContestResponseCache {
  private readonly entries = new Map<string, ResponseCacheEntry>();

  constructor(
    private readonly maxEntries: number = DEFAULT_MAX_ENTRIES,
    private readonly ttlMs: number = DEFAULT_TTL_MS,
    private readonly now: () => number = Date.now
  ) {
    if (!Number.isInteger(maxEntries) || maxEntries < 1) {
      throw new Error('Response cache size must be a positive integer');
    }
    if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
      throw new Error('Response cache TTL must be a positive number of milliseconds');
    }
  }

  get size(): number {
    return this.entries.size;
  }

  getOrCompute(
    key: string,
    version: string | number | null,
    computePayload: () => unknown,
    { storeNull = true }: { storeNull?: boolean } = {}
  ): string {
    const cached = this.entries.get(key);
    if (cached && cached.version === version && cached.expiresAt > this.now()) {
      return cached.body;
    }

    const payload = computePayload();
    if (payload === null && !storeNull) return 'null';
    const body = JSON.stringify(payload);
    if (typeof body !== 'string') {
      throw new Error('Response cache payload must be JSON serializable');
    }

    this.entries.delete(key);
    if (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey !== undefined) {
        this.entries.delete(oldestKey);
      }
    }
    this.entries.set(key, { version, body, expiresAt: this.now() + this.ttlMs });
    return body;
  }
}
