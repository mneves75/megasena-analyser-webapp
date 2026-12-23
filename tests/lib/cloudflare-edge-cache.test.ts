import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isDeterministicRoute,
  resetDrawsVersionIsolateCache,
  withDrawsEdgeCache,
  type EdgeCache,
} from '@/lib/cloudflare/edge-cache';
import { APP_INFO } from '@/lib/constants';
import { CONTEST_OG_CACHE_CONTROL } from '@/lib/og/contest-png';
import { gzipSync } from 'node:zlib';

// Real clients send a User-Agent; HTML requests without one bypass the cache.
const BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36';
function clientRequest(input: string, init: RequestInit = {}): Request {
  const headers = new Headers(init.headers);
  if (!headers.has('User-Agent')) headers.set('User-Agent', BROWSER_UA);
  return new Request(input, { ...init, headers });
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

const image = (body = 'png-1', cacheControl = 'public, max-age=0, must-revalidate') =>
  vi.fn(async () => new Response(body, { headers: { 'Content-Type': 'image/png', 'Cache-Control': cacheControl } }));

describe('Worker edge cache for deterministic draw-derived routes', () => {
  it.each([
    ['/_serverFn/hash', {}],
    ['/concurso/3000', { 'x-tsr-serverfn': '' }],
    ['/about', { 'X-TSR-Router': '1' }],
    ['/concurso/3000/opengraph-image', { 'x-tsr-router': '1' }],
  ] as const)('bypasses both cache layers for TanStack requests to %s', async (path, headers) => {
    const { cache, deps, flush } = setup();
    const match = vi.spyOn(cache, 'match');
    const put = vi.spyOn(cache, 'put');
    await withDrawsEdgeCache(clientRequest(`https://example.com${path}`, { headers }), image(), deps);
    await flush();
    expect(deps.drawsVersion).not.toHaveBeenCalled();
    expect(match).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });

  it('stores a contest PNG with the shared immutable policy and preserves the origin header on HIT', async () => {
    const { deps, flush } = setup();
    const request = clientRequest('https://example.com/concurso/3000/opengraph-image');
    const render = image('png', CONTEST_OG_CACHE_CONTROL);
    const miss = await withDrawsEdgeCache(request, render, deps);
    await flush();
    const hit = await withDrawsEdgeCache(request, render, deps);
    expect(render).toHaveBeenCalledTimes(1);
    expect(miss.headers.get('Cache-Control')).toBe(CONTEST_OG_CACHE_CONTROL);
    expect(hit.headers.get('Cache-Control')).toBe(CONTEST_OG_CACHE_CONTROL);
    expect(hit.headers.get('X-Megasena-Cache')).toBe('HIT');
  });

  it('matches only public, draw-derived, request-independent routes', () => {
    for (const path of ['/concurso/3000/opengraph-image', '/concurso/1/twitter-image', '/opengraph-image', '/twitter-image', '/sitemap.xml', '/llms.txt']) {
      expect(isDeterministicRoute(new URL(`https://example.com${path}`)), path).toBe(true);
    }
    for (const path of ['/', '/concurso/3000', '/dashboard/statistics', '/api/draws', '/concurso/01/opengraph-image', '/concurso/x/opengraph-image', '/sitemap.xml/extra']) {
      expect(isDeterministicRoute(new URL(`https://example.com${path}`)), path).toBe(false);
    }
  });

  it('renders once on a miss and serves later requests from the cache', async () => {
    const { deps, flush } = setup();
    const render = image();
    const request = () => clientRequest('https://example.com/concurso/3000/opengraph-image');

    const miss = await withDrawsEdgeCache(request(), render, deps);
    await flush();
    const hit = await withDrawsEdgeCache(request(), render, deps);

    expect(render).toHaveBeenCalledTimes(1);
    expect(miss.headers.get('X-Megasena-Cache')).toBe('MISS');
    expect(hit.headers.get('X-Megasena-Cache')).toBe('HIT');
    expect(await miss.text()).toBe('png-1');
    expect(await hit.text()).toBe('png-1');
    // Clients keep the application's own policy; only the stored copy gets an edge TTL.
    expect(hit.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
    expect(hit.headers.get('Content-Type')).toBe('image/png');
  });

  it('stores the copy with a bounded edge TTL', async () => {
    const { cache, deps, flush } = setup();
    await withDrawsEdgeCache(clientRequest('https://example.com/sitemap.xml'), image('xml', 'public, max-age=600'), deps);
    await flush();
    const [stored] = [...cache.entries.values()];
    expect(stored?.headers.get('Cache-Control')).toBe('public, max-age=86400');
  });

  it('invalidates by itself when a new contest changes the draws revision', async () => {
    const { deps, state, flush } = setup('3065');
    let body = 'contest-3065';
    const render = vi.fn(async () => new Response(body, { headers: { 'Cache-Control': 'public, max-age=600' } }));
    const request = () => clientRequest('https://example.com/sitemap.xml');

    await withDrawsEdgeCache(request(), render, deps);
    await flush();
    state.version = '3066';
    body = 'contest-3066';
    const fresh = await withDrawsEdgeCache(request(), render, deps);
    await flush();
    const cached = await withDrawsEdgeCache(request(), render, deps);

    expect(render).toHaveBeenCalledTimes(2);
    expect(fresh.headers.get('X-Megasena-Cache')).toBe('MISS');
    expect(await fresh.text()).toBe('contest-3066');
    expect(await cached.text()).toBe('contest-3066');
  });

  it('separates releases so a deploy never serves output from the previous renderer', async () => {
    const { cache, deps, flush } = setup();
    const request = () => clientRequest('https://example.com/llms.txt');
    await withDrawsEdgeCache(request(), image('old', 'public, max-age=600'), deps);
    await flush();
    const renderNew = image('new', 'public, max-age=600');
    const nextBuild = `${deps.buildVersion}-next`;
    const afterDeploy = await withDrawsEdgeCache(request(), renderNew, { ...deps, buildVersion: nextBuild });
    await flush();
    expect(renderNew).toHaveBeenCalledTimes(1);
    expect(await afterDeploy.text()).toBe('new');
    const keys = [...cache.entries.keys()].map(key => new URL(key));
    expect(keys.map(key => key.searchParams.get('build'))).toEqual([APP_INFO.VERSION, nextBuild]);
    expect(keys.map(key => key.searchParams.get('draws'))).toEqual(['3065', '3065']);
  });

  it.each(['Authorization', 'Cookie'])('bypasses cache reads and writes for requests carrying %s', async (header) => {
    const { cache, deps, flush } = setup();
    const match = vi.spyOn(cache, 'match');
    const put = vi.spyOn(cache, 'put');
    const url = 'https://example.com/llms.txt';
    const personalized = image('personalized', 'public, max-age=600');

    // A private request must neither populate an empty cache nor read a warm one.
    for (const warm of [false, true]) {
      if (warm) {
        await withDrawsEdgeCache(clientRequest(url), image('public', 'public, max-age=600'), deps);
        await flush();
      }
      vi.clearAllMocks();
      // Presence alone is enough to bypass, even if a proxy leaves an empty header.
      for (const value of ['test-value', '']) {
        const response = await withDrawsEdgeCache(clientRequest(url, { headers: { [header]: value } }), personalized, deps);
        await flush();
        expect(await response.text()).toBe('personalized');
        expect(response.headers.has('X-Megasena-Cache')).toBe(false);
      }
      expect(personalized).toHaveBeenCalledTimes(2);
      expect(deps.drawsVersion).not.toHaveBeenCalled();
      expect(match).not.toHaveBeenCalled();
      expect(put).not.toHaveBeenCalled();
      expect(cache.entries.size).toBe(warm ? 1 : 0);
    }
  });

  it('never replays a CSP nonce: each response carries a fresh one', async () => {
    const { deps, flush } = setup();
    const csp = "script-src 'self' 'nonce-Zmlyc3Q=' 'strict-dynamic'; style-src 'self' 'nonce-Zmlyc3Q='";
    const render = vi.fn(async () => new Response('png', {
      headers: { 'Cache-Control': 'public, max-age=0, must-revalidate', 'Content-Security-Policy': csp },
    }));
    const request = () => clientRequest('https://example.com/concurso/3000/opengraph-image');
    const miss = await withDrawsEdgeCache(request(), render, deps);
    await flush();
    const first = await withDrawsEdgeCache(request(), render, deps);
    const second = await withDrawsEdgeCache(request(), render, deps);

    expect(miss.headers.get('Content-Security-Policy')).toBe(csp);
    const nonces = [first, second].map(response => {
      const policy = response.headers.get('Content-Security-Policy') ?? '';
      const found = [...policy.matchAll(/'nonce-([^']+)'/g)].map(match => match[1]);
      expect(found).toHaveLength(2);
      expect(new Set(found).size).toBe(1);
      expect(policy.replaceAll(found[0]!, 'N')).toBe(csp.replaceAll('Zmlyc3Q=', 'N'));
      return found[0];
    });
    expect(nonces[0]).not.toBe('Zmlyc3Q=');
    expect(nonces[1]).not.toBe(nonces[0]);
  });

  it('does not store a body that embeds its CSP nonce', async () => {
    const { cache, deps, flush } = setup();
    const response = new Response('<script nonce="Zmlyc3Q="></script>', {
      headers: { 'Cache-Control': 'public, max-age=600', 'Content-Security-Policy': "script-src 'nonce-Zmlyc3Q='" },
    });
    const result = await withDrawsEdgeCache(clientRequest('https://example.com/llms.txt'), async () => response, deps);
    await flush();
    expect(await result.text()).toContain('Zmlyc3Q=');
    expect(cache.entries.size).toBe(0);
  });

  it.each(['/opengraph-image', '/sitemap.xml', '/llms.txt'])(
    '%s ignores query strings so cache-busting parameters cannot multiply entries', async (path) => {
      const { cache, deps, flush } = setup();
      const render = image();
      await withDrawsEdgeCache(clientRequest(`https://example.com${path}?a=1`), render, deps);
      await flush();
      const hit = await withDrawsEdgeCache(clientRequest(`https://example.com${path}?b=2`), render, deps);
      expect(render).toHaveBeenCalledTimes(1);
      expect(hit.headers.get('X-Megasena-Cache')).toBe('HIT');
      expect(await hit.text()).toBe('png-1');
      expect(cache.entries.size).toBe(1);
    }
  );

  it('never stores private, no-store, cookie-bearing or unsuccessful responses', async () => {
    const responses = [
      new Response('x', { headers: { 'Cache-Control': 'private, no-cache, no-store, max-age=0, must-revalidate' } }),
      new Response('x', { headers: { 'Cache-Control': 'no-store' } }),
      new Response('x'),
      new Response('x', { headers: { 'Cache-Control': 'public, max-age=600', 'Set-Cookie': 'a=b' } }),
      new Response('x', { status: 404, headers: { 'Cache-Control': 'public, max-age=600' } }),
      new Response('x', { status: 500, headers: { 'Cache-Control': 'public, max-age=600' } }),
    ];
    for (const response of responses) {
      const { cache, deps, flush } = setup();
      const result = await withDrawsEdgeCache(clientRequest('https://example.com/sitemap.xml'), async () => response, deps);
      await flush();
      expect(result.status).toBe(response.status);
      expect(result.headers.has('X-Megasena-Cache')).toBe(false);
      expect(cache.entries.size).toBe(0);
    }
  });

  it('bypasses non-GET methods, other routes and an unknown draws revision', async () => {
    for (const [request, version] of [
      [clientRequest('https://example.com/sitemap.xml', { method: 'HEAD' }), '3065'],
      [clientRequest('https://example.com/concurso/3000'), '3065'],
      [clientRequest('https://example.com/sitemap.xml'), null],
    ] as const) {
      const { cache, deps, flush } = setup(version);
      const render = image();
      await withDrawsEdgeCache(request, render, deps);
      await withDrawsEdgeCache(request.clone(), render, deps);
      await flush();
      expect(render).toHaveBeenCalledTimes(2);
      expect(cache.entries.size).toBe(0);
    }
  });

  it('does not consult the data revision for routes that are never cached', async () => {
    const { deps } = setup();
    await withDrawsEdgeCache(clientRequest('https://example.com/dashboard/generator'), image(), deps);
    expect(deps.drawsVersion).not.toHaveBeenCalled();
  });

  it('falls back to rendering when the cache or revision lookup fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const { deps } = setup();
      const render = image();
      deps.cache.match = async () => { throw new Error('cache unavailable'); };
      const viaCacheFailure = await withDrawsEdgeCache(clientRequest('https://example.com/sitemap.xml'), render, deps);
      deps.drawsVersion.mockRejectedValueOnce(new Error('rpc failed'));
      const viaVersionFailure = await withDrawsEdgeCache(clientRequest('https://example.com/sitemap.xml'), render, deps);
      expect(viaCacheFailure.status).toBe(200);
      expect(viaVersionFailure.status).toBe(200);
      expect(render).toHaveBeenCalledTimes(2);
      expect(warn).toHaveBeenCalledTimes(2);
    } finally {
      warn.mockRestore();
    }
  });
});

