export const HSTS_HEADER_VALUE = 'max-age=31536000; includeSubDomains; preload';

export function buildCsp({ nonce, isSecure = true }: { nonce: string; isSecure?: boolean }): string {
  const directives = [
    // Fetch directives - control where resources can be loaded from
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    // CSP3: when script-src-elem is present it fully replaces script-src for
    // <script> elements, with no fallback. Without 'strict-dynamic' here the
    // bare 'self' would be honoured, letting any same-origin script element load
    // with no nonce — strictly weaker than the script-src above. Repeating
    // 'strict-dynamic' makes 'self' inert and keeps one effective policy.
    `script-src-elem 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "frame-src 'none'",
    "worker-src 'self'",
    "manifest-src 'self'",

    // Document directives
    "base-uri 'self'",
    "form-action 'self'",

    // Navigation directives
    "frame-ancestors 'none'",

    // Only upgrade to HTTPS when actually served over HTTPS
    isSecure ? 'upgrade-insecure-requests' : null,
  ].filter(Boolean);

  return directives.join('; ');
}

export function buildSecurityHeaders(csp: string, isSecure = true): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Security-Policy': csp,
    'Cross-Origin-Embedder-Policy': 'require-corp',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'geolocation=(), microphone=(), camera=(), payment=(), usb=()',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'X-DNS-Prefetch-Control': 'off',
  };

  if (isSecure) {
    headers['Strict-Transport-Security'] = HSTS_HEADER_VALUE;
  }

  return headers;
}

export function buildApiSecurityHeaders(isSecure = true): Record<string, string> {
  const headers: Record<string, string> = {
    // Dynamic JSON; never store in a shared/CDN cache. Prevents the edge from
    // serving a stale /api/health (and other endpoints) across deploys.
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'geolocation=(), microphone=(), camera=(), payment=(), usb=()',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'X-DNS-Prefetch-Control': 'off',
  };

  if (isSecure) {
    headers['Strict-Transport-Security'] = HSTS_HEADER_VALUE;
  }

  return headers;
}
