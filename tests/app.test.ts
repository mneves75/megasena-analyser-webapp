/** The site as a visitor, a search engine and an API client meet it: addresses in, answers out. */
import { expect, spyOn, test } from 'bun:test';
import * as fc from 'fast-check';
import { verify } from '../scripts/verify-live';
import { createApp } from '../src/app';
import { draws } from '../src/archive';
import { primaryDomain, redirectDomains } from '../src/domains.json';
import { PAGES } from './pages';

const app = await createApp({ early: 'early', script: 'script', generator: 'generator', styles: 'styles' }, 'initDataflare();');
const broken = () => Promise.reject(new Error('a secret detail'));
const production = { ASSETS: { fetch: broken }, BUILD_ID: 'b1', DEPLOYMENT_STAGE: 'production' };
const staging = { ...production, DEPLOYMENT_STAGE: 'staging' };
const HOME = `https://${primaryDomain}`;
const NEWEST = draws.length;

const get = async (address: string, init: RequestInit = {}, env = production) => app.request(new Request(new URL(address, HOME), init), {}, env);
const ask = async (question: string) => (await get(`/api/${question}`)).json<Record<string, unknown>>();

test.each(PAGES)('%s is whole, and its links lead straight to other pages', async (path) => {
  const answer = await get(path);
  const html = await answer.text();
  expect(answer.status).toBe(200);
  // Without the doctype a browser lays the page out by the rules of the nineties.
  expect(html).toStartWith('<!doctype html><html lang="pt-BR">');
  expect(html).toContain(`<link rel="canonical" href="${HOME}${path}"/>`);
  expect(html.match(/<h1/g)).toHaveLength(1);
  expect(html).not.toMatch(/NaN|undefined|>null|Infinity|Invalid Date|\[object|R\$\s0,00/);

  const links = [...new Set([...html.matchAll(/ href="(\/[^".]*)"/g)].map(([, link]) => link!))];
  // A year links to a hundred contests: the first and the last stand for all.
  const contests = links.filter((link) => link.startsWith('/concurso/'));
  const followed = [...links.filter((link) => !contests.includes(link)), ...contests.slice(0, 1), ...contests.slice(-1)];
  const answers = await Promise.all(followed.map(async (link) => [link, (await get(link, { method: 'HEAD' })).status]));
  expect(answers.filter(([, status]) => status !== 200)).toEqual([]);
});

test('an address leads to one page on this site, in one step', async () => {
  const part = fc.constantFrom('concurso', 'Numeros', 'RESULTADOS', 'about', '10', '0010', '000', '', '//', 'evil.example', '%2F', '..', '.env', 'wp-login.php', 'á');
  await fc.assert(fc.property(fc.array(part, { maxLength: 6 }), fc.boolean(), async (parts, slash) => {
    let answer = await app.request(new Request(`${HOME}/${parts.join('/')}${slash ? '/' : ''}`), {}, production);
    if (answer.status === 301) {
      const target = answer.headers.get('Location')!;
      expect(target).toStartWith(`${HOME}/`);
      answer = await get(target);
    }
    expect([200, 404]).toContain(answer.status);
  }), { numRuns: 300 });
});

test.each([['slashes', `/${'/'.repeat(60_000)}a`], ['zeros', `/${'0'.repeat(60_000)}x`]])('an address made of %s costs no more than its length', async (_, path) => {
  const start = process.cpuUsage();
  await get(HOME + path);
  // Some 5 ms. An expression that goes back to every start takes 2000.
  expect(process.cpuUsage(start).user / 1000).toBeLessThan(300);
});

test.each([['/icon', '/icon.png'], ['/concurso/7/twitter-image', '/concurso/7/opengraph-image']])('the old address %s leads to %s', async (old, address) => {
  const answer = await get(old);
  expect([answer.status, answer.headers.get('Location')]).toEqual([301, HOME + address]);
});

test('our other domains lead to the same address on the main one, but only in production', async () => {
  const other = `https://${redirectDomains[0]}`;
  const answer = await get(`${other}//numeros/7?a=b`);
  expect([answer.status, answer.headers.get('Location')]).toEqual([301, `${HOME}//numeros/7?a=b`]);
  expect((await get(`${other}/numeros/7`, {}, staging)).status).toBe(200);
});

test('the sitemap has every page once, and llms.txt leads only to pages', async () => {
  const sitemap = await (await get('/sitemap.xml')).text();
  const listed = [...sitemap.matchAll(/<loc>(.+?)<\/loc>/g)].map(([, address]) => address!);
  expect(new Set(listed).size).toBe(listed.length);
  expect(listed).toHaveLength(11 + (Number(draws.at(-1)!.drawDate.slice(0, 4)) - 1995) + 60 + NEWEST);
  expect(PAGES.filter((path) => !listed.includes(HOME + path))).toEqual([]);

  const guide = await (await get('/llms.txt')).text();
  const linked = [...guide.matchAll(/\]\((.+?)\)/g)].map(([, address]) => address!);
  expect(linked).toContain(`${HOME}/concurso/${NEWEST}`);
  expect(linked.filter((address) => !listed.includes(address))).toEqual([]);
});

test('only production is open to search engines', async () => {
  expect(await (await get('/robots.txt')).text()).toBe(`User-Agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${HOME}/sitemap.xml\n`);
  expect(await (await get('/robots.txt', {}, staging)).text()).toBe('User-Agent: *\nDisallow: /\n');
  expect((await get('/')).headers.has('X-Robots-Tag')).toBe(false);
  expect((await get('/', {}, staging)).headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
});

test.each(['/', '/api/health', '/About'])('%s carries the protections', async (path) => {
  const { headers } = await get(path);
  expect(headers.get('Content-Security-Policy')).toStartWith("default-src 'none'");
  expect(headers.get('X-Content-Type-Options')).toBe('nosniff');
  expect(headers.get('X-Frame-Options')).toBe('DENY');
  expect(headers.get('Strict-Transport-Security')).toBe('max-age=31536000; includeSubDomains; preload');
  expect((await get(`http://localhost${path}`)).headers.has('Strict-Transport-Security')).toBe(false);
});

test('a visitor who has the page downloads nothing until the next build', async () => {
  const { headers } = await get('/numeros');
  const version = headers.get('ETag')!;
  const known = { headers: { 'If-None-Match': version } };
  // A cache on the way may hold several versions, or write this one without the "W/".
  await Promise.all([version, version.replace('W/', ''), `"other", ${version}`].map(async (kept) => {
    const again = await get('/numeros', { headers: { 'If-None-Match': kept } });
    expect([kept, again.status, await again.text()]).toEqual([kept, 304, '']);
    // What a cache must know to answer in our place is said again.
    for (const name of ['ETag', 'Cache-Control', 'Vary']) expect(again.headers.get(name)).toBe(headers.get(name));
  }));
  expect((await get('/numeros', known, { ...production, BUILD_ID: 'b2' })).status).toBe(200);
  expect((await get('/nope', known)).status).toBe(404);
  expect((await get('/api/health', known)).status).toBe(200);
  // Short-circuited 304 avoids ASSETS/PNG work on valid cards, keeps exact headers, and still rejects missing/invalid routes.
  const ogFresh = await get('/concurso/1/opengraph-image', known);
  expect([ogFresh.status, ogFresh.headers.get('ETag'), ogFresh.headers.get('Cache-Control'), ogFresh.headers.has('Vary')])
    .toEqual([304, version, 'public, max-age=604800, no-transform', false]);
  expect((await get('/concurso/999999/opengraph-image', known)).status).toBe(404);
  expect((await get('/concurso/999999', known)).status).toBe(404);
  expect((await get('/resultados/1995', known)).status).toBe(404);
  expect((await get('/numeros/61', known)).status).toBe(404);
  await Promise.all(['/sitemap.xml', '/llms.txt', '/robots.txt', '/dashboard/statistics', '/api/trends?numbers=5,10&period=monthly', '/api/statistics?pairs=true', '/api/draws?contest=1', '/api/numbers?n=7'].map(async (path) => {
    const fresh = await get(path, known);
    expect([path, fresh.status, fresh.headers.get('ETag'), fresh.headers.get('Vary')]).toEqual([path, 304, version, 'Accept-Encoding']);
  }));
  expect((await get('/api/trends?numbers=99', known)).status).toBe(400);
  expect((await get('/api/draws?contest=999999', known)).status).toBe(404);
  expect((await get('/numeros', known, { ...production, BUILD_ID: '' })).status).toBe(200);
  expect((await get('/numeros', { headers: { 'If-None-Match': '*' } })).status).toBe(304);
  expect((await get('/numeros', { headers: { 'If-None-Match': `"a, b", ${version}` } })).status).toBe(304);
  const raw = version.replace('W/', '');
  await Promise.all([`prefix${raw}`, `*, ${version}`, `"a,${raw}`, `${version},`, '"unterminated', `${version} trailing`].map(async (bad) => {
    expect([bad, (await get('/numeros', { headers: { 'If-None-Match': bad } })).status]).toEqual([bad, 200]);
  }));
});

test('a failure is recorded for us and told to the visitor without its details', async () => {
  const log = spyOn(console, 'error').mockImplementation(() => {});
  const card = await get('/concurso/1/opengraph-image');
  const health = await get('/api/health', {}, { ...production, nextCleanup: broken } as typeof production);
  expect(log).toHaveBeenCalledTimes(2);
  log.mockRestore();
  for (const { status, headers } of [card, health]) {
    expect([status, headers.has('ETag'), headers.get('X-Frame-Options')]).toEqual([500, false, 'DENY']);
  }
  expect(await card.text()).toContain('<h1>Algo deu errado</h1>');
  expect(await health.json()).toEqual({ success: false, error: 'Erro interno. Tente novamente em alguns instantes.' });
});

test('a POST is refused: the site only answers questions', async () => {
  const answer = await get('/api/draws', { method: 'POST' });
  expect([answer.status, answer.headers.get('Allow')]).toEqual([405, 'GET, HEAD']);
});

const INVALID = 'Parâmetros de consulta inválidos.';
test.each([
  ['draws?year=2026&contest=1', 400, INVALID],
  ['draws?view=x', 400, INVALID],
  ['draws?contest=1e3', 400, INVALID],
  ['draws?contest=007', 400, INVALID],
  ['draws?year=1995', 400, INVALID],
  [`draws?contest=${NEWEST + 1}`, 404, 'Nenhum sorteio encontrado.'],
  ['numbers?n=61', 400, 'Informe um número válido entre 1 e 60.'],
  ['trends', 400, 'Informe os números para análise.'],
  ['trends?numbers=5,61', 400, 'Informe números válidos entre 1 e 60.'],
  ['trends?numbers=5,,6', 400, INVALID],
  ['trends?numbers=5&period=toString', 400, INVALID],
  [`trends?numbers=${'1,'.repeat(100)}1`, 400, INVALID],
  ['nope', 404, 'Não encontrado.'],
])('/api/%s is answered with %i', async (question, status, error) => {
  const answer = await get(`/api/${question}`);
  expect([answer.status, await answer.json()]).toEqual([status, { success: false, error }]);
});

test('the API answers with the facts of the pages', async () => {
  expect(await ask('draws?contest=2')).toMatchObject({ draw: { contestNumber: 2, numbers: [9, 37, 39, 41, 43, 49] }, next: { contestNumber: 3 } });
  expect(await ask('draws?year=1996')).toMatchObject({ year: 1996, previousYear: null, nextYear: 1997 });
  expect(await ask('draws?view=mega-da-virada')).toMatchObject({ editions: expect.any(Array) });
  expect(await ask('draws')).toMatchObject({ archive: { lastContestNumber: NEWEST } });
  expect(await ask('dashboard')).toMatchObject({ statistics: { totalDraws: NEWEST }, recentDraws: [{ contestNumber: NEWEST }, {}, {}, {}, {}] });
  expect(await ask('sitemap')).toMatchObject({ years: expect.any(Array) });
  expect(await ask('numbers?n=7')).toMatchObject({ number: 7 });
  expect(await ask('trends?numbers=7,5,7')).toMatchObject({ numbers: [7, 5], period: 'yearly' });
  expect(Object.keys(await ask('statistics?pairs=true&sum=1'))).toEqual(['summary', 'frequencies', 'patterns', 'pairs']);
  expect(await ask('health')).toMatchObject({ status: 'healthy', database: { lastContestNumber: NEWEST }, retention: { nextCleanupAt: null } });
});

test('audience analytics scripts load only in production, and /glass-boot.js is served safely', async () => {
  const prodHtml = await (await get('/')).text();
  expect(prodHtml).toContain('src="/_glass/s.js"');
  expect(prodHtml).toContain('src="/glass-boot.js"');
  const stagingHtml = await (await get('/', {}, staging)).text();
  expect(stagingHtml).not.toContain('/_glass/s.js');
  expect(stagingHtml).not.toContain('/glass-boot.js');

  const boot = await get('/glass-boot.js');
  expect(boot.status).toBe(200);
  expect(boot.headers.get('Content-Type')).toBe('application/javascript; charset=utf-8');
  expect(boot.headers.get('X-Content-Type-Options')).toBe('nosniff');
  expect(boot.headers.get('Cache-Control')).toContain('no-transform');
  expect(await boot.text()).toBe('initDataflare();');
  expect((await get('/glass-boot.js', { headers: { 'If-None-Match': boot.headers.get('ETag')! } })).status).toBe(304);
});

test('the check of a release requires analytics only on production HTML', async () => {
  const serve = (base: string, htmlEnv: typeof production) => async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const { pathname } = new URL(request.url);
    const file = Bun.file(`public${pathname}`);
    if (await file.exists()) return new Response(file, { headers: { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': pathname.startsWith('/fonts/') ? 'immutable' : 'no-cache' } });
    if (pathname === '/' && request.url.startsWith(base)) {
      const bodyReq = base === HOME ? request : new Request(`${HOME}/`);
      const body = await (await app.request(bodyReq, {}, base === HOME ? staging : production)).text();
      const baseRes = await app.request(request, {}, htmlEnv);
      return new Response(body, { status: baseRes.status, headers: baseRes.headers });
    }
    return app.request(request, {}, base === HOME ? production : staging);
  };
  const prodSpy = spyOn(globalThis, 'fetch').mockImplementation(Object.assign(serve(HOME, production), { preconnect: fetch.preconnect }));
  expect(await verify(HOME)).toContain('A página de produção não inclui os scripts de medição.');
  prodSpy.mockRestore();

  const stagingBase = `https://staging.${primaryDomain}`;
  const stagingSpy = spyOn(globalThis, 'fetch').mockImplementation(Object.assign(serve(stagingBase, staging), { preconnect: fetch.preconnect }));
  expect(await verify(stagingBase)).toEqual(['A página fora de produção inclui scripts de medição.']);
  stagingSpy.mockRestore();
});

test('the check of a release names a domain that does not answer, and still judges the rest', async () => {
  const expired = redirectDomains.at(-1)!;
  const answer = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const { hostname, pathname } = new URL(request.url);
    if (hostname === expired) throw new Error('no TLS');
    const file = Bun.file(`public${pathname}`);
    if (!await file.exists()) return app.request(request, {}, production);
    return new Response(file, { headers: { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': pathname.startsWith('/fonts/') ? 'immutable' : 'no-cache' } });
  };
  using network = spyOn(globalThis, 'fetch').mockImplementation(Object.assign(answer, { preconnect: fetch.preconnect }));
  expect(await verify(HOME)).toEqual([`${expired} não respondeu (Error: no TLS).`]);
  expect(network).toHaveBeenCalled();
});
