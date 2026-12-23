import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDrawsVersionIsolateCache, withDrawsEdgeCache, type EdgeCache } from '@/lib/cloudflare/edge-cache';
import { APP_INFO } from '@/lib/constants';
import { CONTEST_OG_CACHE_CONTROL } from '@/lib/og/contest-png';
import { gzipSync } from 'node:zlib';

// Real clients send a User-Agent; HTML requests without one bypass the cache.
const BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36';
function clientRequest(path: string, init: RequestInit = {}): Request {
  const headers = new Headers(init.headers);
  if (!headers.has('User-Agent')) headers.set('User-Agent', BROWSER_UA);
  return new Request(new URL(path, 'https://example.com'), { ...init, headers });
}

class MemoryCache implements EdgeCache {
  readonly entries = new Map<string, Response>();
  async match(request: Request): Promise<Response | undefined> {
    return this.entries.get(request.url)?.clone();
  }
  async put(request: Request, response: Response): Promise<void> {
    this.entries.set(request.url, response);
  }
}

function setup(version: string | null = '3065') {
  const cache = new MemoryCache();
  const pending: Promise<unknown>[] = [];
  const state = { version };
  const deps = {
    cache,
    buildVersion: APP_INFO.VERSION,
    drawsVersion: vi.fn(async () => state.version),
    waitUntil: (promise: Promise<unknown>) => { pending.push(promise); },
  };
  const flush = () => Promise.all(pending.splice(0));
  return { cache, deps, state, flush };
}

const cacheStatus = (response: Response) => response.headers.get('X-Megasena-Cache');
const image = (body = 'png-1', cacheControl = 'public, max-age=0, must-revalidate') =>
  vi.fn(async () => new Response(body, { headers: { 'Content-Type': 'image/png', 'Cache-Control': cacheControl } }));

const STORED_NONCE = 'MDEyMzQ1Njc4OWFiY2RlZg==';
// Complete pages carry the marker rendered by src/components/edge-cacheable.tsx.
const MARKER_HTML = '<div hidden="" data-edge-cache="complete"></div>';
const HTML_BODY = `<!doctype html><html lang="pt-BR"><head><style nonce="${STORED_NONCE}">body{margin:0}</style></head><body>${MARKER_HTML}<h1>Concurso 3000</h1><script nonce="${STORED_NONCE}">run({"nonce":"${STORED_NONCE}"})</script></body></html>`;
const HTML_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'Content-Security-Policy': `script-src 'nonce-${STORED_NONCE}' 'strict-dynamic'; style-src 'nonce-${STORED_NONCE}'`,
  'Content-Security-Policy-Report-Only': `script-src 'nonce-${STORED_NONCE}'`,
  'X-Nonce': STORED_NONCE,
};
const html = (body = HTML_BODY, headers: Record<string, string> = {}) =>
  vi.fn(async () => new Response(body, { headers: { ...HTML_HEADERS, ...headers } }));
const nonceOf = (response: Response) =>
  /'nonce-([^']+)'/.exec(response.headers.get('Content-Security-Policy') ?? '')?.[1];

/** A bypassed request reaches the renderer, and neither reads nor fills an empty or a warm cache. */
async function expectBypass(warmPath: string, request: () => Request, makeRender: () => ReturnType<typeof image>) {
  for (const warm of [false, true]) {
    const { cache, deps, flush } = setup();
    if (warm) {
      await withDrawsEdgeCache(clientRequest(warmPath), makeRender(), deps);
      await flush();
      expect(cache.entries.size).toBe(1);
    }
    deps.drawsVersion.mockClear();
    const match = vi.spyOn(cache, 'match');
    const put = vi.spyOn(cache, 'put');
    const render = makeRender();
    const response = await withDrawsEdgeCache(request(), render, deps);
    await flush();
    expect(cacheStatus(response)).toBeNull();
    expect(render).toHaveBeenCalledTimes(1);
    expect(deps.drawsVersion).not.toHaveBeenCalled();
    expect(match).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  }
}

