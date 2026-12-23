/**
 * Worker-side Cache API layer for public routes whose output is a pure function
 * of the build (static pages) or of the stored draws (archive/index/social).
 * Allowlisted HTML is stored only when it carries the completeness marker, and
 * gets a fresh CSP nonce throughout its headers and body on every HIT; the
 * stored policy is never exposed to clients.
 */
import {
  classifyCacheRequest,
  classifyRoute,
  evaluateStoreEligibility,
  evaluateVersionFreshness,
  mergeDrawsVersion,
  type CachedDrawsVersion,
} from '@/lib/state-machines/edge-cache-fsm';

export interface EdgeCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

export interface DrawsVersionCacheConfig {
  /** Freshness window where warm HITs skip the cross-region DO RPC. */
  freshTtlMs: number;
  /** Maximum age for stale-while-revalidate HITs; MISS fills always call DO authoritatively. */
  maxStaleMs: number;
  now?: () => number;
}

export interface DrawsEdgeCacheDependencies {
  cache: EdgeCache;
  /** Release identity; a deploy that changes a renderer must not reuse old entries. */
  buildVersion: string;
  /** Draws revision from the data object; bumps on every new or corrected contest. */
  drawsVersion: () => Promise<string | null>;
  waitUntil: (promise: Promise<unknown>) => void;
  /** Optional bounded monotonic SWR cache for drawsVersion (used in Worker production/staging). */
  drawsVersionCache?: DrawsVersionCacheConfig;
  now?: () => number;
}

// Upper bound for stored page/asset copies; build/draws/year in the key handle invalidation.
const EDGE_TTL_SECONDS = 86400;
const ORIGINAL_CACHE_CONTROL = 'X-Megasena-Origin-Cache-Control';
const CSP_NONCE = /'nonce-([^']+)'/;
const INTERNAL_VERSION_PATH = '/__megasena/draws-version';

/**
 * HTML serialization of `app/_components/edge-cacheable.tsx`. The quoted value
 * cannot occur in the JSON-escaped RSC payload inlined in the same document, so
 * only an element React actually rendered into the HTML matches.
 */
export const EDGE_CACHE_MARKER = 'data-edge-cache="complete"';

// Isolate-local monotonic high-water mark keyed by origin + buildVersion.
const isolateDrawsVersions = new Map<string, CachedDrawsVersion>();

interface SharedWork {
  readonly promise: Promise<unknown>;
  readonly startedAt: number;
}

// One background revalidation per isolate key, so a burst of stale HITs costs one RPC.
const revalidations = new Map<string, SharedWork>();
// Cache API match/put is not atomic. Serialize the writes this isolate owns.
const coloWrites = new Map<string, SharedWork>();
// The platform cancels a request's background work after 30 s and its promise then
// never settles. Work older than this no longer blocks the requests that follow.
const SHARED_WORK_MS = 30_000;

function pendingWork(work: Map<string, SharedWork>, key: string, now: number): Promise<unknown> | undefined {
  const entry = work.get(key);
  return entry && now - entry.startedAt < SHARED_WORK_MS ? entry.promise : undefined;
}

export function resetDrawsVersionIsolateCache(): void {
  isolateDrawsVersions.clear();
  revalidations.clear();
  coloWrites.clear();
}

export function isDeterministicRoute(url: URL): boolean {
  return classifyRoute(url.pathname) === 'draws_deterministic';
}

function isHtmlResponse(response: Response): boolean {
  return /^text\/html(?:;|$)/i.test(response.headers.get('Content-Type') ?? '');
}

function cspNonce(headers: Headers): string | null {
  return CSP_NONCE.exec(headers.get('Content-Security-Policy') ?? '')?.[1] ?? null;
}

// Same shape as proxy.ts: 16 random bytes, base64.
function freshNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary);
}

async function withCacheStatus(response: Response, status: 'HIT' | 'MISS', cacheControl: string | null): Promise<Response> {
  const headers = new Headers(response.headers);
  const nonce = status === 'HIT' ? cspNonce(headers) : null;
  let body: BodyInit | null = response.body;
  if (nonce) {
    // The stored nonce was public once; a replayed value would stop being per-request.
    const replacement = freshNonce();
    for (const [name, value] of [...headers]) {
      if (value.includes(nonce)) headers.set(name, value.replaceAll(nonce, replacement));
    }
    if (isHtmlResponse(response)) {
      body = (await response.text()).replaceAll(nonce, replacement);
      for (const name of ['Content-Length', 'ETag', 'Last-Modified', 'Content-MD5', 'Digest', 'Content-Digest']) headers.delete(name);
    }
  }
  headers.delete(ORIGINAL_CACHE_CONTROL);
  // Only the private Cache API copy may reuse HTML with its stored nonce.
  if (isHtmlResponse(response) && !/\bno-store\b/i.test(cacheControl ?? '')) headers.set('Cache-Control', 'no-store');
  else if (cacheControl === null) headers.delete('Cache-Control');
  else headers.set('Cache-Control', cacheControl);
  headers.set('X-Megasena-Cache', status);
  return new Response(body, { status: response.status, statusText: response.statusText, headers });
}

