/**
 * Local page lab: opens every page of the built Worker in Chromium on a slow
 * connection (1.6 Mbps, 150 ms, no cache) at phone and desktop widths, then uses
 * each control on it. Records bytes, requests, LCP, every layout shift with the
 * element that moved, and every console, CSP or network error.
 *
 *   bun run build:cloudflare
 *   bun run scripts/perf/page-lab.ts [--out .scratch/lab.json] [--paths /,/about]
 *
 * Use the staging build: production would refresh the draws from CAIXA while the
 * lab runs. Exits 1 on any error, on a control that does nothing, on a second
 * (cached) load that breaks, on a page over its byte budget, and on any layout
 * shift except from opening a disclosure or dismissing the notice, whose purpose
 * is to move what follows. Shifts that depend on where a packet ends are looked for
 * on every run (movesWhileArriving), not left to chance.
 * The preview server does not compress, so text is counted after Brotli level 5.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';
import { chromium, type Browser, type Page } from '@playwright/test';
import { RATE_LIMIT_MAX_REQUESTS } from '../../lib/rate-limit';

const NOT_FOUND = '/pagina-inexistente';
const PATHS = ['/', '/dashboard', '/dashboard/statistics', '/dashboard/generator', '/resultados',
  '/resultados/2026', '/concurso/2955', '/numeros', '/numeros/10', '/mega-da-virada', '/about',
  '/privacy', '/privacy/direitos', '/terms', NOT_FOUND];
const VIEWPORTS = [{ width: 390, height: 844 }, { width: 1440, height: 900 }];
const PORT = 4392;
const JOBS = 10;
/** Compressed bytes. Only the generator may load React; every other page is finished HTML. */
const BUDGET = { script: 2_500, total: 60_000 };
const GENERATOR_BUDGET = { script: 75_000, total: 115_000 };
const MOVES_ON_PURPOSE = /^(details|dismiss)/;

interface Shift { value: number; afterInput: boolean; phase: string; moved: string[] }
interface PageResult {
  path: string; width: number; status: number; requests: number;
  bytes: Record<string, number>; total: number; lcpMs: number;
  shifts: Shift[]; errors: string[];
}
interface Lab { phase: string; shifts: Shift[]; lcp: number }

const args = process.argv.slice(2);
function stringArg(flag: string, fallback: string): string {
  const index = args.indexOf(flag);
  const value = index === -1 ? fallback : args[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`${flag} needs a value.`);
  return value;
}
const paths = args.includes('--paths') ? stringArg('--paths', '').split(',') : PATHS;
const base = `http://localhost:${PORT}`;

function wireBytes(body: Buffer, type: string): number {
  if (type === 'font' || type === 'image') return body.length;
  return brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }).length;
}

function check(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

/** Runs in the page before any of its scripts. */
function observeShifts(): void {
  const lab: Lab = { phase: 'load', shifts: [], lcp: 0 };
  Object.assign(window, { lab });
  const describe = (node: Node | null | undefined): string => {
    const element = node instanceof Element ? node : node?.parentElement;
    if (!element) return 'removed node';
    const text = (element.textContent ?? '').trim().slice(0, 30);
    return `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''} "${text}"`;
  };
  type LayoutShift = PerformanceEntry & { value: number; hadRecentInput: boolean; sources: { node?: Node }[] };
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as LayoutShift[]) {
      lab.shifts.push({ value: entry.value, afterInput: entry.hadRecentInput, phase: lab.phase,
        moved: entry.sources.map((source) => describe(source.node)) });
    }
  }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((list) => {
    lab.lcp = list.getEntries().at(-1)?.startTime ?? lab.lcp;
  }).observe({ type: 'largest-contentful-paint', buffered: true });
}

const readLab = (page: Page): Promise<Lab> => page.evaluate(() => (window as unknown as { lab: Lab }).lab);

