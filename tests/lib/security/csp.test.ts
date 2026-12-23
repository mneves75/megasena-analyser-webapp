import { describe, expect, it } from 'vitest';
import { buildApiSecurityHeaders, buildCsp, buildSecurityHeaders } from '@/lib/security/csp';

describe('page policy', () => {
  it('runs only what carries the nonce of the request, and loads nothing from other origins', () => {
    // script-src-elem has no fallback to script-src, so it repeats 'strict-dynamic'.
    expect(buildCsp({ nonce: 'abc123' }).split('; ')).toEqual([
      "default-src 'self'",
      "script-src 'self' 'nonce-abc123' 'strict-dynamic'",
      "script-src-elem 'self' 'nonce-abc123' 'strict-dynamic'",
      "style-src 'self' 'nonce-abc123'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "object-src 'none'",
      "frame-src 'none'",
      "worker-src 'self'",
      "manifest-src 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      'upgrade-insecure-requests',
    ]);
  });

  it('asks for HTTPS only when served over HTTPS', () => {
    expect(buildCsp({ nonce: 'abc123', isSecure: false })).not.toContain('upgrade-insecure-requests');
    expect(buildSecurityHeaders('csp', false)).not.toHaveProperty('Strict-Transport-Security');
    expect(buildApiSecurityHeaders(false)).not.toHaveProperty('Strict-Transport-Security');
  });
});

it('sends every page header', () => {
  expect(buildSecurityHeaders('csp')).toEqual({
    'Content-Security-Policy': 'csp',
    'Cross-Origin-Embedder-Policy': 'require-corp',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'geolocation=(), microphone=(), camera=(), payment=(), usb=()',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'X-DNS-Prefetch-Control': 'off',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
  });
});

it('sends every API header, and no cache may keep the answer', () => {
  expect(buildApiSecurityHeaders()).toEqual({
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'geolocation=(), microphone=(), camera=(), payment=(), usb=()',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'X-DNS-Prefetch-Control': 'off',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
  });
});