function versionPointerKey(origin: string, buildVersion: string): Request {
  const search = new URLSearchParams({ build: buildVersion });
  return new Request(`${origin}${INTERNAL_VERSION_PATH}?${search}`);
}

async function readColoVersion(cache: EdgeCache, pointerKey: Request): Promise<CachedDrawsVersion | null> {
  try {
    const res = await cache.match(pointerKey);
    if (!res) return null;
    const parsed = (await res.json()) as { version?: unknown; fetchedAt?: unknown };
    if (typeof parsed.version === 'string' && typeof parsed.fetchedAt === 'number' && Number.isFinite(parsed.fetchedAt)) {
      return { version: parsed.version, fetchedAt: parsed.fetchedAt };
    }
  } catch {
    // Corrupt or unavailable pointer falls back to authoritative RPC.
  }
  return null;
}

async function writeColoVersion(
  cache: EdgeCache,
  pointerKey: Request,
  candidate: CachedDrawsVersion,
  maxStaleMs: number
): Promise<void> {
  const existing = await readColoVersion(cache, pointerKey);
  const merged = mergeDrawsVersion(existing, candidate);
  if (existing && merged.version === existing.version && merged.fetchedAt === existing.fetchedAt) {
    return;
  }
  const ttlSeconds = Math.max(1, Math.ceil(maxStaleMs / 1000));
  await cache.put(
    pointerKey,
    new Response(JSON.stringify(merged), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': `public, max-age=${ttlSeconds}`,
      },
    })
  );
}

function pageKey(origin: string, pathname: string, buildVersion: string, draws: string): Request {
  const search = new URLSearchParams({ build: buildVersion, draws });
  return new Request(`${origin}${pathname}?${search}`);
}

function staticPageKey(origin: string, pathname: string, buildVersion: string, year: number): Request {
  const search = new URLSearchParams({ build: buildVersion, year: String(year) });
  return new Request(`${origin}${pathname}?${search}`);
}

async function renderAndStore(
  render: () => Promise<Response>,
  cache: EdgeCache,
  key: Request,
  html: boolean,
  waitUntil: (promise: Promise<unknown>) => void
): Promise<Response> {
  const response = await render();
  const vary = response.headers.get('Vary')?.split(',').map((name) => name.trim()).filter(Boolean) ?? [];
  const nonce = cspNonce(response.headers);
  const eligibility = evaluateStoreEligibility({
    html,
    status: response.status,
    varyHeaders: vary,
    hasSetCookie: response.headers.has('Set-Cookie'),
    isHtmlContentType: isHtmlResponse(response),
    hasNonce: nonce !== null,
    hasContentEncoding: response.headers.has('Content-Encoding'),
    cacheControl: response.headers.get('Cache-Control') ?? '',
  });
  if (!eligibility.storable) return response;

  const cacheControl = response.headers.get('Cache-Control');
  const store = (body: ArrayBuffer) => {
    const stored = new Headers(response.headers);
    if (cacheControl === null) stored.delete(ORIGINAL_CACHE_CONTROL);
    else stored.set(ORIGINAL_CACHE_CONTROL, cacheControl);
    stored.set('Cache-Control', `public, max-age=${EDGE_TTL_SECONDS}`);
    return cache.put(key, new Response(body, { status: 200, headers: stored }));
  };
  const storeFailed = (error: unknown) => {
    console.warn('edge_cache.store_failed', error instanceof Error ? error.message : String(error));
  };

  if (html) {
    // The visitor gets the stream as it renders (loading shell, theme script); the
    // copy is checked once complete. A streamed page answers 200 even when a
    // fallback or error boundary rendered, so only HTML that carries the
    // completeness marker exactly once is stored.
    if (!response.body) return response;
    const [visitor, copy] = response.body.tee();
    waitUntil(
      new Response(copy)
        .arrayBuffer()
        .then((body) => {
          if (new TextDecoder().decode(body).split(EDGE_CACHE_MARKER).length !== 2) return;
          return store(body);
        })
        .catch(storeFailed)
    );
    return withCacheStatus(new Response(visitor, response), 'MISS', cacheControl);
  }

  const body = await response.arrayBuffer();
  // Other routes retain their original policy: only cacheable HTML supports body rewriting.
  // UTF-8 decoding keeps ASCII runs intact even inside binary data.
  if (nonce && new TextDecoder().decode(body).includes(nonce)) {
    return new Response(body, response);
  }
  waitUntil(store(body.slice(0)).catch(storeFailed));
  return withCacheStatus(new Response(body, response), 'MISS', cacheControl);
}