describe('Worker edge cache for social images, sitemap and llms.txt', () => {
  it.each([
    ['/concurso/3000/opengraph-image', CONTEST_OG_CACHE_CONTROL],
    ['/concurso/1/twitter-image', CONTEST_OG_CACHE_CONTROL],
    ['/opengraph-image', 'public, max-age=0, must-revalidate'],
    ['/twitter-image', 'public, max-age=0, must-revalidate'],
    ['/sitemap.xml', 'public, max-age=600'],
    ['/llms.txt', 'public, max-age=600'],
  ])('renders %s once, keeps its own client policy and ignores the query string', async (path, policy) => {
    const { cache, deps, flush } = setup();
    const render = image('png-1', policy);
    const miss = await withDrawsEdgeCache(clientRequest(`${path}?a=1`), render, deps);
    await flush();
    const hit = await withDrawsEdgeCache(clientRequest(`${path}?b=2`), render, deps);

    expect(render).toHaveBeenCalledTimes(1);
    expect([miss, hit].map(cacheStatus)).toEqual(['MISS', 'HIT']);
    for (const response of [miss, hit]) {
      expect(await response.text()).toBe('png-1');
      expect(response.headers.get('Cache-Control')).toBe(policy);
      expect(response.headers.get('Content-Type')).toBe('image/png');
    }
    // Only the stored copy gets the bounded edge TTL.
    const stored = [...cache.entries.values()];
    expect(stored).toHaveLength(1);
    expect(stored[0]!.headers.get('Cache-Control')).toBe('public, max-age=86400');
  });

  it('invalidates by itself when a new contest changes the draws revision', async () => {
    const { deps, state, flush } = setup('3065');
    const render = vi.fn(async () => new Response(`contest-${state.version}`, { headers: { 'Cache-Control': 'public, max-age=600' } }));
    await withDrawsEdgeCache(clientRequest('/sitemap.xml'), render, deps);
    await flush();
    state.version = '3066';
    const fresh = await withDrawsEdgeCache(clientRequest('/sitemap.xml'), render, deps);
    await flush();
    const cached = await withDrawsEdgeCache(clientRequest('/sitemap.xml'), render, deps);

    expect([fresh, cached].map(cacheStatus)).toEqual(['MISS', 'HIT']);
    expect(await fresh.text()).toBe('contest-3066');
    expect(await cached.text()).toBe('contest-3066');
  });

  it('separates releases so a deploy never serves output from the previous renderer', async () => {
    const { cache, deps, flush } = setup();
    await withDrawsEdgeCache(clientRequest('/llms.txt'), image('old'), deps);
    await flush();
    const nextBuild = `${deps.buildVersion}-next`;
    const afterDeploy = await withDrawsEdgeCache(clientRequest('/llms.txt'), image('new'), { ...deps, buildVersion: nextBuild });
    await flush();
    expect(await afterDeploy.text()).toBe('new');
    const keys = [...cache.entries.keys()].map(key => new URL(key).searchParams);
    expect(keys.map(key => [key.get('build'), key.get('draws')])).toEqual([[APP_INFO.VERSION, '3065'], [nextBuild, '3065']]);
  });

  it('gives a nonce in the headers a fresh value on every HIT', async () => {
    const { deps, flush } = setup();
    const render = vi.fn(async () => new Response('png', {
      headers: { 'Cache-Control': 'public, max-age=0', 'Content-Security-Policy': HTML_HEADERS['Content-Security-Policy'] },
    }));
    const visit = () => withDrawsEdgeCache(clientRequest('/concurso/3000/opengraph-image'), render, deps);
    const miss = await visit();
    await flush();
    const nonces = [miss, await visit(), await visit()].map(nonceOf);
    expect(nonces[0]).toBe(STORED_NONCE);
    expect(new Set(nonces).size).toBe(3);
  });

  it('does not store a body that embeds its CSP nonce', async () => {
    const { cache, deps, flush } = setup();
    const response = new Response(`<script nonce="${STORED_NONCE}"></script>`, {
      headers: { 'Cache-Control': 'public, max-age=600', 'Content-Security-Policy': `script-src 'nonce-${STORED_NONCE}'` },
    });
    const result = await withDrawsEdgeCache(clientRequest('/llms.txt'), async () => response, deps);
    await flush();
    expect(await result.text()).toContain(STORED_NONCE);
    expect(cache.entries.size).toBe(0);
  });

  it.each<[string, number, Record<string, string>]>([
    ['private', 200, { 'Cache-Control': 'private, no-cache, no-store, max-age=0, must-revalidate' }],
    ['no-store', 200, { 'Cache-Control': 'no-store' }],
    ['no policy', 200, {}],
    ['cookie', 200, { 'Cache-Control': 'public, max-age=600', 'Set-Cookie': 'a=b' }],
    ['not found', 404, { 'Cache-Control': 'public, max-age=600' }],
    ['failure', 500, { 'Cache-Control': 'public, max-age=600' }],
  ])('never stores an answer that is not public and complete: %s', async (_name, status, headers) => {
    const { cache, deps, flush } = setup();
    const result = await withDrawsEdgeCache(
      clientRequest('/sitemap.xml'), async () => new Response('x', { status, headers }), deps);
    await flush();
    expect(result.status).toBe(status);
    expect(cacheStatus(result)).toBeNull();
    expect(cache.entries.size).toBe(0);
  });

  it('renders without storing while the draws revision is unknown', async () => {
    const { cache, deps, flush } = setup(null);
    const response = await withDrawsEdgeCache(clientRequest('/sitemap.xml'), image(), deps);
    await flush();
    expect(await response.text()).toBe('png-1');
    expect(cache.entries.size).toBe(0);
  });

  it('falls back to rendering when the cache or revision lookup fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const { deps } = setup();
      deps.cache.match = async () => { throw new Error('cache unavailable'); };
      expect((await withDrawsEdgeCache(clientRequest('/sitemap.xml'), image(), deps)).status).toBe(200);
      deps.drawsVersion.mockRejectedValueOnce(new Error('rpc failed'));
      expect((await withDrawsEdgeCache(clientRequest('/sitemap.xml'), image(), deps)).status).toBe(200);
      expect(warn).toHaveBeenCalledTimes(2);
    } finally {
      warn.mockRestore();
    }
  });
});