const STORED_NONCE = 'MDEyMzQ1Njc4OWFiY2RlZg==';
// Complete pages carry the marker rendered by app/_components/edge-cacheable.tsx.
const MARKER_HTML = '<div hidden="" data-edge-cache="complete"></div>';
const HTML_BODY = `<!doctype html><html lang="pt-BR"><head><style nonce="${STORED_NONCE}">body{margin:0}</style></head><body>${MARKER_HTML}<h1>Concurso 3000</h1><script nonce="${STORED_NONCE}">self.__next_f.push([1, '${STORED_NONCE}', {"nonce":"${STORED_NONCE}"}]);</script><p>${STORED_NONCE}</p></body></html>`;
// What a fallback, a streamed error boundary or a loading shell looks like: no marker.
const DEGRADED_HTML_BODY = HTML_BODY.replace(MARKER_HTML, '');
// RSC rendered the marker but SSR did not: only its JSON-escaped flight form is present.
const FLIGHT_ONLY_HTML_BODY = DEGRADED_HTML_BODY.replace(
  '</body>',
  `<script nonce="${STORED_NONCE}">self.__next_f.push([1,"0:[\\"$\\",\\"div\\",null,{\\"hidden\\":true,\\"data-edge-cache\\":\\"complete\\"}]"])</script></body>`
);
// Two markers mean two renders in one body (e.g. concatenated documents): not one complete page.
const DOUBLE_MARKER_HTML_BODY = HTML_BODY.replace('</body>', `${MARKER_HTML}</body>`);
const PAGE_ROUTES = ['/', '/dashboard', '/dashboard/statistics', '/resultados', '/numeros', '/mega-da-virada'];
const HTML_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'Content-Security-Policy': `script-src 'nonce-${STORED_NONCE}' 'strict-dynamic'; style-src 'nonce-${STORED_NONCE}'`,
  'Content-Security-Policy-Report-Only': `script-src 'nonce-${STORED_NONCE}'`,
  'X-Nonce': STORED_NONCE,
  'X-Test-Repeated-Nonce': `${STORED_NONCE} ${STORED_NONCE}`,
};
const html = () => vi.fn(async () => new Response(HTML_BODY, { headers: HTML_HEADERS }));
const nonceOf = (response: Response) => /'nonce-([^']+)'/.exec(response.headers.get('Content-Security-Policy') ?? '')?.[1];