export async function withDrawsEdgeCache(
  request: Request,
  render: () => Promise<Response>,
  { cache, buildVersion, drawsVersion, waitUntil, drawsVersionCache, now = Date.now }: DrawsEdgeCacheDependencies
): Promise<Response> {
  const url = new URL(request.url);
  const decision = classifyCacheRequest({
    method: request.method,
    pathname: url.pathname,
    search: url.search,
    hasRscParam: url.searchParams.has('_rsc'),
    hasAuthorization: request.headers.has('Authorization'),
    hasCookie: request.headers.has('Cookie'),
    headerNames: [...request.headers.keys()],
    hasUserAgent: Boolean(request.headers.get('User-Agent')),
  });

  if (decision.action === 'bypass') return render();

  if (decision.action === 'lookup_static') {
    const year = new Date(now()).getUTCFullYear();
    const key = staticPageKey(url.origin, url.pathname, buildVersion, year);
    try {
      const cached = await cache.match(key);
      if (cached) return await withCacheStatus(cached, 'HIT', cached.headers.get(ORIGINAL_CACHE_CONTROL));
    } catch (error) {
      console.warn('edge_cache.lookup_failed', error instanceof Error ? error.message : String(error));
      return render();
    }
    return renderAndStore(render, cache, key, true, waitUntil);
  }

  const html = decision.kind === 'html';
  const clock = drawsVersionCache?.now ?? now;

  let key: Request;
  try {
    if (drawsVersionCache) {
      const isolateKey = `${url.origin}|${buildVersion}`;
      const pointerKey = versionPointerKey(url.origin, buildVersion);

      // Returns the value the Durable Object reported to this request: a MISS stores
      // under it, never under a pointer value that came from another read.
      const fetchAuthoritative = async (): Promise<string | null> => {
        // Capture timestamp BEFORE RPC so slow network responses never extend staleness.
        const fetchedAt = clock();
        const fresh = await drawsVersion();
        if (fresh === null) return null;
        const candidate = { version: fresh, fetchedAt };
        const previous = isolateDrawsVersions.get(isolateKey) ?? null;
        const merged = mergeDrawsVersion(previous, candidate);
        if (merged !== previous) {
          isolateDrawsVersions.set(isolateKey, merged);
          const pending = (pendingWork(coloWrites, isolateKey, clock()) ?? Promise.resolve())
            .then(() => writeColoVersion(cache, pointerKey, merged, drawsVersionCache.maxStaleMs))
            .catch(() => { /* best effort */ })
            .finally(() => {
              if (coloWrites.get(isolateKey)?.promise === pending) coloWrites.delete(isolateKey);
            });
          coloWrites.set(isolateKey, { promise: pending, startedAt: clock() });
          waitUntil(pending);
        }
        return fresh;
      };

      const colo = await readColoVersion(cache, pointerKey);
      // Another request may confirm a newer value while the Cache API read is pending.
      let best = isolateDrawsVersions.get(isolateKey) ?? null;
      if (colo) {
        best = mergeDrawsVersion(best, colo);
        isolateDrawsVersions.set(isolateKey, best);
      }

      const freshness = evaluateVersionFreshness(
        best,
        clock(),
        drawsVersionCache.freshTtlMs,
        drawsVersionCache.maxStaleMs
      );

      let lookedUpVersion: string | null = null;
      if (best && freshness !== 'expired') {
        lookedUpVersion = best.version;
        const hintKey = pageKey(url.origin, url.pathname, buildVersion, best.version);
        const cached = await cache.match(hintKey);
        if (cached) {
          if (freshness === 'stale_revalidate' && !pendingWork(revalidations, isolateKey, clock())) {
            const revalidation = fetchAuthoritative()
              .catch(() => { /* preserve current state */ })
              .finally(() => {
                if (revalidations.get(isolateKey)?.promise === revalidation) revalidations.delete(isolateKey);
              });
            revalidations.set(isolateKey, { promise: revalidation, startedAt: clock() });
            waitUntil(revalidation);
          }
          return await withCacheStatus(cached, 'HIT', cached.headers.get(ORIGINAL_CACHE_CONTROL));
        }
      }

      // Cache MISS (or expired pointer): ALWAYS resolve authoritative version so stale hints never fill cache.
      const authoritative = await fetchAuthoritative();
      if (authoritative === null) return render();
      key = pageKey(url.origin, url.pathname, buildVersion, authoritative);
      if (lookedUpVersion !== authoritative) {
        const cached = await cache.match(key);
        if (cached) return await withCacheStatus(cached, 'HIT', cached.headers.get(ORIGINAL_CACHE_CONTROL));
      }
    } else {
      const version = await drawsVersion();
      if (version === null) return render();
      key = pageKey(url.origin, url.pathname, buildVersion, version);
      const cached = await cache.match(key);
      if (cached) return await withCacheStatus(cached, 'HIT', cached.headers.get(ORIGINAL_CACHE_CONTROL));
    }
  } catch (error) {
    console.warn('edge_cache.lookup_failed', error instanceof Error ? error.message : String(error));
    return render();
  }

  return renderAndStore(render, cache, key, html, waitUntil);
}
