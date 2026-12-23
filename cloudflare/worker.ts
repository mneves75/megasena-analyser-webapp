import { env } from 'cloudflare:workers';
import handler from '@tanstack/react-start/server-entry';
import type { MegaSenaData } from './data-object';
import { buildCsp, buildSecurityHeaders, HSTS_HEADER_VALUE } from '../lib/security/csp';
import { withDrawsEdgeCache, type EdgeCache } from '../lib/cloudflare/edge-cache';
import {
  CONTEST_OG_CACHE_CONTROL,
  renderBrandIconPng,
  renderDefaultOgPng,
} from '../lib/og/contest-png';
import { isScannerProbePath } from '../lib/security/scanner-guard';
import { BASE_URL } from '../lib/constants';
import siteDomains from '../lib/site-domains.json';

export { MegaSenaData } from './data-object';

interface WorkerEnv {
  DATA: DurableObjectNamespace<MegaSenaData>;
  ASSETS?: Fetcher;
  APP_VERSION?: string;
  BUILD_ID?: string;
  DEPLOYMENT_STAGE?: string;
  ENVIRONMENT?: string;
}

const STATIC_BRAND_IMAGE_ASSETS = new Map<
  string,
  { assetPath: string; fallback: () => Promise<Uint8Array<ArrayBuffer>> }
>([
  ['/opengraph-image', { assetPath: '/og-default.png', fallback: renderDefaultOgPng }],
  ['/twitter-image', { assetPath: '/og-default.png', fallback: renderDefaultOgPng }],
  ['/icon', { assetPath: '/icon.png', fallback: () => renderBrandIconPng(32) }],
  ['/apple-icon', { assetPath: '/apple-icon.png', fallback: () => renderBrandIconPng(180) }],
]);

const brandImageFallbackCache = new Map<string, Promise<Uint8Array<ArrayBuffer>>>();

function getBrandImageFallback(
  assetPath: string,
  render: () => Promise<Uint8Array<ArrayBuffer>>,
): Promise<Uint8Array<ArrayBuffer>> {
  const existing = brandImageFallbackCache.get(assetPath);
  if (existing) {
    return existing;
  }
  const promise = render().catch((error) => {
    brandImageFallbackCache.delete(assetPath);
    throw error;
  });
  brandImageFallbackCache.set(assetPath, promise);
  return promise;
}

function database() {
  const namespace = (env as unknown as WorkerEnv).DATA;
  return namespace.get(namespace.idFromName('megasena'));
}

function canonicalRedirect(url: URL): Response {
  const target = new URL(BASE_URL);
  // Assigning the path separately prevents //host paths from changing authority.
  target.pathname = url.pathname;
  target.search = url.search;
  return Response.redirect(target.href, 301);
}

function generateNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function applyNonHtmlSecurityHeaders(headers: Headers): void {
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  if (!headers.has('Content-Security-Policy')) {
    headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  }
}

async function serveBrandImage(
  request: Request,
  url: URL,
  workerEnv: WorkerEnv,
): Promise<Response | null> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return null;
  }
  const entry = STATIC_BRAND_IMAGE_ASSETS.get(url.pathname);
  if (!entry) {
    return null;
  }

  if (workerEnv.ASSETS) {
    const assetUrl = new URL(entry.assetPath, url.origin);
    // Omit conditional/Range headers so ASSETS serves a deterministic 200 without
    // triggering a CPU PNG fallback on 304 or status corruption on 206.
    const assetResponse = await workerEnv.ASSETS.fetch(
      new Request(assetUrl.toString(), { method: request.method }),
    );
    if (assetResponse.status === 200) {
      const headers = new Headers(assetResponse.headers);
      headers.set('Content-Type', 'image/png');
      headers.set('Cache-Control', CONTEST_OG_CACHE_CONTROL);
      applyNonHtmlSecurityHeaders(headers);
      return new Response(request.method === 'HEAD' ? null : assetResponse.body, {
        status: 200,
        headers,
      });
    }
    await assetResponse.body?.cancel().catch(() => {});
  }

  const png = await getBrandImageFallback(entry.assetPath, entry.fallback);
  const headers = new Headers({
    'Content-Type': 'image/png',
    'Cache-Control': CONTEST_OG_CACHE_CONTROL,
  });
  applyNonHtmlSecurityHeaders(headers);
  return new Response(request.method === 'HEAD' ? null : png, {
    status: 200,
    headers,
  });
}

async function renderPageWithSecurity(
  request: Request,
  nonce: string,
  secure: boolean,
): Promise<Response> {
  const cleanedHeaders = new Headers(request.headers);
  cleanedHeaders.delete('x-nonce');
  const forwarded = new Request(request, { headers: cleanedHeaders });
  const response = await handler.fetch(forwarded, {
    context: { nonce },
  });
  const contentType = response.headers.get('Content-Type') ?? '';
  if (!/^text\/html(?:;|$)/i.test(contentType)) {
    const headers = new Headers(response.headers);
    applyNonHtmlSecurityHeaders(headers);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }
  const headers = new Headers(response.headers);
  const csp = buildCsp({ isDev: false, nonce, isSecure: secure });
  const secHeaders = buildSecurityHeaders(csp, false, secure);
  for (const [key, value] of Object.entries(secHeaders)) {
    headers.set(key, value);
  }
  if (!headers.has('Cache-Control')) {
    headers.set('Cache-Control', 'no-store');
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

const worker = {
  async fetch(request: Request, workerEnv: WorkerEnv, context: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    // Missing or unrecognized stage must not make a candidate indexable.
    const preventIndexing = workerEnv.DEPLOYMENT_STAGE !== 'production';
    // The Worker receives the edge's actual URL; forwarded headers cannot assert TLS.
    const secure = workerEnv.ENVIRONMENT === 'production' && url.protocol === 'https:';

    let response: Response;
    if (!preventIndexing && siteDomains.redirectDomains.includes(url.hostname)) {
      response = canonicalRedirect(url);
    } else if (preventIndexing && url.pathname === '/robots.txt') {
      response = new Response('User-agent: *\nDisallow: /\n', {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
          'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
        },
      });
    } else if (isScannerProbePath(url.pathname)) {
      response = new Response('Not Found', {
        status: 404,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
          'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
        },
      });
    } else if (url.pathname.startsWith('/api/')) {
      response = await database().handle(request, {
        clientIp: request.headers.get('cf-connecting-ip'),
        secure: url.protocol === 'https:',
      });
    } else {
      const staticImage = await serveBrandImage(request, url, workerEnv);
      response = staticImage ?? await withDrawsEdgeCache(
        request,
        () => renderPageWithSecurity(request, generateNonce(), secure),
        {
          buildVersion: `${workerEnv.APP_VERSION ?? 'unknown'}-${workerEnv.BUILD_ID ?? 'local'}`,
          // The repo-wide bun-types CacheStorage hides the Workers-only default cache.
          cache: (caches as unknown as { default: EdgeCache }).default,
          drawsVersion: () => database().drawsVersion(),
          drawsVersionCache: { freshTtlMs: 30_000, maxStaleMs: 120_000 },
          waitUntil: promise => context.waitUntil(promise),
        },
      );
    }

    if (!preventIndexing && !secure) return response;
    const headers = new Headers(response.headers);
    if (preventIndexing) headers.set('X-Robots-Tag', 'noindex, nofollow');
    if (secure) headers.set('Strict-Transport-Security', HSTS_HEADER_VALUE);
    return new Response(response.body, {
      status: response.status, statusText: response.statusText, headers,
    });
  },
};

export default worker;