/** Wide tables scroll inside their own frame; the page itself never does. */
const fitsTheScreen = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/**
 * A slow page is painted in pieces, cut wherever a packet ended. Lays out the
 * page cut after its elements, up to 300 cuts, and inside headings and summaries,
 * and names whatever is not yet where the finished page puts it: a shift some
 * visitors would see.
 */
const movesWhileArriving = (page: Page): Promise<string[]> => page.evaluate(() => {
  const { body } = document;
  // The controls dismissed the notice; a first visit has it.
  document.documentElement.removeAttribute('data-privacy-ack');
  const html = body.innerHTML;
  const range = document.createRange();
  const nodes = () => {
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    const all: Node[] = [];
    while (walker.nextNode()) all.push(walker.currentNode);
    return all;
  };
  // The first line: text that wraps later has not moved.
  const boxes = () => nodes().map((node) => {
    if (node instanceof Element) return node.getClientRects()[0] ?? new DOMRect();
    range.selectNodeContents(node);
    return range.getClientRects()[0] ?? new DOMRect();
  });
  // Written back first, so both sides are measured without what scripts added.
  body.innerHTML = html;
  const names = nodes().map((node) => `${node.nodeName.toLowerCase()} "${(node.textContent ?? '').trim().slice(0, 30)}"`);
  const complete = boxes();
  const ends = [...html.matchAll(/<\/(?:a|span|button|summary|details|nav|header|svg|td|th|tr|li|dt|dd|p|h1|h2|h3|div|section)>/g)].map((match) => match.index + match[0].length);
  const cuts = ends.filter((_, index) => index % Math.ceil(ends.length / 300) === 0);
  for (const block of html.matchAll(/<(h1|h2|summary)\b.*?<\/\1>/gs)) {
    for (const gap of block[0].matchAll(/ (?=[^<>]*<)/g)) cuts.push(block.index + gap.index);
  }
  const moved = new Map<string, number>();
  for (const cut of cuts) {
    body.innerHTML = html.slice(0, cut);
    boxes().forEach((box, position) => {
      const end = complete[position];
      // One pixel or less: text only for screen readers.
      if (!end || box.width <= 1 || end.width <= 1 || box.height === 0) return;
      const distance = Math.max(Math.abs(box.left - end.left), Math.abs(box.top - end.top));
      if (distance >= 3) moved.set(names[position]!, Math.max(distance, moved.get(names[position]!) ?? 0));
    });
  }
  body.innerHTML = html;
  return [...moved].slice(0, 3).map(([name, distance]) => `${name} by ${Math.round(distance)}px`);
});

async function phase(page: Page, name: string, action: () => Promise<unknown>): Promise<void> {
  await page.evaluate((value) => { (window as unknown as { lab: Lab }).lab.phase = value; }, name);
  await action();
  // Past the 500 ms window in which the browser still blames the visitor.
  await page.waitForTimeout(650);
}

