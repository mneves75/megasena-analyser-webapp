import { createMemoryHistory } from '@tanstack/react-router';
import { within } from '@testing-library/react';
import { JSDOM } from 'jsdom';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { ApiPeer } from '@/lib/api/handler';
import { runMigrations } from '@/lib/db';
import { RATE_LIMIT_MAX_REQUESTS } from '@/lib/rate-limit';
import { renderPage } from '@/src/lib/render-page';
import { getRouter } from '@/src/router';
import { renderLlmsResponse } from '@/src/routes/llms[.]txt';
import { renderSitemapResponse } from '@/src/routes/sitemap[.]xml';
import { createTestApi, freshRateLimiter, unmetered } from '@/tests/fixtures/api';
import { seedFixtureDraws } from '@/tests/fixtures/draws';

/**
 * Every page as a visitor or a crawler receives it: the real router, API and SQL
 * over the draws of `tests/fixtures/draws.ts`. Contests 3001 to 3006 are regular
 * (odd ones have a winner, even ones accumulated), 2810 and 3000 are Mega da
 * Virada, 18 is the most drawn number and 5 was never drawn.
 */
const limiter = freshRateLimiter();
const api = createTestApi({
  // Only the visitor with an address is metered: the pages below outnumber one visitor's quota.
  checkRateLimit: (clientId) => (clientId === 'unknown' ? unmetered : limiter)(clientId),
});
let peer: ApiPeer = { clientIp: null };
let apiDown = false;
vi.mock('@/lib/cloudflare/api-transport', () => ({
  fetchApi: async (path: string) => apiDown ? new Response(null, { status: 500 }) : api.fetch(new Request(`https://api.internal${path}`), peer),
}));

const SITE = 'https://megasena-analyzer.com.br';

async function load(path: string) {
  const router = getRouter();
  router.update({ ...router.options, history: createMemoryHistory({ initialEntries: [path] }) });
  await router.load();
  return router;
}

async function open(path: string) {
  const response = await renderPage({
    request: new Request(`${SITE}${path}`), router: await load(path), responseHeaders: new Headers(),
  });
  const { document } = new JSDOM(await response.text()).window;
  const page = within(document.body);
  const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const meta = (selector: string) => document.head.querySelector(selector)?.getAttribute('content') ?? '';
  return {
    response,
    status: response.status,
    document,
    text,
    meta,
    title: document.title,
    body: text(document.body),
    heading: text(document.querySelector('h1')),
    summary: text(document.querySelector('[data-testid="answer-summary"]')),
    schemas: [...document.querySelectorAll('script[type="application/ld+json"]')].flatMap((script) => {
      const data = JSON.parse(script.textContent ?? '') as { '@graph'?: Array<Record<string, unknown>> };
      return data['@graph'] ?? [data as Record<string, unknown>];
    }),
    links: (href: string) => document.querySelectorAll(`main a[href="${href}"]`).length,
    /** The text of a named table, list or region. */
    named: (role: string, name: string | RegExp) => page.getByRole(role, { name, hidden: true }),
    fact: (term: string) =>
      text([...document.querySelectorAll('dt')].find((node) => text(node).startsWith(term))?.nextElementSibling),
  };
}

const views = new Map<string, ReturnType<typeof open>>();
/** A page opened once and shared by every test that only reads it. */
function view(path: string) {
  const page = views.get(path) ?? open(path);
  views.set(path, page);
  return page;
}

const typed = (page: Awaited<ReturnType<typeof open>>, type: string) =>
  page.schemas.find((schema) => schema['@type'] === type);

const address = (path: string) => (path === '/' ? SITE : `${SITE}${path}`);
const PAGES = [
  '/', '/dashboard', '/dashboard/statistics', '/dashboard/generator', '/mega-da-virada',
  '/numeros', '/about', '/terms', '/privacy', '/privacy/direitos', '/resultados',
  ...[2024, 2025, 2026].map((year) => `/resultados/${year}`),
  ...[2810, 3000, 3001, 3002, 3003, 3004, 3005, 3006].map((contest) => `/concurso/${contest}`),
  ...Array.from({ length: 60 }, (_, index) => `/numeros/${index + 1}`),
];
// The number pages differ only in their data: first, never drawn, most drawn and last.
const NUMBERS_READ = ['/numeros/1', '/numeros/5', '/numeros/18', '/numeros/60'];
const READ = PAGES.filter((path) => !path.startsWith('/numeros/') || NUMBERS_READ.includes(path));