describe('Worker edge cache for archive HTML', () => {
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
    const render = vi.fn(async () => new Response(body, { headers: HTML_HEADERS }));

    // Resolves while the render is still pending: the loading shell reaches the visitor first.
    const miss = await withDrawsEdgeCache(clientRequest('https://example.com/dashboard/statistics'), render, deps);
    const reader = miss.body!.getReader();
    const first = await reader.read();
    expect(new TextDecoder().decode(first.value)).toBe(head);
    expect(miss.headers.get('X-Megasena-Cache')).toBe('MISS');
    expect(miss.headers.get('Cache-Control')).toBe('no-store');
    expect(cache.entries.size).toBe(0);

    finish();
    while (!(await reader.read()).done) { /* drain */ }
    await flush();
    expect(cache.entries.size).toBe(1);
  });

  it('renders one HTML variant: metadata goes in <head> for browsers and crawlers alike', async () => {
    const { readFileSync } = await import('node:fs');
    const rootSource = readFileSync('src/routes/__root.tsx', 'utf8');
    expect(rootSource).toMatch(/<head>\s*<HeadContent \/>\s*<\/head>/);
  });

  it('bypasses HTML reads and writes when the request has no User-Agent', async () => {
    const { cache, deps, flush } = setup();
    for (const userAgent of [null, '']) {
      const headers = userAgent === null ? undefined : { 'User-Agent': userAgent };
      const render = html();
      const response = await withDrawsEdgeCache(new Request('https://example.com/dashboard', { headers }), render, deps);
      await flush();
      expect(render).toHaveBeenCalledTimes(1);
      expect(response.headers.has('X-Megasena-Cache')).toBe(false);
    }
    expect(cache.entries.size).toBe(0);
    expect(deps.drawsVersion).not.toHaveBeenCalled();
  });

  it('prevents downstream reuse of a nonce when origin Cache-Control is absent', async () => {
    const { deps, flush } = setup();
    const headers = new Headers(HTML_HEADERS);
    headers.delete('Cache-Control');
    const render = vi.fn(async () => new Response(HTML_BODY, { headers }));
    const request = () => clientRequest('https://example.com/concurso/3000');
    const miss = await withDrawsEdgeCache(request(), render, deps);
    await flush();
    const hit = await withDrawsEdgeCache(request(), render, deps);
    expect(miss.headers.get('X-Megasena-Cache')).toBe('MISS');
    expect(hit.headers.get('X-Megasena-Cache')).toBe('HIT');
    expect(miss.headers.get('Cache-Control')).toBe('no-store');
    expect(hit.headers.get('Cache-Control')).toBe('no-store');
  });

  it.each(['/concurso/1', '/concurso/999999', '/numeros/1', '/numeros/60', '/resultados/1996', '/resultados/2100'])(
    'caches canonical archive route %s and keeps MISS output unchanged', async (path) => {
      const { cache, deps, flush } = setup();
      const render = html();
      const request = () => clientRequest(`https://example.com${path}`);
      const miss = await withDrawsEdgeCache(request(), render, deps);
      await flush();
      expect(miss.headers.get('X-Megasena-Cache')).toBe('MISS');
      for (const [name, value] of Object.entries(HTML_HEADERS)) expect(miss.headers.get(name)).toBe(value);
      expect(await miss.text()).toBe(HTML_BODY);
      const hit = await withDrawsEdgeCache(request(), render, deps);
      expect(hit.headers.get('X-Megasena-Cache')).toBe('HIT');
      expect(hit.headers.get('Cache-Control')).toBe('no-store');
      expect(hit.headers.has('X-Megasena-Origin-Cache-Control')).toBe(false);
      expect(render).toHaveBeenCalledTimes(1);
      const stored = [...cache.entries.values()][0]!;
      expect(stored.headers.get('Cache-Control')).toBe('public, max-age=86400');
      expect(stored.headers.get('X-Megasena-Origin-Cache-Control')).toBe('no-store');
      expect(await stored.clone().text()).toBe(HTML_BODY);
    }
  );

  it('gives two HTML HITs distinct fresh nonces, different from the stored nonce', async () => {
    const { deps, flush } = setup();
    const render = html();
    const request = () => clientRequest('https://example.com/concurso/3000');
    await withDrawsEdgeCache(request(), render, deps);
    await flush();
    const first = await withDrawsEdgeCache(request(), render, deps);
    const second = await withDrawsEdgeCache(request(), render, deps);
    expect(first.headers.get('X-Megasena-Cache')).toBe('HIT');
    expect(second.headers.get('X-Megasena-Cache')).toBe('HIT');
    const nonces = [nonceOf(first), nonceOf(second)];
    for (const nonce of nonces) {
      expect(nonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
      expect(nonce).not.toBe(STORED_NONCE);
    }
    expect(nonces[0]).not.toBe(nonces[1]);
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('replaces every stored nonce in every header and throughout the HTML, including inline RSC text', async () => {
    const { deps, flush } = setup();
    const request = () => clientRequest('https://example.com/concurso/3000');
    await withDrawsEdgeCache(request(), html(), deps);
    await flush();
    const hit = await withDrawsEdgeCache(request(), html(), deps);
    const nonce = nonceOf(hit)!;
    expect(nonce).not.toBe(STORED_NONCE);
    for (const [name, value] of Object.entries(HTML_HEADERS)) {
      expect(hit.headers.get(name)).toBe(value.replaceAll(STORED_NONCE, nonce));
    }
    expect([...hit.headers.values()].join('\n')).not.toContain(STORED_NONCE);
    const body = await hit.text();
    expect(body).toBe(HTML_BODY.replaceAll(STORED_NONCE, nonce));
    expect(body).not.toContain(STORED_NONCE);
    expect(body).toContain(`<script nonce="${nonce}">`);
  });

  it('misses and re-renders HTML when a new contest changes drawsVersion', async () => {
    const { cache, deps, state, flush } = setup('3065');
    const render = vi.fn(async () => new Response(`${HTML_BODY}<p>Último concurso ${state.version}</p>`, { headers: HTML_HEADERS }));
    const request = () => clientRequest('https://example.com/numeros/10');
    await withDrawsEdgeCache(request(), render, deps);
    await flush();
    expect((await withDrawsEdgeCache(request(), render, deps)).headers.get('X-Megasena-Cache')).toBe('HIT');
    state.version = '3066';
    const miss = await withDrawsEdgeCache(request(), render, deps);
    await flush();
    expect(miss.headers.get('X-Megasena-Cache')).toBe('MISS');
    expect(await miss.text()).toContain('Último concurso 3066');
    const hit = await withDrawsEdgeCache(request(), render, deps);
    expect(hit.headers.get('X-Megasena-Cache')).toBe('HIT');
    expect(await hit.text()).toContain('Último concurso 3066');
    expect(render).toHaveBeenCalledTimes(2);
    expect(cache.entries.size).toBe(2);
  });

  it('keys queryless HTML by path, build and revision', async () => {
    const { cache, deps, flush } = setup();
    const render = html();
    await withDrawsEdgeCache(clientRequest('https://example.com/resultados/2025'), render, deps);
    await flush();
    const hit = await withDrawsEdgeCache(clientRequest('https://example.com/resultados/2025'), render, deps);
    expect(hit.headers.get('X-Megasena-Cache')).toBe('HIT');
    const miss = await withDrawsEdgeCache(clientRequest('https://example.com/resultados/2025'), render, { ...deps, buildVersion: 'next-build' });
    await flush();
    expect(miss.headers.get('X-Megasena-Cache')).toBe('MISS');
    expect(render).toHaveBeenCalledTimes(2);
    expect(cache.entries.size).toBe(2);
  });

  it.each(['/concurso/3005', '/numeros/10', '/resultados/2025'])(
    'renders each query navigation state at %s without reading or writing the HTML cache', async (path) => {
      for (const warm of [false, true]) {
        const { cache, deps, flush } = setup();
        const base = `https://example.com${path}`;
        if (warm) {
          await withDrawsEdgeCache(clientRequest(base), html(), deps);
          await flush();
        }
        deps.drawsVersion.mockClear();
        const match = vi.spyOn(cache, 'match');
        const put = vi.spyOn(cache, 'put');
        // Mirrors the navigation payload serialized by vinext's buildHeadInjectionHtml.
        const render = vi.fn(async (url: URL) => new Response(`${HTML_BODY}<script nonce="${STORED_NONCE}">self.bootstrap=${JSON.stringify({
          nav: { pathname: url.pathname, searchParams: [...url.searchParams.entries()] },
        })};</script>`, { headers: HTML_HEADERS }));
        const results = [];
        for (const query of ['?qa=first', '?qa=second', '?qa=', '?qa', '?=empty-key', '?=', '?&']) {
          const url = new URL(base + query);
          const response = await withDrawsEdgeCache(clientRequest(url), () => render(url), deps);
          await flush();
          results.push({
            body: await response.text(), cacheStatus: response.headers.get('X-Megasena-Cache'),
            nav: { pathname: url.pathname, searchParams: [...url.searchParams.entries()] },
          });
        }
        for (const result of results) expect(result.body).toContain(JSON.stringify({ nav: result.nav }));
        for (const result of results) expect(result.cacheStatus).toBeNull();
        expect(render).toHaveBeenCalledTimes(results.length);
        expect(deps.drawsVersion).not.toHaveBeenCalled();
        expect(match).not.toHaveBeenCalled();
        expect(put).not.toHaveBeenCalled();
        expect(cache.entries.size).toBe(warm ? 1 : 0);
      }
    }
  );

  it.each(['Cookie', 'Authorization', 'rsc', 'next-router-prefetch', 'next-router-state-tree',
    'next-router-segment-prefetch', 'next-url', 'x-vinext-rsc-render-mode', 'x-vinext-interception-context',
    'next-action', 'x-rsc-action', 'x-nextjs-data', 'x-middleware-prefetch', 'Range', 'If-None-Match'])(
    'bypasses HTML cache reads and writes when %s is present, including empty values', async (header) => {
      const { cache, deps, flush } = setup();
      const match = vi.spyOn(cache, 'match');
      const put = vi.spyOn(cache, 'put');
      const url = 'https://example.com/concurso/3000';
      const render = html();
      for (const warm of [false, true]) {
        if (warm) {
          await withDrawsEdgeCache(clientRequest(url), html(), deps);
          await flush();
        }
        vi.clearAllMocks();
        for (const value of ['', '1']) {
          const response = await withDrawsEdgeCache(clientRequest(url, { headers: { [header]: value } }), render, deps);
          await flush();
          expect(await response.text()).toBe(HTML_BODY);
          expect(response.headers.has('X-Megasena-Cache')).toBe(false);
        }
        expect(render).toHaveBeenCalledTimes(2);
        expect(deps.drawsVersion).not.toHaveBeenCalled();
        expect(match).not.toHaveBeenCalled();
        expect(put).not.toHaveBeenCalled();
        expect(cache.entries.size).toBe(warm ? 1 : 0);
      }
    }
  );

  it.each(['?_rsc=payload', '?_rsc=', '?_rsc'])('bypasses HTML cache for RSC query %s', async (query) => {
    const { cache, deps, flush } = setup();
    const render = html();
    await withDrawsEdgeCache(clientRequest('https://example.com/concurso/3000'), render, deps);
    await flush();
    vi.clearAllMocks();
    const match = vi.spyOn(cache, 'match');
    const response = await withDrawsEdgeCache(clientRequest(`https://example.com/concurso/3000${query}`), render, deps);
    expect(response.headers.has('X-Megasena-Cache')).toBe(false);
    expect(render).toHaveBeenCalledTimes(1);
    expect(match).not.toHaveBeenCalled();
    expect(deps.drawsVersion).not.toHaveBeenCalled();
    expect(cache.entries.size).toBe(1);
  });

  it.each(['/dashboard/generator', '/numeros/', '/resultados/', '/dashboard/', '/mega-da-virada/', '/Dashboard', '/Numeros', '/about/', '/About', '/privacy/', '/terms/', '/index.html', '//', '/concurso/abc', '/concurso/0', '/concurso/01', '/concurso/1000000', '/concurso/3000/', '/concurso/3000/extra', '/numeros/0', '/numeros/61', '/numeros/01', '/resultados/1995', '/resultados/2101', '/resultados/02025', '/concurso/1.5', '/numeros/-1'])(
    'never caches HTML at non-archive or invalid path %s', async (path) => {
      const { cache, deps, flush } = setup();
      const render = html();
      for (let i = 0; i < 2; i++) {
        const response = await withDrawsEdgeCache(clientRequest(`https://example.com${path}`), render, deps);
        expect(response.headers.has('X-Megasena-Cache')).toBe(false);
      }
      await flush();
      expect(render).toHaveBeenCalledTimes(2);
      expect(cache.entries.size).toBe(0);
      expect(deps.drawsVersion).not.toHaveBeenCalled();
    }
  );

  it.each(PAGE_ROUTES)('caches the complete page %s and gives each HIT a fresh nonce', async (path) => {
    const { cache, deps, flush } = setup();
    const render = html();
    const request = () => clientRequest(`https://example.com${path}`);
    const miss = await withDrawsEdgeCache(request(), render, deps);
    await flush();
    expect(miss.headers.get('X-Megasena-Cache')).toBe('MISS');
    expect(await miss.text()).toBe(HTML_BODY);
    expect(cache.entries.size).toBe(1);
    const hits = [await withDrawsEdgeCache(request(), render, deps), await withDrawsEdgeCache(request(), render, deps)];
    const nonces = [];
    for (const hit of hits) {
      expect(hit.headers.get('X-Megasena-Cache')).toBe('HIT');
      expect(hit.headers.get('Cache-Control')).toBe('no-store');
      const nonce = nonceOf(hit)!;
      expect(nonce).not.toBe(STORED_NONCE);
      expect(hit.headers.get('X-Nonce')).toBe(nonce);
      expect(await hit.text()).toBe(HTML_BODY.replaceAll(STORED_NONCE, nonce));
      nonces.push(nonce);
    }
    expect(nonces[0]).not.toBe(nonces[1]);
    expect(render).toHaveBeenCalledTimes(1);
  });

  it.each([...PAGE_ROUTES, '/concurso/3000', '/numeros/10', '/resultados/2025'])(
    'never stores %s without exactly one completeness marker: every request renders and reports MISS', async (path) => {
      for (const body of [DEGRADED_HTML_BODY, FLIGHT_ONLY_HTML_BODY, DOUBLE_MARKER_HTML_BODY]) {
        const { cache, deps, flush } = setup();
        const put = vi.spyOn(cache, 'put');
        const render = vi.fn(async () => new Response(body, { headers: HTML_HEADERS }));
        for (let pass = 0; pass < 3; pass++) {
          const response = await withDrawsEdgeCache(clientRequest(`https://example.com${path}`), render, deps);
          await flush();
          expect(response.status).toBe(200);
          expect(response.headers.get('X-Megasena-Cache')).toBe('MISS');
          expect(response.headers.get('Cache-Control')).toBe('no-store');
          // The degraded page still reaches the reader unchanged, with its own nonce.
          expect(nonceOf(response)).toBe(STORED_NONCE);
          expect(await response.text()).toBe(body);
        }
        expect(render).toHaveBeenCalledTimes(3);
        expect(put).not.toHaveBeenCalled();
        expect(cache.entries.size).toBe(0);
      }
    }
  );

  it.each(['/?x=1', '/dashboard?_rsc=1', '/dashboard/statistics?tab=1', '/resultados?utm_source=x', '/numeros?&', '/mega-da-virada?_rsc'])(
    'bypasses reads and writes for the page request %s', async (target) => {
      for (const warm of [false, true]) {
        const { cache, deps, flush } = setup();
        const url = new URL(`https://example.com${target}`);
        if (warm) {
          await withDrawsEdgeCache(clientRequest(`${url.origin}${url.pathname}`), html(), deps);
          await flush();
        }
        deps.drawsVersion.mockClear();
        const match = vi.spyOn(cache, 'match');
        const put = vi.spyOn(cache, 'put');
        const render = html();
        const response = await withDrawsEdgeCache(clientRequest(url), render, deps);
        await flush();
        expect(response.headers.has('X-Megasena-Cache')).toBe(false);
        expect(render).toHaveBeenCalledTimes(1);
        expect(deps.drawsVersion).not.toHaveBeenCalled();
        expect(match).not.toHaveBeenCalled();
        expect(put).not.toHaveBeenCalled();
        expect(cache.entries.size).toBe(warm ? 1 : 0);
      }
    }
  );

  it.each(['Cookie', 'Authorization', 'rsc', 'next-router-state-tree', 'x-vinext-rsc-render-mode', 'Range', 'If-Modified-Since'])(
    'bypasses page HTML at / when %s is present', async (header) => {
      const { cache, deps, flush } = setup();
      const put = vi.spyOn(cache, 'put');
      const response = await withDrawsEdgeCache(clientRequest('https://example.com/', { headers: { [header]: '1' } }), html(), deps);
      await flush();
      expect(response.headers.has('X-Megasena-Cache')).toBe(false);
      expect(deps.drawsVersion).not.toHaveBeenCalled();
      expect(put).not.toHaveBeenCalled();
    }
  );

  it.each(['HEAD', 'POST'])('bypasses HTML cache for %s requests', async (method) => {
    const { cache, deps, flush } = setup();
    await withDrawsEdgeCache(clientRequest('https://example.com/concurso/3000', { method }), html(), deps);
    await flush();
    expect(cache.entries.size).toBe(0);
    expect(deps.drawsVersion).not.toHaveBeenCalled();
  });

  it('does not store HTML without a CSP nonce, non-HTML, Set-Cookie or non-200 responses', async () => {
    for (const response of [
      new Response(HTML_BODY, { headers: { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' } }),
      new Response(HTML_BODY, { headers: { ...HTML_HEADERS, 'Content-Security-Policy': "default-src 'none'" } }),
      new Response(HTML_BODY, { headers: { ...HTML_HEADERS, 'Content-Security-Policy': "script-src 'nonce-'" } }),
      new Response('rsc', { headers: { ...HTML_HEADERS, 'Content-Type': 'text/x-component' } }),
      new Response(HTML_BODY, { headers: { ...HTML_HEADERS, 'Set-Cookie': 'a=b' } }),
      ...[301, 404, 500].map(status => new Response(HTML_BODY, { status, headers: HTML_HEADERS })),
    ]) {
      const { cache, deps, flush } = setup();
      const result = await withDrawsEdgeCache(clientRequest('https://example.com/concurso/3000'), async () => response, deps);
      await flush();
      expect(result).toBe(response);
      expect(cache.entries.size).toBe(0);
    }
  });

  it('leaves compressed HTML untouched and outside the nonce-rewriting cache', async () => {
    const { cache, deps, flush } = setup();
    const body = new Uint8Array(gzipSync(HTML_BODY));
    const render = vi.fn(async () => new Response(body, { headers: { ...HTML_HEADERS, 'Content-Encoding': 'gzip' } }));
    for (let pass = 0; pass < 2; pass++) {
      const response = await withDrawsEdgeCache(clientRequest('https://example.com/concurso/3000'), render, deps);
      await flush();
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(body);
      expect(response.headers.get('Content-Encoding')).toBe('gzip');
      expect(response.headers.has('X-Megasena-Cache')).toBe(false);
    }
    expect(cache.entries.size).toBe(0);
    expect(render).toHaveBeenCalledTimes(2);
  });

  it('removes stale representation headers after rewriting an HTML nonce', async () => {
    const { deps, flush } = setup();
    const representationHeaders = {
      'Content-Length': String(new TextEncoder().encode(HTML_BODY).length),
      ETag: '"original"', 'Last-Modified': 'Mon, 26 Oct 2026 06:00:00 GMT',
      'Content-MD5': 'original-digest', Digest: 'sha-256=original', 'Content-Digest': 'sha-256=:original:',
    };
    const render = vi.fn(async () => new Response(HTML_BODY, { headers: { ...HTML_HEADERS, ...representationHeaders } }));
    const request = () => clientRequest('https://example.com/concurso/3000');
    await withDrawsEdgeCache(request(), render, deps);
    await flush();
    const hit = await withDrawsEdgeCache(request(), render, deps);
    expect(hit.headers.get('X-Megasena-Cache')).toBe('HIT');
    for (const header of Object.keys(representationHeaders)) expect(hit.headers.has(header), header).toBe(false);
    expect(await hit.text()).toBe(HTML_BODY.replaceAll(STORED_NONCE, nonceOf(hit)!));
  });

  it.each(['*', 'Accept-Language', 'X-Custom-Variant'])('does not cache an unkeyed Vary: %s variant', async (vary) => {
    const { cache, deps, flush } = setup();
    const render = vi.fn(async () => new Response(HTML_BODY, { headers: { ...HTML_HEADERS, Vary: vary } }));
    for (let pass = 0; pass < 2; pass++) {
      const response = await withDrawsEdgeCache(clientRequest('https://example.com/concurso/3000'), render, deps);
      await flush();
      expect(response.headers.has('X-Megasena-Cache')).toBe(false);
    }
    expect(cache.entries.size).toBe(0);
    expect(render).toHaveBeenCalledTimes(2);
  });

  it('caches ordinary HTML with only the bypassed framework and encoding Vary selectors', async () => {
    const { deps, flush } = setup();
    const render = vi.fn(async () => new Response(HTML_BODY, { headers: {
      ...HTML_HEADERS, Vary: 'RSC, Next-Router-State-Tree, Next-Router-Prefetch, Next-Router-Segment-Prefetch, Next-Url, X-Vinext-Rsc-Render-Mode, Accept-Encoding',
    } }));
    const request = () => clientRequest('https://example.com/concurso/3000');
    await withDrawsEdgeCache(request(), render, deps);
    await flush();
    expect((await withDrawsEdgeCache(request(), render, deps)).headers.get('X-Megasena-Cache')).toBe('HIT');
    expect(render).toHaveBeenCalledTimes(1);
  });
});

describe('Static HTML routes and monotonic bounded-SWR drawsVersion cache', () => {
  beforeEach(() => {
    resetDrawsVersionIsolateCache();
  });

  const STATIC_ROUTES = ['/about', '/privacy', '/privacy/direitos', '/terms'] as const;
  const STATIC_NONCE = 'c3RhdGljLW5vbmNlLTE2Yg==';
  const STATIC_HEADERS = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': `default-src 'self'; script-src 'self' 'nonce-${STATIC_NONCE}'`,
    'X-Nonce': STATIC_NONCE,
  };
  const STATIC_HTML = `<!doctype html><html><body><script nonce="${STATIC_NONCE}">ok()</script><span data-edge-cache="complete" hidden></span></body></html>`;
  const renderStatic = () => vi.fn(async () => new Response(STATIC_HTML, { headers: STATIC_HEADERS }));
  const extractNonce = (r: Response) => /'nonce-([^']+)'/.exec(r.headers.get('Content-Security-Policy') ?? '')?.[1] ?? null;

  it.each(STATIC_ROUTES)('caches static page %s with 0 DO RPCs and rewrites a fresh nonce per HIT', async (path) => {
    let clock = Date.UTC(2026, 10, 29, 0, 0, 0);
    const { deps, flush } = setup();
    const render = renderStatic();
    const req = () => clientRequest(`https://example.com${path}`);

    const miss = await withDrawsEdgeCache(req(), render, { ...deps, now: () => clock });
    await flush();
    expect(miss.headers.get('X-Megasena-Cache')).toBe('MISS');
    expect(deps.drawsVersion).not.toHaveBeenCalled();

    const hit1 = await withDrawsEdgeCache(req(), render, { ...deps, now: () => clock });
    const hit2 = await withDrawsEdgeCache(req(), render, { ...deps, now: () => clock });
    expect(hit1.headers.get('X-Megasena-Cache')).toBe('HIT');
    expect(hit2.headers.get('X-Megasena-Cache')).toBe('HIT');
    expect(hit1.headers.get('Cache-Control')).toBe('no-store');
    expect(deps.drawsVersion).not.toHaveBeenCalled();
    expect(render).toHaveBeenCalledTimes(1);

    const n1 = extractNonce(hit1)!;
    const n2 = extractNonce(hit2)!;
    expect(n1).not.toBe(STATIC_NONCE);
    expect(n2).not.toBe(n1);
    expect(await hit1.text()).toBe(STATIC_HTML.replaceAll(STATIC_NONCE, n1));

    // Rolling into next UTC year invalidates static cache key (footer copyright year).
    clock = Date.UTC(2027, 0, 1, 0, 0, 0);
    const nextYear = await withDrawsEdgeCache(req(), render, { ...deps, now: () => clock });
    await flush();
    expect(nextYear.headers.get('X-Megasena-Cache')).toBe('MISS');
    expect(render).toHaveBeenCalledTimes(2);
    expect(deps.drawsVersion).not.toHaveBeenCalled();
  });

  it('skips DO RPC on warm HIT within freshTtlMs and refreshes in background during stale_revalidate', async () => {
    let clock = 1_000_000;
    const { cache, deps, state, flush } = setup('1.23.0:10');
    const put = vi.spyOn(cache, 'put');
    const render = renderStatic();
    const cacheOpts = {
      ...deps,
      drawsVersionCache: { freshTtlMs: 30_000, maxStaleMs: 120_000, now: () => clock },
    };
    const req = () => clientRequest('https://example.com/concurso/3000');

    // Cold MISS calls DO once.
    const miss = await withDrawsEdgeCache(req(), render, cacheOpts);
    await flush();
    expect(miss.headers.get('X-Megasena-Cache')).toBe('MISS');
    expect(deps.drawsVersion).toHaveBeenCalledTimes(1);
    expect(put.mock.calls.filter(([key]) => key.url.includes('/__megasena/draws-version'))).toHaveLength(1);

    // Warm HIT within freshTtlMs (t+10s): 0 DO RPCs.
    clock += 10_000;
    const hitFresh = await withDrawsEdgeCache(req(), render, cacheOpts);
    await flush();
    expect(hitFresh.headers.get('X-Megasena-Cache')).toBe('HIT');
    expect(deps.drawsVersion).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledTimes(1);
    expect(put.mock.calls.filter(([key]) => key.url.includes('/__megasena/draws-version'))).toHaveLength(1);

    // Stale window (t+45s): immediate HIT + background DO refresh picks up 1.23.0:11.
    state.version = '1.23.0:11';
    clock += 35_000;
    const hitStale = await withDrawsEdgeCache(req(), render, cacheOpts);
    expect(hitStale.headers.get('X-Megasena-Cache')).toBe('HIT');
    await flush();
    expect(deps.drawsVersion).toHaveBeenCalledTimes(2);
    expect(put.mock.calls.filter(([key]) => key.url.includes('/__megasena/draws-version'))).toHaveLength(2);

    // Next request sees 1.23.0:11 and misses cleanly to render fresh HTML.
    clock += 1_000;
    const afterRevalidate = await withDrawsEdgeCache(req(), render, cacheOpts);
    await flush();
    expect(afterRevalidate.headers.get('X-Megasena-Cache')).toBe('MISS');
    expect(render).toHaveBeenCalledTimes(2);
  });

  it('merges a delayed colo read against the latest isolate confirmation', async () => {
    let clock = 1_000_000;
    const { cache, deps, state, flush } = setup('build:10');
    const render = renderStatic();
    const opts = {
      ...deps,
      drawsVersionCache: { freshTtlMs: 30_000, maxStaleMs: 120_000, now: () => clock },
    };
    const firstPage = clientRequest('https://example.com/concurso/3000');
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
    await withDrawsEdgeCache(clientRequest('https://example.com/concurso/3001'), render, opts);
    await flush();
    release();

    expect((await delayed).headers.get('X-Megasena-Cache')).toBe('MISS');
    await flush();
    const revision = [...cache.entries.keys()].map(key => new URL(key))
      .find(key => key.pathname === '/concurso/3000' && key.searchParams.get('draws') === 'build:11');
    expect(revision).toBeDefined();
  });

  it('serializes local puts so a delayed write cannot replace a newer confirmation', async () => {
    let clock = 1_000_000;
    const { cache, deps, state, flush } = setup('build:10');
    const render = renderStatic();
    const apply = cache.put.bind(cache);
    const opts = {
      ...deps,
      drawsVersionCache: { freshTtlMs: 30_000, maxStaleMs: 120_000, now: () => clock },
    };
    let begin!: () => void;
    let release!: () => void;
    const writing = new Promise<void>(resolve => { begin = resolve; });
    const blocked = new Promise<void>(resolve => { release = resolve; });
    const pointer = new Request(`https://example.com/__megasena/draws-version?build=${APP_INFO.VERSION}`);
    let pointerWrites = 0;
    vi.spyOn(cache, 'put').mockImplementation(async (key, response) => {
      if (key.url === pointer.url && ++pointerWrites === 1) {
        begin();
        await blocked;
      }
      await apply(key, response);
    });

    await withDrawsEdgeCache(clientRequest('https://example.com/concurso/3000'), render, opts);
    await writing;
    clock += 1_000;
    state.version = 'build:11';
    await withDrawsEdgeCache(clientRequest('https://example.com/concurso/3001'), render, opts);
    release();
    await flush();
    expect(pointerWrites).toBe(2);
    expect(await (await cache.match(pointer))?.json()).toEqual({ version: 'build:11', fetchedAt: clock });
  });

  it('coalesces concurrent stale-window revalidations into one DO RPC per isolate', async () => {
    let clock = 2_000_000;
    const { deps, flush } = setup('1.23.0:10');
    const render = renderStatic();
    const cacheOpts = {
      ...deps,
      drawsVersionCache: { freshTtlMs: 30_000, maxStaleMs: 120_000, now: () => clock },
    };
    const req = () => clientRequest('https://example.com/concurso/3000');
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
    expect(hits.map((h) => h.headers.get('X-Megasena-Cache'))).toEqual(Array(5).fill('HIT'));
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
    const render = renderStatic();
    const opts = {
      ...deps,
      drawsVersionCache: { freshTtlMs: 30_000, maxStaleMs: 120_000, now: () => clock },
    };
    const visit = async () => {
      await withDrawsEdgeCache(clientRequest('https://example.com/concurso/3000'), render, opts);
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
    await withDrawsEdgeCache(clientRequest('https://example.com/concurso/3001'), render, opts);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const pointer = new Request(`https://example.com/__megasena/draws-version?build=${APP_INFO.VERSION}`);
    expect(await (await cache.match(pointer))?.json()).toEqual({ version: '1.23.0:12', fetchedAt: clock });
  });

  it('on pointer expiry with unchanged drawsVersion, verifies with DO and still serves HIT', async () => {
    let clock = 2_000_000;
    const { deps, flush } = setup('1.23.0:10');
    const render = renderStatic();
    const cacheOpts = {
      ...deps,
      drawsVersionCache: { freshTtlMs: 30_000, maxStaleMs: 120_000, now: () => clock },
    };
    const req = () => clientRequest('https://example.com/concurso/3000');

    await withDrawsEdgeCache(req(), render, cacheOpts);
    await flush();
    expect(deps.drawsVersion).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledTimes(1);

    // Advance past maxStaleMs (130s): pointer expires, DO confirms 1.23.0:10, cached page still HITs!
    clock += 130_000;
    const hitAfterExpiry = await withDrawsEdgeCache(req(), render, cacheOpts);
    await flush();
    expect(hitAfterExpiry.headers.get('X-Megasena-Cache')).toBe('HIT');
    expect(deps.drawsVersion).toHaveBeenCalledTimes(2);
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('never fills cache under a stale hint on MISS: always resolves authoritative version first', async () => {
    let clock = 3_000_000;
    const { cache, deps, state, flush } = setup('1.23.0:10');
    const render = renderStatic();
    const cacheOpts = {
      ...deps,
      drawsVersionCache: { freshTtlMs: 30_000, maxStaleMs: 120_000, now: () => clock },
    };

    // Prime pointer to 1.23.0:10 via /concurso/3000.
    await withDrawsEdgeCache(clientRequest('https://example.com/concurso/3000'), render, cacheOpts);
    await flush();

    // New draw publishes (1.23.0:11) while pointer is still fresh.
    state.version = '1.23.0:11';
    clock += 5_000;

    // Uncached /concurso/3001 misses hint key, MUST call DO authoritatively and store under 1.23.0:11 (never 1.23.0:10).
    const res = await withDrawsEdgeCache(clientRequest('https://example.com/concurso/3001'), render, cacheOpts);
    await flush();
    expect(res.headers.get('X-Megasena-Cache')).toBe('MISS');
    expect(deps.drawsVersion).toHaveBeenCalledTimes(2);
    const storedUrls = [...cache.entries.keys()];
    expect(storedUrls.some((u) => u.includes('/concurso/3001') && u.includes('1.23.0%3A11'))).toBe(true);
    expect(storedUrls.some((u) => u.includes('/concurso/3001') && u.includes('1.23.0%3A10'))).toBe(false);
  });

  it('keeps the earlier-landed pointer when a concurrent DO read resolves late, and accepts a DO build rollover', async () => {
    let clock = 4_000_000;
    const { cache, deps, flush } = setup('1.23.0:10');
    const render = renderStatic();
    let resolveSlow!: (v: string) => void;
    const slowPromise = new Promise<string>((r) => { resolveSlow = r; });

    let call = 0;
    deps.drawsVersion = vi.fn(async () => {
      call++;
      if (call === 1) return slowPromise; // Starts at t=0, resolves late with stale 1.23.0:10
      if (call === 2) return '1.23.0:11'; // Finishes earlier with newer 1.23.0:11
      return '1.24.0:11'; // Later DO build rollover
    });
    const cacheOpts = {
      ...deps,
      drawsVersionCache: { freshTtlMs: 30_000, maxStaleMs: 120_000, now: () => clock },
    };

    const req1 = withDrawsEdgeCache(clientRequest('https://example.com/concurso/3000'), render, cacheOpts);
    clock += 1_000;
    const req2 = withDrawsEdgeCache(clientRequest('https://example.com/concurso/3001'), render, cacheOpts);
    await req2;
    await flush();

    // Now the older slow RPC finishes with 1.23.0:10.
    clock += 2_000;
    resolveSlow('1.23.0:10');
    await req1;
    await flush();

    // Both reads started at the same frozen instant, so the late 1.23.0:10 does not replace 1.23.0:11.
    const hit = await withDrawsEdgeCache(clientRequest('https://example.com/concurso/3001'), render, cacheOpts);
    expect(hit.headers.get('X-Megasena-Cache')).toBe('HIT');
    const pointer = await cache.match(new Request(`https://example.com/__megasena/draws-version?build=${APP_INFO.VERSION}`));
    expect((await pointer?.json())?.version).toBe('1.23.0:11');

    // After expiry, DO build rollover (1.23.0:11 -> 1.24.0:11) is accepted.
    clock += 130_000;
    const rollover = await withDrawsEdgeCache(clientRequest('https://example.com/concurso/3001'), render, cacheOpts);
    await flush();
    expect(rollover.headers.get('X-Megasena-Cache')).toBe('MISS');
    const pointer2 = await cache.match(new Request(`https://example.com/__megasena/draws-version?build=${APP_INFO.VERSION}`));
    expect((await pointer2?.json())?.version).toBe('1.24.0:11');
  });

  it('advances the colo pointer timestamp fence on fresh same-version MISS so a delayed cross-isolate RPC cannot overwrite it', async () => {
    let clock = 5_000_000;
    const { cache, flush } = setup('1.23.1:10');
    const render = renderStatic();
    const pointerReq = new Request(`https://example.com/__megasena/draws-version?build=${APP_INFO.VERSION}`);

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
      clientRequest('https://example.com/concurso/3000'),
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
      clientRequest('https://example.com/concurso/3001'),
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
      clientRequest('https://example.com/concurso/3002'),
      render,
      makeOpts(async () => '1.23.1:10')
    );
    await flushAll();

    // Now isolate A's delayed :11@t1 resolves: it must NOT overwrite :10@t2 in the shared colo cache.
    releaseIsolateA();
    await reqA;
    await flushAll();

    const finalPointer = await cache.match(pointerReq);
    expect(await finalPointer?.json()).toEqual({ version: '1.23.1:10', fetchedAt: 5_002_000 });
  });
});