/** Every control must do its job: a dead one would also measure as "no shift". */
async function exerciseControls(page: Page, route: string): Promise<void> {
  await phase(page, 'scroll', () => page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight) {
      scrollTo({ top: y, behavior: 'instant' });
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    scrollTo({ top: 0, behavior: 'instant' });
  }));

  const isDark = () => page.evaluate(() => document.documentElement.classList.contains('dark'));
  const darkBefore = await isDark();
  await phase(page, 'theme', () => page.getByRole('button', { name: /tema/i }).first().click());
  check(await isDark() !== darkBefore, 'the theme button changed nothing');

  const menu = page.getByRole('button', { name: /menu/i }).first();
  if (await menu.isVisible()) {
    const link = page.locator('#site-menu a, #site-header-mobile-menu a').first();
    await phase(page, 'menu open', () => menu.click());
    check(await link.isVisible(), 'the menu did not open');
    await page.locator('#site-menu a').last().press('Tab');
    check(!(await link.isVisible()), 'Tab moved the focus behind the open menu');
    await menu.click();
    check(await link.isVisible(), 'the menu did not open again');
    await phase(page, 'menu close', () => page.keyboard.press('Escape'));
    check(!(await link.isVisible()), 'Escape did not close the menu');
    check(await menu.evaluate((button) => button === document.activeElement), 'closing the menu lost the focus');
  }

  const summaries = page.locator('summary:visible');
  for (let index = 0; index < Math.min(await summaries.count(), 3); index++) {
    await phase(page, `details ${index + 1}`, () => summaries.nth(index).click());
  }
  if (route === '/dashboard/generator') {
    const budget = page.getByLabel('Valor Personalizado');
    const generate = page.getByRole('button', { name: /gerar/i }).first();
    for (const [name, value] of [['budget too low', '3'], ['budget too high', '99999']] as const) {
      await phase(page, name, () => budget.fill(value));
      check(await generate.isDisabled(), `${name}: the form accepts it`);
    }
    // R$ 200 of simple bets fill two pages of results.
    await phase(page, 'simple bets', async () => {
      await budget.fill('200');
      await page.getByRole('radio', { name: /Apenas Simples/ }).click();
      await generate.click();
      await page.locator('#bets-summary').waitFor({ timeout: 15_000 });
    });
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await phase(page, 'copy bet', () => page.getByRole('button', { name: /copiar aposta 1$/i }).click());
    check((await page.evaluate(() => navigator.clipboard.readText())).split(' - ').length === 6, 'the bet was not copied');
    await page.getByRole('radio', { name: /Apenas Simples/ }).press('ArrowUp');
    check(await page.getByRole('radio', { name: /Otimizada/ }).isChecked(), 'the arrow keys do not change the choice');
    await phase(page, 'generate', async () => {
      // The largest budget gives the longest rows: bets of ten numbers or more.
      await budget.fill('20000');
      await generate.click();
      await page.getByText(/Múltipla \(1\d/).first().waitFor({ timeout: 15_000 });
    });
    const covered = await page.locator('ol[aria-labelledby="bets-summary"] > li').evaluateAll((rows) =>
      rows.some((row) => {
        const copy = row.querySelector('button')!.getBoundingClientRect();
        return [...row.querySelectorAll('div > span > span')].some((digit) => digit.getBoundingClientRect().right > copy.left);
      }));
    check(!covered, 'the numbers of a bet run under its copy button');
  }
  if (route === '/dashboard/statistics') {
    const last = page.getByRole('navigation', { name: 'Seções da análise' }).getByRole('link').last();
    await phase(page, 'section link', () => last.click());
    check(await last.getAttribute('aria-current') === 'true', 'the section index does not follow the page');
  }
  if (route === '/privacy/direitos') {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await phase(page, 'copy', () => page.getByRole('button', { name: /copiar/i }).click());
    check((await page.evaluate(() => navigator.clipboard.readText())).includes('LGPD'), 'nothing was copied');
  }

  check(await fitsTheScreen(page), 'the page is wider than the screen');

  const accept = page.locator('[data-storage-disclosure] button');
  await phase(page, 'dismiss notice', () => accept.click());
}

/** The narrowest phone: nothing sticks out and no table value loses its end. */
async function checkNarrowest(page: Page): Promise<void> {
  await page.setViewportSize({ width: 320, height: 844 });
  // Text a little wider than here, as other systems draw it.
  await page.evaluate(() => { document.documentElement.style.letterSpacing = '0.5px'; });
  // Also in the font of a visitor whose Archivo missed the first paint.
  const headingWidth = () => page.evaluate(() => {
    const range = document.createRange();
    range.selectNodeContents(document.querySelector('h1')!);
    return [...range.getClientRects()].map((line) => line.width).join();
  });
  const drawn = await headingWidth();
  for (const name of ['Archivo', 'Archivo Fallback']) {
    if (name !== 'Archivo') {
      await page.evaluate((family) => { document.body.style.fontFamily = `'${family}'`; }, name);
      check(await headingWidth() !== drawn, 'the fallback font was not drawn');
    }
    check(await fitsTheScreen(page), `the page is wider than a 320 px screen in ${name}`);
    // One pixel is rounding.
    const cut = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('th, td')]
      .filter((cell) => cell.offsetWidth > 0 && cell.scrollWidth > cell.clientWidth + 1).map((cell) => cell.textContent));
    check(cut.length === 0, `cells cut at 320 px in ${name}: ${[...new Set(cut)].slice(0, 12).join(' | ')}`);
  }
}

