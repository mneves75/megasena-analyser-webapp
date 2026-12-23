import { afterEach, expect, it, vi } from 'vitest';
import '@/lib/log-context.runtime';
import { runWithLogSink } from '@/lib/logger';
import { RATE_LIMIT_MAX_REQUESTS, RATE_LIMIT_WINDOW_MS } from '@/lib/rate-limit';
import { createTestApi, freshRateLimiter } from '@/tests/fixtures/api';
import { checkProperty, integer, pick } from './check-property';

afterEach(() => { vi.useRealTimers(); });

const many = <T>(random: () => number, max: number, make: () => T): T[] =>
  Array.from({ length: integer(random, 1, max) }, make);
const withoutOne = <T>(items: readonly T[]): T[][] =>
  items.length > 1 ? items.map((_, index) => items.filter((_item, other) => other !== index)) : [];

it('no visitor gets more than the quota in a window, and nobody spends the quota of another', async () => {
  vi.useFakeTimers({ now: Date.parse('2026-06-01T12:00:00.000Z') });
  await checkProperty({
    seed: 0x7a11,
    // Each case sends up to 880 requests.
    cases: 64,
    // Bursts from three visitors, with waits that land on both sides of a window's end.
    generate: (random) => many(random, 8, () => ({
      visitor: pick(random, ['a', 'b', 'c']),
      requests: integer(random, 1, RATE_LIMIT_MAX_REQUESTS + 10),
      waitMs: pick(random, [0, 1, integer(random, 0, RATE_LIMIT_WINDOW_MS),
        RATE_LIMIT_WINDOW_MS - 1, RATE_LIMIT_WINDOW_MS, RATE_LIMIT_WINDOW_MS + 1]),
    })),
    shrink: withoutOne,
    check: (bursts) => {
      const limiter = freshRateLimiter();
      const windows = new Map<string, { count: number; resetAt: number }>();
      for (const { visitor, requests, waitMs } of bursts) {
        vi.setSystemTime(Date.now() + waitMs);
        for (let request = 0; request < requests; request++) {
          const current = windows.get(visitor);
          const next = current && Date.now() < current.resetAt
            ? { count: current.count + 1, resetAt: current.resetAt }
            : { count: 1, resetAt: Date.now() + RATE_LIMIT_WINDOW_MS };
          windows.set(visitor, next);
          const { count, resetAt, allowed, remaining } = limiter(visitor);
          // Compared by hand: one `expect` for each of about 16,000 requests takes most of the test's time.
          if (count !== next.count || resetAt !== next.resetAt || allowed !== (count <= RATE_LIMIT_MAX_REQUESTS)
            || remaining !== Math.max(0, RATE_LIMIT_MAX_REQUESTS - count)) {
            throw new Error(`Expected ${JSON.stringify(next)}, got ${JSON.stringify({ count, resetAt, allowed, remaining })}`);
          }
        }
      }
    },
  });
});

it('a flood writes rows for its first rejection in the window only, whatever it asks for', async () => {
  await checkProperty({
    seed: 0xf100d,
    generate: (random) => many(random, 6, () => ({
      path: pick(random, ['/api/health', '/api/missing', '/api/draws?contest=x']),
      method: pick(random, ['GET', 'POST', 'OPTIONS']),
      origin: pick(random, [null, 'https://untrusted.example']),
    })),
    shrink: withoutOne,
    check: async (flood) => {
      const audits: unknown[] = [];
      const logs: string[] = [];
      let count = RATE_LIMIT_MAX_REQUESTS;
      const api = createTestApi({
        audit: (event) => { audits.push(event); },
        checkRateLimit: () => ({ allowed: false, remaining: 0, resetAt: Date.now() + 1000, count: ++count }),
      });
      await runWithLogSink((entry) => { logs.push(entry.event); }, async () => {
        for (const { path, method, origin } of flood) {
          const headers = new Headers(origin ? { origin } : {});
          const response = await api.fetch(
            new Request(`https://example.com${path}`, { method, headers }), { clientIp: '203.0.113.70' });
          expect(response.status).toBe(429);
          expect(response.headers.get('Retry-After')).toBe('1');
          expect(response.headers.get('X-RateLimit-Remaining')).toBe('0');
        }
      });
      const [first] = flood;
      expect(audits).toHaveLength(first?.path === '/api/missing' ? 0 : 1);
      expect(logs.sort()).toEqual([
        'api.rate_limit_exceeded', 'api.request_completed', ...(first?.origin ? ['security.cors_origin_rejected'] : []),
      ]);
    },
  });
});