let sitemap: Map<string, string | undefined>;

beforeAll(async () => {
  runMigrations();
  seedFixtureDraws();
  const xml = await (await renderSitemapResponse()).text();
  sitemap = new Map([...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([, block = '']) => [
    /<loc>([^<]+)<\/loc>/.exec(block)?.[1] ?? '',
    /<lastmod>([^<]+)<\/lastmod>/.exec(block)?.[1],
  ]));
});

describe('sitemap', () => {
  it('lists every page once', () => {
    expect([...sitemap.keys()].sort()).toEqual(PAGES.map(address).sort());
  });

  // 3002 was corrected on 21 May (UTC); each page moves only if its content did.
  it.each([
    // Changed when 3002 was first loaded and gave it a "next" link.
    ['/concurso/3001', '2026-05-07T12:00:00.000Z'],
    ...[3002, 3003, 3004, 3005, 3006].map((contest) => [`/concurso/${contest}`, '2026-05-21T01:30:00.000Z']),
    ['/resultados/2026', '2026-05-21T01:30:00.000Z'],
    ['/resultados', '2026-05-21T01:30:00.000Z'],
    ['/numeros/18', '2026-05-21T01:30:00.000Z'],
    // Only its own editions count.
    ['/mega-da-virada', '2026-01-03T12:00:00.000Z'],
    ['/about', undefined],
  ])('dates %s by its last change', (path, lastmod) => {
    expect(sitemap.get(`${SITE}${path}`)).toBe(lastmod);
  });
});