/** From the edge cache where the page allows it; both choices must be remembered. */
async function loadAgain(page: Page): Promise<void> {
  const darkBefore = await page.evaluate(() => document.documentElement.classList.contains('dark'));
  await page.reload({ waitUntil: 'networkidle' });
  check(!(await page.locator('[data-storage-disclosure]').isVisible()), 'the notice came back after a reload');
  check(await page.evaluate(() => document.documentElement.classList.contains('dark')) === darkBefore,
    'the theme was forgotten after a reload');
}

async function measure(browser: Browser, route: string, viewport: { width: number; height: number }): Promise<PageResult> {
  const context = await browser.newContext({ viewport, locale: 'pt-BR' });
  try {
    const page = await context.newPage();
    const errors: string[] = [];
    const bytes: Record<string, number> = {};
    const pending: Promise<void>[] = [];
    let requests = 0;
    let loading = true;
    page.on('console', (message) => {
      const expected = route === NOT_FOUND && message.text().includes('404');
      if (['error', 'warning'].includes(message.type()) && !expected) errors.push(`console: ${message.text().slice(0, 200)}`);
    });
    page.on('pageerror', (error) => errors.push(`exception: ${error.message.slice(0, 200)}`));
    page.on('requestfailed', (request) => errors.push(`request: ${request.url()} ${request.failure()?.errorText}`));
    page.on('response', (response) => {
      if (!loading) return;
      const type = response.request().resourceType();
      requests += 1;
      pending.push(response.body().then((body) => { bytes[type] = (bytes[type] ?? 0) + wireBytes(body, type); }, () => {}));
    });
    const session = await context.newCDPSession(page);
    await session.send('Network.enable');
    await session.send('Network.setCacheDisabled', { cacheDisabled: true });
    await session.send('Network.emulateNetworkConditions',
      { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 94_000 });
    await page.addInitScript(observeShifts);
    const response = await page.goto(base + route, { waitUntil: 'networkidle', timeout: 45_000 });
    const status = response?.status() ?? 0;
    if (status !== (route === NOT_FOUND ? 404 : 200)) errors.push(`status ${status}`);
    if ((await response?.text())?.includes('$_TSR')) errors.push('the page repeats its data for a hydration that never happens');
    await page.waitForTimeout(300);
    await Promise.all(pending);
    loading = false;
    let lab = await readLab(page);
    try {
      await exerciseControls(page, route);
      lab = await readLab(page);
      await loadAgain(page);
      const again = await readLab(page);
      await checkNarrowest(page);
      await page.evaluate(() => { document.documentElement.removeAttribute('style'); document.body.removeAttribute('style'); });
      await page.setViewportSize(viewport);
      // Last: it rewrites the page.
      for (const move of await movesWhileArriving(page)) errors.push(`moves while the page arrives: ${move}`);
      lab = { ...lab, shifts: [...lab.shifts, ...again.shifts.map((shift) => ({ ...shift, phase: 'second load' }))] };
    } catch (error) {
      errors.push(`controls: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`);
    }
    const total = Object.values(bytes).reduce((sum, value) => sum + value, 0);
    const budget = route === '/dashboard/generator' ? GENERATOR_BUDGET : BUDGET;
    if ((bytes['script'] ?? 0) > budget.script) errors.push(`${bytes['script']} bytes of script, over ${budget.script}`);
    if (total > budget.total) errors.push(`${total} bytes in all, over ${budget.total}`);
    return { path: route, width: viewport.width, status, requests, bytes, total, lcpMs: Math.round(lab.lcp), shifts: lab.shifts, errors };
  } finally {
    await context.close();
  }
}