describe('Worker edge cache for HTML', () => {
  it('streams a MISS to the visitor before the page finishes and stores it once complete', async () => {
    const { cache, deps, flush } = setup();
    const [head, tail] = [HTML_BODY.slice(0, HTML_BODY.indexOf(MARKER_HTML)), HTML_BODY.slice(HTML_BODY.indexOf(MARKER_HTML))];
    const encoder = new TextEncoder();
    let finish!: () => void;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(head));
        finish = () => { controller.enqueue(encoder.encode(tail)); controller.close(); };
      },
    });
    const miss = await withDrawsEdgeCache(
      clientRequest('/dashboard/statistics'), async () => new Response(body, { headers: HTML_HEADERS }), deps);
    const reader = miss.body!.getReader();
    expect(new TextDecoder().decode((await reader.read()).value)).toBe(head);
    expect(cacheStatus(miss)).toBe('MISS');
    expect(cache.entries.size).toBe(0);

    finish();
    while (!(await reader.read()).done) { /* drain */ }
    await flush();
    expect(cache.entries.size).toBe(1);
  });

  it.each(['/', '/dashboard', '/dashboard/statistics', '/resultados', '/numeros', '/mega-da-virada',
    '/concurso/1', '/concurso/999999', '/numeros/1', '/numeros/60', '/resultados/1996', '/resultados/2100'])(
    'caches %s and gives each HIT a fresh nonce in every header and in the whole body', async (path) => {
      const { cache, deps, flush } = setup();
      const render = html();
      const visit = () => withDrawsEdgeCache(clientRequest(path), render, deps);
      const miss = await visit();
      await flush();
      expect(cacheStatus(miss)).toBe('MISS');
      for (const [name, value] of Object.entries(HTML_HEADERS)) expect(miss.headers.get(name)).toBe(value);
      expect(await miss.text()).toBe(HTML_BODY);
      const [stored] = [...cache.entries.values()];
      expect(stored!.headers.get('Cache-Control')).toBe('public, max-age=86400');

      const nonces = [STORED_NONCE];
      for (const hit of [await visit(), await visit()]) {
        const nonce = nonceOf(hit)!;
        expect(cacheStatus(hit)).toBe('HIT');
        expect(nonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
        // The visitor gets the origin's headers back, `no-store` included, with only the nonce changed.
        for (const [name, value] of Object.entries(HTML_HEADERS)) {
          expect(hit.headers.get(name)).toBe(value.replaceAll(STORED_NONCE, nonce));
        }
        expect(hit.headers.has('X-Megasena-Origin-Cache-Control')).toBe(false);
        expect(await hit.text()).toBe(HTML_BODY.replaceAll(STORED_NONCE, nonce));
        nonces.push(nonce);
      }
      expect(new Set(nonces).size).toBe(3);
      expect(render).toHaveBeenCalledTimes(1);
    }
  );

  it.each([
    // A fallback, a streamed error boundary or a loading shell.
    ['no marker', HTML_BODY.replace(MARKER_HTML, '')],
    // The marker only as escaped script data: it was never rendered.
    ['a marker inside script data', HTML_BODY.replace(MARKER_HTML, '<script>push("{\\"data-edge-cache\\":\\"complete\\"}")</script>')],
    ['two markers', HTML_BODY.replace('</body>', `${MARKER_HTML}</body>`)],
  ])('never stores a page with %s: the visitor still gets it unchanged', async (_name, body) => {
    const { cache, deps, flush } = setup();
    const render = html(body);
    for (let pass = 0; pass < 2; pass++) {
      const response = await withDrawsEdgeCache(clientRequest('/concurso/3000'), render, deps);
      await flush();
      expect(cacheStatus(response)).toBe('MISS');
      expect(nonceOf(response)).toBe(STORED_NONCE);
      expect(await response.text()).toBe(body);
    }
    expect(render).toHaveBeenCalledTimes(2);
    expect(cache.entries.size).toBe(0);
  });

  it('prevents downstream reuse of a nonce when origin Cache-Control is absent', async () => {
    const { deps, flush } = setup();
    const headers = new Headers(HTML_HEADERS);
    headers.delete('Cache-Control');
    const visit = () => withDrawsEdgeCache(clientRequest('/concurso/3000'), async () => new Response(HTML_BODY, { headers }), deps);
    const miss = await visit();
    await flush();
    const hit = await visit();
    expect([miss, hit].map(cacheStatus)).toEqual(['MISS', 'HIT']);
    expect([miss, hit].map(response => response.headers.get('Cache-Control'))).toEqual(['no-store', 'no-store']);
  });

  it.each<[string, number, Record<string, string>]>([
    ['no CSP', 200, { 'Content-Security-Policy': '' }],
    ['a CSP without a nonce', 200, { 'Content-Security-Policy': "default-src 'none'" }],
    ['an empty nonce', 200, { 'Content-Security-Policy': "script-src 'nonce-'" }],
    ['another content type', 200, { 'Content-Type': 'text/x-component' }],
    ['a cookie', 200, { 'Set-Cookie': 'a=b' }],
    ['Vary: *', 200, { Vary: '*' }],
    ['Vary on a header outside the key', 200, { Vary: 'Accept-Encoding, Accept-Language' }],
    ['a redirect', 301, {}],
    ['a missing page', 404, {}],
    ['a failure', 500, {}],
  ])('does not store HTML with %s', async (_name, status, headers) => {
    const { cache, deps, flush } = setup();
    const response = new Response(HTML_BODY, { status, headers: { ...HTML_HEADERS, ...headers } });
    const result = await withDrawsEdgeCache(clientRequest('/concurso/3000'), async () => response, deps);
    await flush();
    expect(result).toBe(response);
    expect(cache.entries.size).toBe(0);
  });

  it('caches HTML whose Vary names only the encoding and the headers that always bypass', async () => {
    const { deps, flush } = setup();
    const render = html(HTML_BODY, { Vary: 'RSC, Next-Url, X-Vinext-Rsc-Render-Mode, Accept-Encoding' });
    await withDrawsEdgeCache(clientRequest('/concurso/3000'), render, deps);
    await flush();
    expect(cacheStatus(await withDrawsEdgeCache(clientRequest('/concurso/3000'), render, deps))).toBe('HIT');
  });

  it('leaves compressed HTML untouched and outside the nonce-rewriting cache', async () => {
    const { cache, deps, flush } = setup();
    const body = new Uint8Array(gzipSync(HTML_BODY));
    const response = await withDrawsEdgeCache(
      clientRequest('/concurso/3000'), async () => new Response(body, { headers: { ...HTML_HEADERS, 'Content-Encoding': 'gzip' } }), deps);
    await flush();
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(body);
    expect(response.headers.get('Content-Encoding')).toBe('gzip');
    expect(cacheStatus(response)).toBeNull();
    expect(cache.entries.size).toBe(0);
  });

  it('removes stale representation headers after rewriting an HTML nonce', async () => {
    const { deps, flush } = setup();
    const stale = {
      'Content-Length': String(HTML_BODY.length), ETag: '"original"', 'Last-Modified': 'Mon, 26 Oct 2026 06:00:00 GMT',
      'Content-MD5': 'original-digest', Digest: 'sha-256=original', 'Content-Digest': 'sha-256=:original:',
    };
    const render = html(HTML_BODY, stale);
    await withDrawsEdgeCache(clientRequest('/concurso/3000'), render, deps);
    await flush();
    const hit = await withDrawsEdgeCache(clientRequest('/concurso/3000'), render, deps);
    expect(cacheStatus(hit)).toBe('HIT');
    expect(Object.keys(stale).filter(name => hit.headers.has(name))).toEqual([]);
  });
});

