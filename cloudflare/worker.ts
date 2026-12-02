import { env } from 'cloudflare:workers';
import handler from '@tanstack/react-start/server-entry';
import type { MegaSenaData } from './data-object';
import { buildCsp, buildSecurityHeaders, HSTS_HEADER_VALUE } from '../lib/security/csp';
import { withDrawsEdgeCache, type EdgeCache } from '../lib/cloudflare/edge-cache';
import { BASE_URL } from '../lib/constants';
import siteDomains from '../lib/site-domains.json';

export { MegaSenaData } from './data-object';

interface WorkerEnv {
  DATA: DurableObjectNamespace<MegaSenaData>;
  ASSETS: Fetcher;
  APP_VERSION?: string;
  DEPLOYMENT_STAGE?: string;
  ENVIRONMENT?: string;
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
    return response;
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
    const response = !preventIndexing && siteDomains.redirectDomains.includes(url.hostname)
      ? canonicalRedirect(url)
      : preventIndexing && url.pathname === '/robots.txt'
      ? new Response('User-agent: *\nDisallow: /\n', {
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      })
      : url.pathname.startsWith('/api/')
      ? await database().handle(request, {
        clientIp: request.headers.get('cf-connecting-ip'),
        secure: url.protocol === 'https:',
      })
      : await withDrawsEdgeCache(
        request,
        () => renderPageWithSecurity(request, generateNonce(), secure),
        {
          buildVersion: workerEnv.APP_VERSION ?? 'unknown',
          // The repo-wide bun-types CacheStorage hides the Workers-only default cache.
          cache: (caches as unknown as { default: EdgeCache }).default,
          drawsVersion: () => database().drawsVersion(),
          drawsVersionCache: { freshTtlMs: 30_000, maxStaleMs: 120_000 },
          waitUntil: promise => context.waitUntil(promise),
        },
      );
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
