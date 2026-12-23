import { describe, expect, it, vi } from 'vitest';
import * as pseudonymize from '../../lib/security/pseudonymize';
import { createTestApi, TEST_IP_HASH_SECRET } from '../fixtures/api';

vi.mock('../../lib/security/pseudonymize', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/security/pseudonymize')>();
  return { ...actual, pseudonymizeClient: vi.fn(actual.pseudonymizeClient) };
});

describe('rate-limit key', () => {
  it('is computed once per request and is the audited client id', async () => {
    const audit = vi.fn();
    const checkRateLimit = vi.fn(() => ({ allowed: true, remaining: 7, resetAt: 1, count: 1 }));
    const handler = createTestApi({ audit, checkRateLimit });
    vi.mocked(pseudonymize.pseudonymizeClient).mockClear();
    const response = await handler.fetch(new Request('https://example.com/api/health'), { clientIp: '203.0.113.41' });
    expect(response.headers.get('X-RateLimit-Remaining')).toBe('7');
    expect(pseudonymize.pseudonymizeClient).toHaveBeenCalledTimes(1);
    const key = checkRateLimit.mock.calls[0]?.[0];
    expect(key).toMatch(/^hmac-sha256:v1:/);
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ clientIdHash: key }));
  });
});

describe('peers', () => {
  it('meters a call without a visitor address under the shared unknown subject', async () => {
    const checkRateLimit = vi.fn(() => ({ allowed: true, remaining: 98, resetAt: 1, count: 1 }));
    const handler = createTestApi({ checkRateLimit });
    const response = await handler.fetch(new Request('https://example.com/api/health'), { clientIp: null, secure: true });
    expect(checkRateLimit).toHaveBeenCalledWith('unknown');
    expect(response.headers.get('X-RateLimit-Remaining')).toBe('98');
  });

  it('meters a call under the address the Worker saw, not one the visitor claims', async () => {
    const checkRateLimit = vi.fn(() => ({ allowed: true, remaining: 98, resetAt: 1, count: 1 }));
    const handler = createTestApi({ checkRateLimit });
    await handler.fetch(new Request('https://example.com/api/health', { headers: {
      'cf-connecting-ip': '198.51.100.1', 'x-real-ip': '198.51.100.2', 'x-forwarded-for': '198.51.100.3',
    } }), { clientIp: '192.0.2.1', secure: true });
    const expected = (await vi.importActual<typeof import('../../lib/security/pseudonymize')>('../../lib/security/pseudonymize'))
      .pseudonymizeClient('192.0.2.1', TEST_IP_HASH_SECRET);
    expect(checkRateLimit).toHaveBeenCalledWith(expected);
  });
});
