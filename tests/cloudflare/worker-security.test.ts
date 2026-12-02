import { describe, expect, it } from 'vitest';
import { buildApiSecurityHeaders, buildCsp, buildSecurityHeaders } from '@/lib/security/csp';

describe('Worker security headers (replaces proxy.ts tests)', () => {
  it('binds production script-src and style-src to per-request nonces without unsafe-inline', () => {
    const nonce = 'nonce-test-value-123';
    const csp = buildCsp({ isDev: false, nonce });
    const headers = buildSecurityHeaders(csp, false);

    expect(headers['Content-Security-Policy']).toContain(`'nonce-${nonce}'`);
    expect(headers['Content-Security-Policy']).not.toContain("'unsafe-inline'");
    expect(headers['Content-Security-Policy']).not.toContain("'unsafe-eval'");
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['Strict-Transport-Security']).toContain('preload');
  });

  it('produces distinct CSP values when minted with distinct nonces', () => {
    const first = buildCsp({ isDev: false, nonce: 'req-one' });
    const second = buildCsp({ isDev: false, nonce: 'req-two' });

    expect(first).not.toBe(second);
    expect(first).toContain("'nonce-req-one'");
    expect(second).toContain("'nonce-req-two'");
  });

  it('applies strict framing and MIME protections on API security headers', () => {
    const apiHeaders = buildApiSecurityHeaders();

    expect(apiHeaders['X-Content-Type-Options']).toBe('nosniff');
    expect(apiHeaders['X-Frame-Options']).toBe('DENY');
  });
});