/** One visitor's page views spend that visitor's quota; past it the page says to wait, and other visitors still get in. */
async function checkVisitorQuota(): Promise<void> {
  // New networks each run: the preview keeps its database, and with it the last run's counts.
  const [visitor, stranger] = [1, 2].map((host) => '2001:db8:' + Math.floor(Math.random() * 0xffff).toString(16) + ':' + host + '::1') as [string, string];
  const view = async (ip: string) => {
    // The cookie keeps the edge cache out: a cached page costs no quota.
    const response = await fetch(`${base}/numeros/7`, { headers: { 'cf-connecting-ip': ip, cookie: 'lab=1' } });
    await response.text();
    return { status: response.status, waits: Number(response.headers.get('Retry-After')) > 0 };
  };
  const quota = await Promise.all(Array.from({ length: RATE_LIMIT_MAX_REQUESTS }, () => view(visitor)));
  check(quota.every(({ status }) => status === 200), 'A visitor within the quota was refused.');
  const over = await view(visitor);
  check(over.status === 429 && over.waits, `A visitor over the quota got ${over.status}${over.waits ? '' : ' without Retry-After'}.`);
  // An image is no page, and says the same.
  const image = await fetch(`${base}/concurso/7/opengraph-image`, { headers: { 'cf-connecting-ip': visitor, cookie: 'lab=1' } });
  check(image.status === 429 && Number(image.headers.get('Retry-After')) > 0, `A social image over the quota got ${image.status}.`);
  const other = await view(stranger);
  check(other.status === 200, `Another visitor got ${other.status}.`);
}

/** The bets asked for are the ones the form shows, also when it was filled before its script came, or by Back. */
async function checkGeneratorSendsWhatItShows(browser: Browser): Promise<void> {
  const context = await browser.newContext({ viewport: VIEWPORTS[0]! });
  try {
    const page = await context.newPage();
    await page.route('**/generator-island*.js', async (route) => {
      await Bun.sleep(1_500);
      await route.continue();
    });
    const send = async (): Promise<string> => {
      const request = page.waitForRequest('**/api/generate-bets');
      await page.getByRole('button', { name: /gerar/i }).first().click();
      return (await request).postData() ?? '';
    };
    const generator = page.waitForResponse('**/generator-island*.js');
    await page.goto(`${base}/dashboard/generator`, { waitUntil: 'domcontentloaded' });
    await page.getByLabel('Valor Personalizado').fill('200');
    await page.getByRole('radio', { name: 'Quentes' }).check();
    await page.getByRole('radio', { name: 'Apenas Simples' }).check();
    await generator;
    await page.waitForTimeout(500);
    const wanted = JSON.stringify({ budget: 200, strategy: 'hot_numbers', mode: 'simple_only' });
    const early = await send();
    check(early === wanted, `Filled before its script: the form sent ${early}.`);
    await page.goto(`${base}/about`);
    await page.goBack({ waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    check(await page.getByRole('radio', { name: 'Quentes' }).isChecked(), 'Back did not restore the form.');
    // The browser restores the choices but not the amount, which React keeps as the field's default.
    const shown = JSON.stringify({ ...JSON.parse(wanted), budget: Number(await page.getByLabel('Valor Personalizado').inputValue()) });
    const restored = await send();
    check(restored === shown, `After Back: the form shows ${shown} and sent ${restored}.`);
  } finally {
    await context.close();
  }
}

/** Without storage the page still follows the system's dark mode. */
async function checkBlockedStorage(browser: Browser): Promise<void> {
  const context = await browser.newContext({ colorScheme: 'dark' });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });
    });
    await page.goto(`${base}/about`);
    check(await page.evaluate(() => document.documentElement.classList.contains('dark')), 'Blocked storage turns dark mode off.');
  } finally {
    await context.close();
  }
}

