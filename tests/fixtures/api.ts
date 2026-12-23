import { DatabaseSync } from 'node:sqlite';
import { createApiHandler, type ApiHandlerOptions } from '@/lib/api/handler';
import type { DatabaseLike } from '@/lib/db-transaction';
import { createRateLimiter, RATE_LIMIT_MAX_REQUESTS } from '@/lib/rate-limit';

export const TEST_IP_HASH_SECRET = 'public-api-test-only-secret-0123456789';

/** The production limiter over its own empty database. */
export const freshRateLimiter = () => createRateLimiter(new DatabaseSync(':memory:') as unknown as DatabaseLike);

/** For tests about something else that send more requests than one visitor may. */
export const unmetered: ApiHandlerOptions['checkRateLimit'] = () => ({
  allowed: true, remaining: RATE_LIMIT_MAX_REQUESTS, resetAt: 0, count: 1,
});

/** The production API over the test database. */
export function createTestApi(options: Partial<ApiHandlerOptions> = {}) {
  return createApiHandler({
    appVersion: 'test',
    ipHashSecret: TEST_IP_HASH_SECRET,
    audit: () => {},
    checkRateLimit: freshRateLimiter(),
    ...options,
  });
}