describe('metadata', () => {
  const titles = new Set<string>();
  const descriptions = new Set<string>();

  it.each(READ)('%s is complete', async (path) => {
    const page = await view(path);
    const description = page.meta('meta[name="description"]');
    titles.add(page.title);
    descriptions.add(description);
    expect(page.status).toBe(200);
    expect(page.title.length, page.title).toBeGreaterThan(10);
    expect(page.title.length, page.title).toBeLessThanOrEqual(75);
    expect(description.length, description).toBeGreaterThanOrEqual(50);
    expect(description.length, description).toBeLessThanOrEqual(160);
    expect(page.document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(address(path));
    expect(page.meta('meta[property="og:url"]')).toBe(address(path));
    for (const image of ['meta[property="og:image"]', 'meta[name="twitter:image"]']) expect(page.meta(image)).toMatch(/^https:\/\//);
    expect(page.meta('meta[name="robots"]')).not.toContain('noindex');
    // The CSP has no style-src-attr exception.
    expect(page.document.querySelector('[style]')).toBeNull();
    expect(page.document.querySelectorAll('h1').length).toBe(1);
    const levels = [...page.document.querySelectorAll('h1, h2, h3, h4, h5, h6')].map(({ tagName }) => Number(tagName[1]));
    expect(levels.every((level, index) => index === 0 || level <= levels[index - 1]! + 1), levels.join()).toBe(true);
    const types = page.schemas.map((schema) => schema['@type']);
    expect(types).toContain('WebSite');
    expect(types.includes('WebPage') || types.includes('CollectionPage'), types.join()).toBe(true);
  });

  it('no two pages share a title or a description', () => {
    expect(titles.size).toBe(READ.length);
    expect(descriptions.size).toBe(READ.length);
  });
});

it.each([
  '/concurso/3007', '/concurso/0', '/concurso/abc', '/concurso/-1', '/numeros/0', '/numeros/61',
  '/numeros/abc', '/resultados/2023', '/resultados/1995', '/resultados/abcd', '/pagina-que-nao-existe',
])('%s is a 404 page with a way back', async (path) => {
  const page = await view(path);
  expect(page.status).toBe(404);
  expect(page.heading).toBe('Página não encontrada');
  expect(page.links('/')).toBeGreaterThan(0);
});

it.each([['/concurso/03006', '/concurso/3006'], ['/numeros/05', '/numeros/5']])(
  '%s redirects for good to %s',
  async (alias, canonical) => {
    const { redirect } = (await load(alias))._serverResult as { redirect: Response & { options: { href: string } } };
    expect(redirect.status).toBe(308);
    expect(redirect.options.href).toBe(canonical);
  }
);

it.each(['/concurso/3005', '/numeros/18', '/resultados/2026'])('%s says it failed, not that it does not exist, when the API is down', async (path) => {
  apiDown = true;
  try {
    const page = await open(path);
    expect([page.status, page.title, page.heading]).toEqual([500, 'Algo deu errado', 'Algo deu errado']);
  } finally {
    apiDown = false;
  }
});

it('a visitor over the request limit is told to wait, not that the site broke', async () => {
  peer = { clientIp: '198.51.100.7' };
  try {
    for (let request = 0; request < RATE_LIMIT_MAX_REQUESTS; request++) await api.fetch(new Request(`${SITE}/api/health`), peer);
    const page = await open('/numeros/18');
    expect(page.status).toBe(429);
    expect(Number(page.response.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(page.heading).toBe('Muitos acessos em pouco tempo');
    for (const path of ['/concurso/3005', '/numeros/18', '/resultados/2026']) {
      expect((await open(path)).title, path).toContain('Muitos acessos em pouco tempo');
    }
    // What is not a page says the same: a card, the sitemap and the text for assistants.
    for (const { Route } of [await import('@/src/routes/concurso/$numero/opengraph-image'), await import('@/src/routes/sitemap[.]xml'), await import('@/src/routes/llms[.]txt')]) {
      const { status, headers } = await Route.options.server!.handlers.GET({ params: { numero: '3005' } });
      expect([Route.id, status, headers.get('Cache-Control')]).toEqual([Route.id, 429, 'no-store']);
      expect(Number(headers.get('Retry-After'))).toBeGreaterThan(0);
    }
  } finally {
    peer = { clientIp: null };
  }
});

describe('contest pages', () => {
  it('answer first, then prizes, facts and neighbours', async () => {
    const page = await view('/concurso/3005');
    expect(page.title).toContain('Resultado da Mega-Sena 3005 (10/05/2026)');
    // Flagged special but drawn in May: a regular contest.
    expect(page.heading).toBe('Resultado da Mega-Sena 3005');
    expect(page.links('/mega-da-virada')).toBe(0);
    for (const part of ['10/05/2026', '07, 15, 24, 33, 42 e 60', '1 aposta acertou as seis dezenas']) {
      expect(page.summary).toContain(part);
    }
    const rows = within(page.named('table', /Premiação do concurso 3005/)).getAllByRole('row', { hidden: true }).map(page.text);
    expect(rows.find((row) => row.startsWith('Sena'))).toContain('R$ 2.000.000,00');
    expect(rows.find((row) => row.startsWith('Quina'))).toMatch(/80.*R\$ 45\.000,00/);
    expect(rows.find((row) => row.startsWith('Quadra'))).toMatch(/6\.000.*R\$ 900,00/);
    expect(page.fact('Soma das dezenas')).toBe('181');
    expect(page.fact('Pares e ímpares')).toBe('3 pares · 3 ímpares');
    expect(page.fact('Baixas e altas')).toBe('3 baixas · 3 altas');
    expect(page.fact('Números primos')).toBe('1 (07)');
    expect(page.fact('Repetidas do concurso anterior')).toBe('Nenhuma');
    for (const href of [...[7, 15, 24, 33, 42, 60].map((n) => `/numeros/${n}`), '/concurso/3004', '/concurso/3006', '/resultados/2026']) {
      expect(page.links(href), href).toBeGreaterThan(0);
    }
    expect(page.meta('meta[property="og:image"]')).toBe(`${SITE}/concurso/3005/opengraph-image`);
    expect(page.meta('meta[name="twitter:image"]')).toBe(`${SITE}/concurso/3005/twitter-image`);
    const trail = typed(page, 'BreadcrumbList')?.['itemListElement'] as Array<Record<string, unknown>>;
    expect(trail.map((item) => item['name'])).toEqual(['Início', 'Resultados', '2026', 'Concurso 3005']);
    expect(trail.at(-1)?.['item']).toBe(`${SITE}/concurso/3005`);
    expect(typed(page, 'WebPage')).toMatchObject({
      datePublished: '2026-05-10',
      dateModified: sitemap.get(`${SITE}/concurso/3005`),
    });
  });

  it('the latest one shows the rollover and no next contest', async () => {
    const page = await view('/concurso/3006');
    expect(page.summary).toContain('Acumulou');
    expect(page.summary).toContain('R$ 10.000.000,00');
    expect(page.summary).toContain('A dezena 18 voltou depois de 3 concursos sem sair.');
    expect(page.body).not.toContain('Próximo concurso');
  });

  it('a Mega da Virada names its edition, flagged or not', async () => {
    const listed = await view('/concurso/2810');
    expect(listed.title).toBe('Resultado da Mega da Virada 2024 (concurso 2810): 08-13-16-17-18-20');
    expect(listed.summary).toContain('O concurso 2810 foi a Mega da Virada 2024, sorteada em 31/12/2024.');
    expect(listed.links('/mega-da-virada')).toBeGreaterThan(0);
    expect((await view('/concurso/3000')).heading).toBe('Resultado da Mega da Virada 2025 (concurso 3000)');
  });
});

describe('number pages', () => {
  it('report frequency, delay and appearances', async () => {
    const page = await view('/numeros/18');
    for (const part of ['saiu 4 vezes em 8 concursos', 'concurso 3006', '12/05/2026']) expect(page.summary).toContain(part);
    expect(page.fact('Posição no ranking')).toBe('1º de 60');
    expect(page.fact('Atraso atual')).toBe('0 concursos');
    for (const href of ['/concurso/3006', '/concurso/3002', '/numeros/17', '/numeros/19']) {
      expect(page.links(href), href).toBeGreaterThan(0);
    }
  });

  it('say when a number was never drawn', async () => {
    expect((await view('/numeros/5')).summary).toContain('ainda não saiu em nenhum dos 8 concursos');
  });

  it('are ranked and all linked from the hub', async () => {
    const page = await view('/numeros');
    for (let number = 1; number <= 60; number++) expect(page.links(`/numeros/${number}`)).toBeGreaterThan(0);
    const items = (name: string) => [...page.named('list', name).children].map(page.text);
    const [first, second, third] = items('Números mais sorteados');
    expect(first).toMatch(/1º.*18.*4 vezes/);
    // A tie shares its position.
    expect(second).toContain('2º');
    expect(third).toContain('2º');
    expect(items('Números mais atrasados')[0]).toMatch(/05.*nunca sorteado/);
    expect(page.body).toContain('O atraso não muda a chance do próximo sorteio');
  });
});

describe('results', () => {
  it('the hub shows the latest draw, the next one, and dates in Brasília time', async () => {
    const page = await view('/resultados');
    expect(page.summary).toContain('3006');
    for (const href of ['/concurso/3006', '/resultados/2026', '/mega-da-virada']) expect(page.links(href), href).toBeGreaterThan(0);
    // The last load was at 01:30 UTC on the 21st, still the 20th in Brasília.
    expect(page.body).toContain('Dados até o concurso 3006 (12/05/2026), base atualizada em 20/05/2026');
    const next = page.text(page.named('region', 'Próximo concurso'));
    for (const part of ['Concurso 3007', 'R$ 10.000.000,00', 'R$ 5.000.000,00', 'estimativa da CAIXA']) expect(next).toContain(part);
    expect(typed(page, 'Dataset')).toMatchObject({
      dateModified: '2026-05-21T01:30:00.000Z',
      temporalCoverage: '2024-12-31/2026-05-12',
    });
  });

  it('a year lists its draws', async () => {
    const page = await view('/resultados/2026');
    expect(page.summary).toContain('6 concursos');
    const table = page.named('table', /Concursos de 2026/);
    expect([...table.querySelectorAll('a[href^="/concurso/"]')].map(page.text).sort())
      .toEqual(['3001', '3002', '3003', '3004', '3005', '3006']);
  });

  it('Mega da Virada lists its editions, newest first, and nothing else', async () => {
    const page = await view('/mega-da-virada');
    expect(page.title).toBe('Mega da Virada: resultados de todas as edições desde 2024');
    for (const part of [
      'A Mega da Virada mais recente do arquivo é a de 2025: concurso 3000, sorteado em 31/12/2025',
      '6 apostas acertaram as seis dezenas e receberam R$ 181.892.881,09 cada',
      '2 edições, de 2024 a 2025, e todas tiveram apostas que acertaram as seis dezenas',
    ]) expect(page.summary).toContain(part);
    const [, newest, oldest, ...others] = within(page.named('table', 'Resultados de todas as edições da Mega da Virada'))
      .getAllByRole('row', { hidden: true }).map(page.text);
    expect(newest).toMatch(/^2025.*3000/);
    expect(oldest).toMatch(/^2024.*R\$ 79\.435\.770,67/);
    expect(others).toEqual([]);
    const counts = page.named('list', 'Vezes que cada dezena saiu na Mega da Virada');
    expect(counts.children).toHaveLength(60);
    expect(counts.querySelector('[aria-label="Dezena 18: saiu 2 vezes na Mega da Virada"]')?.getAttribute('href')).toBe('/numeros/18');
    expect(typed(page, 'CollectionPage')).toMatchObject({ dateModified: '2026-01-03T12:00:00.000Z' });
  });
});

it('the home page, dashboard and every header and footer lead into the archive', async () => {
  const home = await view('/');
  expect(home.links('/concurso/3006')).toBeGreaterThan(0);
  const nav = home.named('navigation', 'Navegação principal');
  for (const href of ['/resultados', '/numeros']) expect(nav.querySelector(`a[href="${href}"]`), href).not.toBeNull();
  const footer = home.document.querySelector('footer');
  expect(footer?.querySelector('a[href="/mega-da-virada"]')).not.toBeNull();
  expect(footer?.querySelector('a[href^="https://www.gov.br/fazenda/"]')).not.toBeNull();
  const dashboard = await view('/dashboard');
  for (const href of ['/concurso/3005', '/numeros/18']) expect(dashboard.links(href), href).toBeGreaterThan(0);
});

it.each([
  '/', '/dashboard', '/dashboard/statistics', '/resultados', '/resultados/2026', '/concurso/3005', '/numeros', '/numeros/18', '/mega-da-virada',
])('%s states its source once and may be stored by the edge cache', async (path) => {
  const page = await view(path);
  expect(page.text(page.document.querySelector('main')).match(/Fonte: CAIXA/g)).toHaveLength(1);
  expect(page.document.querySelectorAll('[data-edge-cache="complete"]')).toHaveLength(1);
});

it.each([
  ['/', []],
  ['/dashboard', ['/dashboard']],
  // Not Dashboard too, whose address starts this one.
  ['/dashboard/statistics', ['/dashboard/statistics']],
  ['/numeros/18', ['/numeros']],
  ['/concurso/3005', ['/resultados']],
])('the header of %s marks %j as the current section, in the bar and in the menu', async (path, current) => {
  const { document } = await view(path);
  const menu = document.getElementById(document.querySelector('header button[aria-label="Menu"]')?.getAttribute('popovertarget') ?? '');
  expect(menu?.getAttribute('popover')).toBe('auto');
  expect(menu?.querySelectorAll('a')).toHaveLength(6);
  for (const nav of [document.querySelector('header nav:not([popover])'), menu]) {
    expect([...(nav?.querySelectorAll('[aria-current="page"]') ?? [])].map((link) => link.getAttribute('href'))).toEqual(current);
  }
});

it('the first link of a page skips to its content, which can take focus', async () => {
  const { document } = await view('/');
  expect(document.querySelector('body a')?.getAttribute('href')).toBe('#main-content');
  expect(document.querySelector('main#main-content')?.getAttribute('tabindex')).toBe('-1');
});

it('the footer carries the legal pages and the help for gambling', async () => {
  const page = await view('/about');
  const footer = page.document.querySelector('footer');
  for (const href of ['/terms', '/privacy', 'https://www.jogadoresanonimos.com.br']) {
    expect(footer?.querySelector(`a[href="${href}"]`), href).not.toBeNull();
  }
  for (const part of ['proibidas para menores de 18 anos', 'CVV: 188', 'educacional e recreativa']) expect(page.text(footer)).toContain(part);
});

it('the theme is chosen before the page paints', async () => {
  const html = (await view('/')).document.documentElement.outerHTML;
  expect(html.indexOf('/*theme-init*/')).toBeGreaterThan(0);
  expect(html.indexOf('/*theme-init*/')).toBeLessThan(html.indexOf('id="main-content"'));
});

it('llms.txt sums the site up for AI agents', async () => {
  const body = await (await renderLlmsResponse()).text();
  expect(body.startsWith('# Mega-Sena Analyzer')).toBe(true);
  for (const path of ['/resultados', '/numeros', '/mega-da-virada', '/concurso/3006']) expect(body).toContain(`${SITE}${path}`);
  expect(body).toMatch(/não (prevê|há previsão)/i);
});
