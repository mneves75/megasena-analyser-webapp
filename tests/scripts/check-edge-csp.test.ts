import { describe, expect, it } from 'vitest';
import { buildApiSecurityHeaders, buildCsp } from '../../lib/security/csp';
import { findCspProblems, type EdgeResponse } from '../../scripts/check-edge-csp';

const page = (nonce: string, change: Partial<EdgeResponse> = {}): EdgeResponse => ({
  status: 200, csp: buildCsp({ nonce }), html: `<script nonce="${nonce}">1</script><script src="/cdn-cgi/x.js"></script>`, ...change,
});
const api: EdgeResponse = { status: 200, csp: buildApiSecurityHeaders()['Content-Security-Policy']!, html: '' };

describe('findCspProblems', () => {
  it('accepts the app policy, also next to a script that Cloudflare added', () => {
    expect(findCspProblems(page('a'), page('b'), api)).toEqual([]);
  });

  it.each<[string, EdgeResponse, EdgeResponse, EdgeResponse, string]>([
    ['a missing page policy', page('a', { csp: null }), page('b'), api, 'CSP da página'],
    ['a policy without a nonce', page('a', { csp: "script-src 'self'" }), page('b'), api, 'CSP da página'],
    ['one more allowed source', page('a', { csp: buildCsp({ nonce: 'a' }).replace("img-src 'self'", "img-src 'self' https://example.com") }), page('b'), api, 'CSP da página'],
    ['a reused nonce', page('a'), page('a'), api, 'mesmo nonce'],
    ['HTML with another nonce', page('a', { html: '<script nonce="old">1</script>' }), page('b'), api, 'nonce do HTML'],
    ['the page policy on the API', page('a'), page('b'), { ...api, csp: buildCsp({ nonce: 'a' }) }, 'CSP da API'],
  ])('rejects %s', (_case, first, second, health, problem) => {
    expect(findCspProblems(first, second, health)).toEqual([expect.stringContaining(problem)]);
  });

  it('does not blame the app for a refusal by the edge', () => {
    expect(findCspProblems(page('a', { status: 429, csp: null }), page('b'), api)).toEqual([expect.stringContaining('HTTP 429')]);
  });
});