describe('Requests that bypass the edge cache', () => {
  // One header for each alternative of the two header patterns, plus the private ones.
  it.each(['Cookie', 'Authorization', 'rsc', 'next-url', 'x-vinext-rsc-render-mode', 'x-nextjs-data',
    'x-middleware-prefetch', 'x-rsc-action', 'x-tsr-serverfn', 'Range', 'If-None-Match'])(
    'neither reads nor writes when %s is present, even empty', async (header) => {
      for (const value of ['', '1']) {
        await expectBypass('/concurso/3000', () => clientRequest('/concurso/3000', { headers: { [header]: value } }), html);
        await expectBypass('/llms.txt', () => clientRequest('/llms.txt', { headers: { [header]: value } }), image);
      }
    }
  );

  it.each(['/?x=1', '/concurso/3005?qa', '/numeros/10?=', '/resultados/2025?utm_source=x', '/numeros?_rsc', '/about?x=1'])(
    'renders HTML with a query string apart from the cache: %s', async (target) => {
      await expectBypass(target.slice(0, target.indexOf('?')), () => clientRequest(target), html);
    }
  );

  it('renders HTML for a request without a User-Agent apart from the cache', async () => {
    await expectBypass('/dashboard', () => new Request('https://example.com/dashboard'), html);
    await expectBypass('/dashboard', () => clientRequest('/dashboard', { headers: { 'User-Agent': '' } }), html);
  });

  it.each(['HEAD', 'POST'])('renders %s requests apart from the cache', async (method) => {
    await expectBypass('/concurso/3000', () => clientRequest('/concurso/3000', { method }), html);
  });

  it.each(['/api/draws', '/_serverFn/hash', '/dashboard/generator', '/numeros/', '/Dashboard', '/about/', '/About', '/index.html', '//',
    '/concurso/abc', '/concurso/0', '/concurso/01', '/concurso/1000000', '/concurso/3000/', '/concurso/3000/extra', '/concurso/1.5',
    '/numeros/0', '/numeros/61', '/numeros/-1', '/resultados/1995', '/resultados/2101', '/resultados/02025',
    '/concurso/01/opengraph-image', '/concurso/x/opengraph-image', '/sitemap.xml/extra'])(
    'never caches the unlisted path %s', async (path) => {
      const { cache, deps, flush } = setup();
      const response = await withDrawsEdgeCache(clientRequest(`https://example.com${path}`), html(), deps);
      await flush();
      expect(cacheStatus(response)).toBeNull();
      expect(cache.entries.size).toBe(0);
      expect(deps.drawsVersion).not.toHaveBeenCalled();
    }
  );
});