const server = Bun.spawn(['node', 'node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', '--mode', 'staging'], {
  stdout: 'ignore', stderr: 'inherit',
  // A throwaway value: the build refuses to answer without one.
  env: { ...process.env, IP_HASH_SECRET: 'local-page-lab-only-0123456789abcdef', CLOUDFLARE_INCLUDE_PROCESS_ENV: 'true' },
});
const results: PageResult[] = [];
const siteErrors: string[] = [];
try {
  for (let attempt = 0; ; attempt++) {
    if (await fetch(`${base}/about`).then((response) => response.ok, () => false)) break;
    if (attempt > 60) throw new Error('The preview server did not start.');
    await Bun.sleep(500);
  }
  const draws = async (): Promise<number> => {
    const health = await (await fetch(`${base}/api/health`)).json() as { database: { totalDraws: number } };
    return health.database.totalDraws;
  };
  const health = await (await fetch(`${base}/api/health`)).json() as { scheduler?: { enabled: boolean } };
  if (health.scheduler?.enabled !== false) throw new Error('This is not the staging build: run `bun run build:cloudflare` first.');
  const drawsBefore = await draws();
  // Without this, Linux rounds every letter to whole pixels and CI measures other widths.
  const browser = await chromium.launch({ args: ['--font-render-hinting=none'] });
  const queue = paths.flatMap((route) => VIEWPORTS.map((viewport) => ({ route, viewport })));
  await Promise.all(Array.from({ length: JOBS }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) results.push(await measure(browser, job.route, job.viewport));
  }));
  for (const siteCheck of [checkGeneratorSendsWhatItShows, checkBlockedStorage, checkVisitorQuota]) {
    await siteCheck(browser).catch((error: Error) => { siteErrors.push(error.message); });
  }
  await browser.close();
  const drawsAfter = await draws();
  if (drawsBefore !== drawsAfter) throw new Error(`The data changed during the run: ${drawsBefore} to ${drawsAfter} draws.`);
  console.log(`${drawsAfter} draws`);
} finally {
  server.kill();
  await server.exited;
}

const isUnexpected = (shift: Shift): boolean => !shift.afterInput || !MOVES_ON_PURPOSE.test(shift.phase);
const kb = (value = 0): string => (value / 1000).toFixed(1).padStart(6);
results.sort((a, b) => paths.indexOf(a.path) - paths.indexOf(b.path) || a.width - b.width);
console.log('path                      width  req  total   html     js    css   font    LCP    CLS');
for (const row of results) {
  const cls = row.shifts.filter(isUnexpected).reduce((sum, shift) => sum + shift.value, 0);
  console.log(row.path.padEnd(24), String(row.width).padStart(6), String(row.requests).padStart(4), kb(row.total), kb(row.bytes['document']),
    kb(row.bytes['script']), kb(row.bytes['stylesheet']), kb(row.bytes['font']), String(row.lcpMs).padStart(6),
    cls.toFixed(4).padStart(7), row.errors.length ? `${row.errors.length} error(s)` : '');
}
let failed = siteErrors.length > 0;
for (const error of siteErrors) console.log(`error: ${error}`);
for (const row of results) {
  for (const shift of row.shifts.filter(isUnexpected)) {
    failed = true;
    console.log(`shift ${row.path} ${row.width} [${shift.phase}] ${shift.value.toFixed(4)} ${shift.moved.slice(0, 3).join(' | ')}`);
  }
  for (const error of new Set(row.errors)) {
    failed = true;
    console.log(`error ${row.path} ${row.width}: ${error}`);
  }
}
const out = stringArg('--out', '.scratch/lab.json');
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(results, null, 1));
process.exit(failed ? 1 : 0);