describe('Static HTML routes and monotonic bounded-SWR drawsVersion cache', () => {
  beforeEach(() => {
    resetDrawsVersionIsolateCache();
  });

  const STATIC_ROUTES = ['/about', '/privacy', '/privacy/direitos', '/terms'] as const;
  const pointer = new Request(`https://example.com/__megasena/draws-version?build=${APP_INFO.VERSION}`);
  /** The Worker's own pointer windows, on a clock the test moves. */
  const withPointer = <T extends object>(deps: T, now: () => number) =>
    ({ ...deps, drawsVersionCache: { freshTtlMs: 30_000, maxStaleMs: 120_000, now } });

  it.each(STATIC_ROUTES)('caches static page %s with 0 DO RPCs and rewrites a fresh nonce per HIT', async (path) => {
    let clock = Date.UTC(2026, 10, 29, 0, 0, 0);
    const { deps, flush } = setup();
    const render = html();
    const req = () => clientRequest(path);

    const miss = await withDrawsEdgeCache(req(), render, { ...deps, now: () => clock });
    await flush();
    expect(cacheStatus(miss)).toBe('MISS');
    expect(deps.drawsVersion).not.toHaveBeenCalled();

    const hit1 = await withDrawsEdgeCache(req(), render, { ...deps, now: () => clock });
    const hit2 = await withDrawsEdgeCache(req(), render, { ...deps, now: () => clock });
    expect(cacheStatus(hit1)).toBe('HIT');
    expect(cacheStatus(hit2)).toBe('HIT');
    expect(hit1.headers.get('Cache-Control')).toBe('no-store');
    expect(deps.drawsVersion).not.toHaveBeenCalled();
    expect(render).toHaveBeenCalledTimes(1);

    const n1 = nonceOf(hit1)!;
    const n2 = nonceOf(hit2)!;
    expect(n1).not.toBe(STORED_NONCE);
    expect(n2).not.toBe(n1);
    expect(await hit1.text()).toBe(HTML_BODY.replaceAll(STORED_NONCE, n1));

    // Rolling into next UTC year invalidates static cache key (footer copyright year).
    clock = Date.UTC(2027, 0, 1, 0, 0, 0);
    const nextYear = await withDrawsEdgeCache(req(), render, { ...deps, now: () => clock });
    await flush();
    expect(cacheStatus(nextYear)).toBe('MISS');
    expect(render).toHaveBeenCalledTimes(2);
    expect(deps.drawsVersion).not.toHaveBeenCalled();
  });

  it('skips DO RPC on warm HIT within freshTtlMs and refreshes in background during stale_revalidate', async () => {
    let clock = 1_000_000;
    const { cache, deps, state, flush } = setup('1.23.0:10');
    const put = vi.spyOn(cache, 'put');
    const render = html();
    const cacheOpts = withPointer(deps, () => clock);
    const req = () => clientRequest('/concurso/3000');

    // Cold MISS calls DO once.
    const miss = await withDrawsEdgeCache(req(), render, cacheOpts);
    await flush();
    expect(cacheStatus(miss)).toBe('MISS');
    expect(deps.drawsVersion).toHaveBeenCalledTimes(1);
    expect(put.mock.calls.filter(([key]) => key.url.includes('/__megasena/draws-version'))).toHaveLength(1);

    // Warm HIT within freshTtlMs (t+10s): 0 DO RPCs.
    clock += 10_000;
    const hitFresh = await withDrawsEdgeCache(req(), render, cacheOpts);
    await flush();
    expect(cacheStatus(hitFresh)).toBe('HIT');
    expect(deps.drawsVersion).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledTimes(1);
    expect(put.mock.calls.filter(([key]) => key.url.includes('/__megasena/draws-version'))).toHaveLength(1);

    // Stale window (t+45s): immediate HIT + background DO refresh picks up 1.23.0:11.
    state.version = '1.23.0:11';
    clock += 35_000;
    const hitStale = await withDrawsEdgeCache(req(), render, cacheOpts);
    expect(cacheStatus(hitStale)).toBe('HIT');
    await flush();
    expect(deps.drawsVersion).toHaveBeenCalledTimes(2);
    expect(put.mock.calls.filter(([key]) => key.url.includes('/__megasena/draws-version'))).toHaveLength(2);

    // Next request sees 1.23.0:11 and misses cleanly to render fresh HTML.
    clock += 1_000;
    const afterRevalidate = await withDrawsEdgeCache(req(), render, cacheOpts);
    await flush();
    expect(cacheStatus(afterRevalidate)).toBe('MISS');
    expect(render).toHaveBeenCalledTimes(2);
  });

  it('merges a delayed colo read against the latest isolate confirmation', async () => {
    let clock = 1_000_000;
    const { cache, deps, state, flush } = setup('build:10');
    const render = html();
    const opts = withPointer(deps, () => clock);
    const firstPage = clientRequest('/concurso/3000');
    await withDrawsEdgeCache(firstPage, render, opts);
    await flush();

    const originalMatch = cache.match.bind(cache);
    let release!: () => void;
    const blocked = new Promise<void>(resolve => { release = resolve; });
    vi.spyOn(cache, 'match').mockImplementationOnce(async key => {
      const old = await originalMatch(key);
      await blocked;
      return old;
    });
    const delayed = withDrawsEdgeCache(firstPage, render, opts);

    clock += 1_000;
    state.version = 'build:11';
    await withDrawsEdgeCache(clientRequest('/concurso/3001'), render, opts);
    await flush();
    release();

    expect(cacheStatus(await delayed)).toBe('MISS');
    await flush();
    const revision = [...cache.entries.keys()].map(key => new URL(key))
      .find(key => key.pathname === '/concurso/3000' && key.searchParams.get('draws') === 'build:11');
    expect(revision).toBeDefined();
  });

  it('serializes local puts so a delayed write cannot replace a newer confirmation', async () => {
    let clock = 1_000_000;
    const { cache, deps, state, flush } = setup('build:10');
    const render = html();
    const apply = cache.put.bind(cache);
    const opts = withPointer(deps, () => clock);
    let begin!: () => void;
    let release!: () => void;
    const writing = new Promise<void>(resolve => { begin = resolve; });
    const blocked = new Promise<void>(resolve => { release = resolve; });
    let pointerWrites = 0;
    vi.spyOn(cache, 'put').mockImplementation(async (key, response) => {
      if (key.url === pointer.url && ++pointerWrites === 1) {
        begin();
        await blocked;
      }
      await apply(key, response);
    });

    await withDrawsEdgeCache(clientRequest('/concurso/3000'), render, opts);
    await writing;
    clock += 1_000;
    state.version = 'build:11';
    await withDrawsEdgeCache(clientRequest('/concurso/3001'), render, opts);
    release();
    await flush();
    expect(pointerWrites).toBe(2);
    expect(await (await cache.match(pointer))?.json()).toEqual({ version: 'build:11', fetchedAt: clock });
  });

  it('coalesces concurrent stale-window revalidations into one DO RPC per isolate', async () => {
    let clock = 2_000_000;
    const { deps, flush } = setup('1.23.0:10');
    const render = html();
    const cacheOpts = withPointer(deps, () => clock);
    const req = () => clientRequest('/concurso/3000');
    await withDrawsEdgeCache(req(), render, cacheOpts);
    await flush();
    expect(deps.drawsVersion).toHaveBeenCalledTimes(1);

    // The revalidation RPC stays in flight while the burst of stale HITs arrives.
    let release!: () => void;
    const inFlight = new Promise<void>((resolve) => { release = resolve; });
    deps.drawsVersion.mockImplementationOnce(async () => { await inFlight; return '1.23.0:10'; });
    clock += 45_000;
    const hits = await Promise.all(Array.from({ length: 5 }, () => withDrawsEdgeCache(req(), render, cacheOpts)));
    release();
    await flush();
    expect(hits.map(cacheStatus)).toEqual(Array(5).fill('HIT'));
    expect(deps.drawsVersion).toHaveBeenCalledTimes(2);

    // Once the revalidation lands, a later stale window can revalidate again.
    clock += 45_000;
    await withDrawsEdgeCache(req(), render, cacheOpts);
    await flush();
    expect(deps.drawsVersion).toHaveBeenCalledTimes(3);
  });

  it('revalidates again after a request died with the shared work it had started', async () => {
    let clock = 2_000_000;
    const { cache, deps, state } = setup('1.23.0:10');
    const render = html();
    const opts = withPointer(deps, () => clock);
    const visit = async () => {
      await withDrawsEdgeCache(clientRequest('/concurso/3000'), render, opts);
      await new Promise((resolve) => setTimeout(resolve, 0));
    };
    await visit();
    const died = new Promise<never>(() => {});
    deps.drawsVersion.mockImplementationOnce(() => died);
    clock += 45_000;
    await visit();
    clock += 1_000;
    await visit();
    expect(deps.drawsVersion).toHaveBeenCalledTimes(2);

    // The work is presumed dead: this visit starts it again, and its pointer write dies.
    state.version = '1.23.0:11';
    vi.spyOn(cache, 'put').mockImplementationOnce(() => died);
    clock += 35_000;
    await visit();
    expect(deps.drawsVersion).toHaveBeenCalledTimes(3);

    // A dead write does not hold back the next one either.
    clock += 45_000;
    state.version = '1.23.0:12';
    await withDrawsEdgeCache(clientRequest('/concurso/3001'), render, opts);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await (await cache.match(pointer))?.json()).toEqual({ version: '1.23.0:12', fetchedAt: clock });
  });

  it('on pointer expiry with unchanged drawsVersion, verifies with DO and still serves HIT', async () => {
    let clock = 2_000_000;
    const { deps, flush } = setup('1.23.0:10');
    const render = html();
    const cacheOpts = withPointer(deps, () => clock);
    const req = () => clientRequest('/concurso/3000');

    await withDrawsEdgeCache(req(), render, cacheOpts);
    await flush();
    expect(deps.drawsVersion).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledTimes(1);

    // Advance past maxStaleMs (130s): pointer expires, DO confirms 1.23.0:10, cached page still HITs!
    clock += 130_000;
    const hitAfterExpiry = await withDrawsEdgeCache(req(), render, cacheOpts);
    await flush();
    expect(cacheStatus(hitAfterExpiry)).toBe('HIT');
    expect(deps.drawsVersion).toHaveBeenCalledTimes(2);
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('never fills cache under a stale hint on MISS: always resolves authoritative version first', async () => {
    let clock = 3_000_000;
    const { cache, deps, state, flush } = setup('1.23.0:10');
    const render = html();
    const cacheOpts = withPointer(deps, () => clock);

    // Prime pointer to 1.23.0:10 via /concurso/3000.
    await withDrawsEdgeCache(clientRequest('/concurso/3000'), render, cacheOpts);
    await flush();

    // New draw publishes (1.23.0:11) while pointer is still fresh.
    state.version = '1.23.0:11';
    clock += 5_000;

    // Uncached /concurso/3001 misses hint key, MUST call DO authoritatively and store under 1.23.0:11 (never 1.23.0:10).
    const res = await withDrawsEdgeCache(clientRequest('/concurso/3001'), render, cacheOpts);
    await flush();
    expect(cacheStatus(res)).toBe('MISS');
    expect(deps.drawsVersion).toHaveBeenCalledTimes(2);
    const storedUrls = [...cache.entries.keys()];
    expect(storedUrls.some((u) => u.includes('/concurso/3001') && u.includes('1.23.0%3A11'))).toBe(true);
    expect(storedUrls.some((u) => u.includes('/concurso/3001') && u.includes('1.23.0%3A10'))).toBe(false);
  });

  it('keeps the earlier-landed pointer when a concurrent DO read resolves late, and accepts a DO build rollover', async () => {
    let clock = 4_000_000;
    const { cache, deps, flush } = setup('1.23.0:10');
    const render = html();
    let resolveSlow!: (v: string) => void;
    const slowPromise = new Promise<string>((r) => { resolveSlow = r; });

    let call = 0;
    deps.drawsVersion = vi.fn(async () => {
      call++;
      if (call === 1) return slowPromise; // Starts at t=0, resolves late with stale 1.23.0:10
      if (call === 2) return '1.23.0:11'; // Finishes earlier with newer 1.23.0:11
      return '1.24.0:11'; // Later DO build rollover
    });
    const cacheOpts = withPointer(deps, () => clock);

    const req1 = withDrawsEdgeCache(clientRequest('/concurso/3000'), render, cacheOpts);
    clock += 1_000;
    const req2 = withDrawsEdgeCache(clientRequest('/concurso/3001'), render, cacheOpts);
    await req2;
    await flush();

    // Now the older slow RPC finishes with 1.23.0:10.
    clock += 2_000;
    resolveSlow('1.23.0:10');
    await req1;
    await flush();

    // Both reads started at the same frozen instant, so the late 1.23.0:10 does not replace 1.23.0:11.
    const hit = await withDrawsEdgeCache(clientRequest('/concurso/3001'), render, cacheOpts);
    expect(cacheStatus(hit)).toBe('HIT');
    expect((await (await cache.match(pointer))?.json())?.version).toBe('1.23.0:11');

    // After expiry, DO build rollover (1.23.0:11 -> 1.24.0:11) is accepted.
    clock += 130_000;
    const rollover = await withDrawsEdgeCache(clientRequest('/concurso/3001'), render, cacheOpts);
    await flush();
    expect(cacheStatus(rollover)).toBe('MISS');
    expect((await (await cache.match(pointer))?.json())?.version).toBe('1.24.0:11');
  });

  it('advances the colo pointer timestamp fence on fresh same-version MISS so a delayed cross-isolate RPC cannot overwrite it', async () => {
    let clock = 5_000_000;
    const { cache, flush } = setup('1.23.1:10');
    const render = html();

    // Load two distinct module instances to simulate two separate Worker isolates sharing only the colo cache.
    vi.resetModules();
    const isolateA = await import('../../lib/cloudflare/edge-cache');
    vi.resetModules();
    const isolateB = await import('../../lib/cloudflare/edge-cache');
    expect(isolateA.withDrawsEdgeCache).not.toBe(isolateB.withDrawsEdgeCache);

    const pending: Promise<unknown>[] = [];
    const waitUntil = (p: Promise<unknown>) => { pending.push(p); };
    const flushAll = async () => {
      await flush();
      while (pending.length) {
        await Promise.all(pending.splice(0));
      }
    };
    const makeOpts = (drawsVersion: () => Promise<string | null>) => ({
      cache,
      buildVersion: APP_INFO.VERSION,
      drawsVersion,
      waitUntil,
      drawsVersionCache: { freshTtlMs: 30_000, maxStaleMs: 120_000, now: () => clock },
    });

    // Prime colo pointer with :10@t0 via isolate B.
    await isolateB.withDrawsEdgeCache(
      clientRequest('/concurso/3000'),
      render,
      makeOpts(async () => '1.23.1:10')
    );
    await flushAll();

    // Isolate A starts a MISS RPC at t1 (t0+1s) and will resolve late with pre-rollback :11.
    clock += 1_000;
    let markRpcAStarted!: () => void;
    const rpcAStarted = new Promise<void>((r) => { markRpcAStarted = r; });
    let releaseIsolateA!: () => void;
    const gateA = new Promise<void>((r) => { releaseIsolateA = r; });
    const reqA = isolateA.withDrawsEdgeCache(
      clientRequest('/concurso/3001'),
      render,
      makeOpts(async () => {
        markRpcAStarted();
        await gateA;
        return '1.23.1:11';
      })
    );
    // Guarantee isolate A captured fetchedAt = t1 before advancing the clock.
    await rpcAStarted;

    // After rollback, isolate B starts a MISS RPC at t2 (t0+2s) and confirms :10@t2 (same version, fresh).
    // Advancing fetchedAt to t2 in the colo cache is the fence that rejects A's delayed :11@t1.
    clock += 1_000;
    await isolateB.withDrawsEdgeCache(
      clientRequest('/concurso/3002'),
      render,
      makeOpts(async () => '1.23.1:10')
    );
    await flushAll();

    // Now isolate A's delayed :11@t1 resolves: it must NOT overwrite :10@t2 in the shared colo cache.
    releaseIsolateA();
    await reqA;
    await flushAll();

    const finalPointer = await cache.match(pointer);
    expect(await finalPointer?.json()).toEqual({ version: '1.23.1:10', fetchedAt: 5_002_000 });
  });
});
