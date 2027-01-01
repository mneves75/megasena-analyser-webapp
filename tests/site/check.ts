/**
 * Looks at the production build the way visitors get it: from workerd, in Chrome, over a slow
 * connection with no cache, on a phone and on a desktop. Then it uses the site as they do.
 *
 *   bun run build:cloudflare:production && bun run test:site
 */
import { afterAll, expect, test } from 'bun:test';
import axe from 'axe-core';
import { chromium, type BrowserContextOptions, type Page } from 'playwright';
import { verify } from '../../scripts/verify-live';
import { draws } from '../../src/archive';
import { PAGES } from '../pages';
import { configuration, serve } from './serve';

/** Every page is seen in both sizes and in both sets of colours, but not in all four pairs. */
const DEVICES = {
  phone: { viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, colorScheme: 'light' },
  desktop: { viewport: { width: 1440, height: 900 }, colorScheme: 'dark' },
} satisfies Record<string, BrowserContextOptions>;
type Device = keyof typeof DEVICES;
const BOTH: Device[] = ['phone', 'desktop'];

/** 1.6 Mbps with 150 ms to answer, what Lighthouse calls slow 4G. */
const SLOW = { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 94_000 };
/** What a new connection carries in one go is about 14 KB. */
const LARGEST_PAGE = 10_000;
const NO_PAGE = '/nada';

const server = serve();
const base = (await server.ready).href.slice(0, -1);
const browser = await chromium.launch({ channel: 'chrome', ignoreDefaultArgs: ['--hide-scrollbars'] });
afterAll(() => Promise.all([browser.close(), server.dispose()]));

/** What a page saw of itself. */
interface Seen { shifts: string[]; paper: string; copied: string }
declare global {
  interface Window { seen: Seen; axe: typeof axe; resolveCopy: (index: number) => Promise<void> }
}
interface LayoutShift extends PerformanceEntry {
  value: number;
  sources: { node: Node | null; previousRect: DOMRect; currentRect: DOMRect }[];
}

/** Runs in every page before anything else. */
function watch(device: Device): void {
  // On most computers a scrollbar takes room from the page.
  const scrollbar = new CSSStyleSheet();
  scrollbar.replaceSync('::-webkit-scrollbar { width: 15px }');
  if (device === 'desktop') document.adoptedStyleSheets = [scrollbar];
  const seen: Seen = { shifts: [], paper: '', copied: '' };
  Object.assign(window, { seen });
  const name = (node: Node | null) => {
    const element = node instanceof Element ? node : node?.parentElement;
    return element ? `${element.tagName.toLowerCase()} "${element.textContent.trim().slice(0, 30)}"` : 'something removed';
  };
  new PerformanceObserver((list) => {
    for (const { value, sources } of list.getEntries().filter((entry): entry is LayoutShift => entry.entryType === 'layout-shift')) {
      // A text on the right side grows to the left when a packet ended inside it. Then the box is where it was.
      if (sources.length > 0 && sources.every(({ previousRect, currentRect }) => JSON.stringify(previousRect) === JSON.stringify(currentRect))) continue;
      seen.shifts.push(`${value.toFixed(4)} ${sources.map(({ node }) => name(node)).join(', ')}`);
    }
  }).observe({ type: 'layout-shift', buffered: true });
  const firstFrame = () => {
    if (document.body) seen.paper = getComputedStyle(document.body).backgroundColor;
    else requestAnimationFrame(firstFrame);
  };
  requestAnimationFrame(firstFrame);
  // Tests leave the clipboard of whoever runs them alone.
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { seen.copied = text; } } });
}

/** What moved since this was last asked. */
const shifts = (page: Page) => page.evaluate(async () => {
  for (let frame = 0; frame < 2; frame++) await new Promise(requestAnimationFrame);
  return window.seen.shifts.splice(0);
});

/** A new visitor. `trouble` is all that went wrong until it is asked for: errors, requests to other sites, and things that moved. */
async function arrive(device: Device, { slow = false, ...options }: BrowserContextOptions & { slow?: boolean } = {}) {
  const context = await browser.newContext({ ...DEVICES[device], locale: 'pt-BR', reducedMotion: 'reduce', ...options });
  // Just under the limit of a test, to have it say what did not happen.
  context.setDefaultTimeout(50_000);
  await context.addInitScript(watch, device);
  const page = await context.newPage();
  const complaints: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && message.location().url !== base + NO_PAGE) complaints.push(message.text());
  });
  page.on('pageerror', (error) => complaints.push(error.message));
  page.on('request', (request) => {
    if (!request.url().startsWith(base)) complaints.push(`asks for ${request.url()}`);
  });
  if (slow) {
    const network = await context.newCDPSession(page);
    await network.send('Network.enable');
    await network.send('Network.setCacheDisabled', { cacheDisabled: true });
    await network.send('Network.emulateNetworkConditions', SLOW);
  }
  const trouble = async () => [...complaints.splice(0), ...await shifts(page)];
  return { page, trouble, [Symbol.asyncDispose]: () => context.close() };
}

async function visit(device: Device, path: string, options?: BrowserContextOptions) {
  const visitor = await arrive(device, options);
  await visitor.page.goto(base + path);
  return visitor;
}

/** Who has looked at a page and can look at another. A new browser page takes longer than the look itself. */
const looking: Record<Device, Awaited<ReturnType<typeof arrive>>[]> = { phone: [], desktop: [] };

/** What automated accessibility rules find: contrast, names, roles, target sizes and more. */
async function inaccessible(page: Page): Promise<string[]> {
  await page.evaluate(axe.source);
  return page.evaluate(async () => {
    const { violations } = await window.axe.run(document, {
      runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'], resultTypes: ['violations'],
    });
    return violations.map(({ id, nodes }) => `${id}: ${nodes.slice(0, 3).map(({ target, any }) => `${target.join(' ')} ${any[0]?.message ?? ''}`).join(' | ')}`);
  });
}

/** The font only has the characters the headings needed when it was cut (scripts/font.py). One it lacks looks as if the font were not there. */
const lettersMissing = (page: Page) => page.evaluate(async () => {
  document.fonts.add(await new FontFace('Cut', 'url(/fonts/archivo-1.woff2)', { weight: '600' }).load());
  const pen = document.createElement('canvas').getContext('2d')!;
  const width = (letter: string, family: string) => {
    pen.font = `600 100px ${family}`;
    return pen.measureText(letter).width;
  };
  const display = [...document.querySelectorAll('body *')].filter((element) => getComputedStyle(element).fontFamily.startsWith('Archivo'));
  const letters = new Set(display.flatMap((element) => [...element.childNodes].flatMap((node) => (node instanceof Text ? node.data.split('') : []))));
  return [...letters].filter((letter) => letter.trim() && width(letter, 'Cut, monospace') === width(letter, 'monospace')).join('');
});

/**
 * A browser paints a page while it arrives, cut wherever a packet ended. This takes the finished page
 * apart from its end, and names what was not yet where the whole page has it. Words inside a line are left
 * out, as their paragraph may still wrap. The generator's tool shows up whole, once its script is there.
 */
const movesWhileArriving = (page: Page) => page.evaluate(() => {
  const place = (element: Element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    return { left, top, visible: width > 1 && height > 1 };
  };
  const whole = [...document.body.querySelectorAll('*')]
    .filter((element) => getComputedStyle(element).display !== 'inline')
    .map((element) => ({ element, ...place(element), name: `${element.tagName.toLowerCase()} "${element.textContent.trim().slice(0, 30)}"` }));
  const moved = new Map<string, number>();
  const compare = () => {
    for (const { element, left, top, visible, name } of whole) {
      if (!visible || !element.isConnected) continue;
      const then = place(element);
      const distance = Math.max(Math.abs(then.left - left), Math.abs(then.top - top));
      if (then.visible && distance > 1) moved.set(name, Math.max(distance, moved.get(name) ?? 0));
    }
  };
  const tool = document.getElementById('tool');
  const every = Math.ceil(whole.length / 60);
  let ends = 0;
  const takeApart = (parent: Element) => {
    if (ends++ % every === 0) compare();
    for (const node of [...parent.childNodes].toReversed()) {
      if (node instanceof Element && node !== tool) takeApart(node);
      node.remove();
      if (tool && parent === tool.parentElement && node instanceof HTMLScriptElement) {
        tool.hidden = true;
        compare();
      }
    }
  };
  takeApart(document.body);
  return [...moved].map(([name, distance]) => `${name} by ${Math.round(distance)}px`);
});

/**
 * What does not fit: boxes past the edge of the screen, and words that leave their block. What scrolls
 * in its own place may do both. All has to fit in a wide font, too: some systems have one, and it stands
 * in for ours when that comes too late.
 */
const spills = (page: Page) => page.evaluate(() => {
  const nearest = (element: Element, is: (style: CSSStyleDeclaration) => boolean): Element | null =>
    is(getComputedStyle(element)) ? element : element.parentElement && nearest(element.parentElement, is);
  /** The page itself always counts as one that scrolls. */
  const scrolls = (element: Element) => nearest(element, ({ overflowX }) => overflowX === 'auto')?.matches('body *');
  const words = document.createRange();
  const leaves = (element: Element) => {
    if (!element.checkVisibility() || element.closest('caption, svg, select') || scrolls(element)) return false;
    const block = nearest(element, ({ display }) => display !== 'inline')!.getBoundingClientRect();
    return block.right > document.documentElement.clientWidth + 1 || [...element.childNodes].some((node) => {
      if (!(node instanceof Text) || !node.data.trim()) return false;
      words.selectNode(node);
      const { left, right } = words.getBoundingClientRect();
      return left < block.left - 1 || right > block.right + 1;
    });
  };
  const { style } = document.body;
  const found = ['', 'Verdana'].flatMap((font) => {
    style.fontFamily = font;
    style.setProperty('--display', font);
    return [...document.body.querySelectorAll('*')].filter(leaves).map((element) => `${element.tagName.toLowerCase()} "${element.textContent.trim().slice(0, 30)}" ${font}`.trim());
  });
  style.cssText = '';
  return found;
});

/** Headings that never show, because nothing follows them (src/styles.css). */
const hiddenHeadings = (page: Page) => page.evaluate(() => [...document.querySelectorAll('h1, h2, h3')]
  .filter((heading) => getComputedStyle(heading).visibility === 'hidden').map((heading) => heading.textContent));

test.concurrent.each([...PAGES, NO_PAGE].flatMap((path) => BOTH.map((device) => [path, device] as const)))('%s holds still, fits and reads well on a %s', async (path, device) => {
  const visitor = looking[device].pop() ?? await arrive(device, { slow: true });
  const { page, trouble } = visitor;
  await page.goto(base + path);
  expect(await trouble()).toEqual([]);
  expect(await inaccessible(page)).toEqual([]);
  expect(await hiddenHeadings(page)).toEqual([]);
  expect(await spills(page)).toEqual([]);
  if (device === 'phone') {
    expect(await lettersMissing(page)).toBe('');
    // The smallest phone, and a common one with its text twice as large: all is measured in text.
    for (const size of [320, 195]) {
      await page.setViewportSize({ width: size, height: 640 });
      expect([size, await spills(page)]).toEqual([size, []]);
    }
    await page.setViewportSize(DEVICES.phone.viewport);
  }
  expect(await movesWhileArriving(page)).toEqual([]);
  looking[device].push(visitor);
});

test.concurrent.each(BOTH)('on a %s, a heading stays where it is when a packet ended inside it', async (device) => {
  const painted = Promise.withResolvers<void>();
  using halting = Bun.serve({
    port: 0,
    fetch: async ({ url }) => {
      const answer = await fetch(base + new URL(url).pathname);
      if (!answer.headers.get('Content-Type')!.startsWith('text/html')) return answer;
      const page = await answer.text();
      const start = page.indexOf('<h1>');
      // With this much of it there, the heading would break into other lines, in our font and in the one that stands in.
      const cut = Math.round(start + (page.indexOf('</h1>') - start) * 0.6);
      return new Response(new ReadableStream({
        async start(controller) {
          controller.enqueue(page.slice(0, cut));
          await painted.promise;
          controller.enqueue(page.slice(cut));
          controller.close();
        },
      }), { headers: { 'Content-Type': 'text/html' } });
    },
  });
  await using visitor = await arrive(device);
  await visitor.page.goto(new URL('/concurso/3099', halting.url).href, { waitUntil: 'commit' });
  await visitor.page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length > 0);
  await shifts(visitor.page);
  painted.resolve();
  await visitor.page.waitForLoadState();
  expect(await shifts(visitor.page)).toEqual([]);
});

test.concurrent('every page is one small answer', async () => {
  const sizes = await Promise.all(PAGES.map(async (path) => {
    const answer = await fetch(base + path, { headers: { 'Accept-Encoding': 'br' }, decompress: false });
    return [path, (await answer.arrayBuffer()).byteLength] as const;
  }));
  console.log(sizes.map(([path, bytes]) => `${path.padEnd(24)}${String(bytes).padStart(6)} bytes`).join('\n'));
  expect(sizes.filter(([, bytes]) => bytes > LARGEST_PAGE)).toEqual([]);
});

test('Cloudflare is told to record failures and no visit, as the privacy policy says', () => {
  expect(configuration().observability).toEqual({ redactQueryString: true, logs: { enabled: true, invocationLogs: false } });
});

test.concurrent('the check of a release passes here, and notices a script added on the way', async () => {
  expect(await verify(base)).toEqual([]);
  using meddler = Bun.serve({
    port: 0,
    fetch: async ({ url }) => {
      const { pathname } = new URL(url);
      const answer = await fetch(base + pathname);
      const headers = new Headers({ 'Content-Security-Policy': answer.headers.get('Content-Security-Policy')!, 'Cache-Control': 'no-cache' });
      return new Response((await answer.text()).replace('</body>', '<script src="/beacon.js"></script></body>'), { headers });
    },
  });
  const found = await verify(meddler.url.href);
  expect(found.pop()).toContain('public/_headers');
  expect(found).toEqual([
    'A página tem código que não é do site.',
    'Cache-Control deixa a Cloudflare alterar a página.',
    'Uma segunda visita baixa a página de novo.',
    'A página não chega comprimida.',
    '/glass-boot.js não chega como script com nosniff.',
  ]);
});

test.concurrent('the pictures for messages and home screens are there, in their sizes', async () => {
  await using visitor = await visit('desktop', '/');
  const sizes = await visitor.page.evaluate((addresses) => Promise.all(addresses.map(async (address) => {
    const picture = new Image();
    picture.src = address;
    await picture.decode();
    return `${picture.naturalWidth}x${picture.naturalHeight}`;
  })), ['/concurso/1/opengraph-image', `/concurso/${draws.length}/opengraph-image`, '/og-default.png', '/icon.png', '/apple-icon.png']);
  expect(sizes).toEqual(['1200x630', '1200x630', '1200x630', '32x32', '180x180']);
});

const paper = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
/** The colour asked of the browser's own bars. */
const bars = (page: Page) => page.evaluate(() => {
  const asked = [...document.querySelectorAll<HTMLMetaElement>('[name=theme-color]')].find(({ media }) => matchMedia(media).matches)!;
  asked.style.color = asked.content;
  return getComputedStyle(asked).color;
});
const LIGHT = 'rgb(250, 251, 252)';
const DARK = 'rgb(14, 19, 22)';

test.concurrent('the colours a visitor picks are there from the first frame of the next page, and in other tabs', async () => {
  await using visitor = await visit('phone', '/');
  const { page, trouble } = visitor;
  expect([await paper(page), await bars(page)]).toEqual([LIGHT, LIGHT]);
  await page.getByRole('button', { name: 'Alternar tema' }).click();
  expect(await paper(page)).toBe(DARK);
  expect(await trouble()).toEqual([]);

  const other = await page.context().newPage();
  await other.goto(`${base}/numeros`);
  expect(await other.evaluate(() => window.seen.paper)).toBe(DARK);
  await other.getByRole('button', { name: 'Alternar tema' }).click();
  expect(await paper(other)).toBe(LIGHT);
  await page.waitForFunction((colour) => getComputedStyle(document.body).backgroundColor === colour, LIGHT);

  // A message can arrive after a newer choice: what is kept counts (specs/theme.tla.ts).
  await page.evaluate(() => dispatchEvent(new StorageEvent('storage', { key: 'megasena-theme', newValue: 'dark' })));
  expect(await paper(page)).toBe(LIGHT);

  // Back at the colours of the system there is no choice left to keep, and the page follows the system again.
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await paper(page)).toBe(DARK);
});

test.concurrent('the colours follow the system until one is picked, even with storage turned off', async () => {
  await using visitor = await visit('phone', NO_PAGE, { colorScheme: 'dark' });
  const { page, trouble } = visitor;
  expect([await paper(page), await bars(page)]).toEqual([DARK, DARK]);
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get: () => { throw new DOMException('denied', 'SecurityError'); } }));
  await page.goto(`${base}/`);
  await page.getByRole('button', { name: 'Alternar tema' }).click();
  expect(await paper(page)).toBe(LIGHT);
  expect(await trouble()).toEqual([]);
});

test.concurrent('the phone menu opens over the page and closes every way it should', async () => {
  await using visitor = await visit('phone', '/numeros');
  const { page, trouble } = visitor;
  const menu = page.locator('#menu');
  const button = page.getByRole('button', { name: 'Menu' });
  const focused = () => page.evaluate(() => document.activeElement?.textContent || document.activeElement?.id);

  await button.click();
  expect(await menu.isVisible()).toBe(true);
  expect(await inaccessible(page)).toEqual([]);
  await page.keyboard.press('Escape');
  expect(await menu.isVisible()).toBe(false);
  expect(await focused()).toBe('Menu');

  await page.keyboard.press('Enter');
  for (const name of await menu.getByRole('link').allTextContents()) {
    await page.keyboard.press('Tab');
    expect(await focused()).toBe(name);
  }
  expect(await menu.isVisible()).toBe(true);
  await page.keyboard.press('Tab');
  expect(await focused()).toBe('theme');
  expect(await menu.isVisible()).toBe(false);

  await button.click();
  await page.touchscreen.tap(180, 700);
  expect(await menu.isVisible()).toBe(false);
  // The browser shows a page again as it was left, so the menu closes on leaving.
  await button.click();
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  expect(await menu.isVisible()).toBe(false);
  expect(await trouble()).toEqual([]);

  // Turned on its side, a tablet has room for the links in the header, and nothing may stay open over the page.
  await button.click();
  await page.setViewportSize(DEVICES.desktop.viewport);
  await page.getByRole('button', { name: 'Alternar tema' }).click();
  expect(await paper(page)).toBe(DARK);
  await page.setViewportSize(DEVICES.phone.viewport);

  await button.click();
  await menu.getByRole('link', { name: 'Resultados' }).click();
  await page.waitForURL('**/resultados');
});

test.concurrent('the first Tab offers to skip the header', async () => {
  await using visitor = await visit('desktop', '/numeros/10');
  const { page } = visitor;
  await page.keyboard.press('Tab');
  const link = page.getByRole('link', { name: 'Pular para o conteúdo' });
  expect(await link.evaluate((element) => element === document.activeElement && element.getBoundingClientRect().top >= 0)).toBe(true);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.querySelector('main')!.contains(document.activeElement))).toBe(true);
});

test.concurrent.each(BOTH)('a link to a section shows its heading below the bar on a %s', async (device) => {
  await using visitor = await visit(device, '/dashboard/statistics');
  const { page, trouble } = visitor;
  for (const link of await page.locator('.sections a').all()) {
    await link.click();
    const { bar, heading, screen } = await page.evaluate(() => ({
      bar: document.querySelector('.sections')!.getBoundingClientRect().bottom,
      heading: document.querySelector(`${location.hash} h2`)!.getBoundingClientRect(),
      screen: innerHeight,
    }));
    expect(heading.top).toBeGreaterThanOrEqual(bar);
    expect(heading.bottom).toBeLessThan(screen);
  }
  expect(await trouble()).toEqual([]);
});

test.concurrent('a question opens and closes where it is', async () => {
  await using visitor = await visit('phone', '/');
  const { page } = visitor;
  for (const question of await page.locator('details').all()) {
    const summary = question.locator('summary');
    await summary.scrollIntoViewIfNeeded();
    const before = await summary.boundingBox();
    await summary.click();
    expect(await question.locator('p').isVisible()).toBe(true);
    expect(await summary.boundingBox()).toEqual(before);
    await summary.click();
    expect(await question.locator('p').isVisible()).toBe(false);
  }
});

/** What the generator shows, as numbers. */
const shown = (page: Page) => page.evaluate(() => {
  const texts = (selector: string) => [...document.querySelectorAll(`#tool ${selector}`)].map(({ textContent }) => textContent);
  const cents = (text: string) => Number(text.replaceAll(/\D/g, ''));
  const [count, cost, left, covered] = texts('dd');
  return {
    bets: texts('.six').map((bet) => bet.split(' ').map(Number)),
    costs: texts('li small').map((text) => cents(/R\$\s[\d.,]+/.exec(text)![0])),
    count: count!.match(/\d+/g)!.map(Number).reduce((sum, value) => sum + value),
    cost: cents(cost!),
    left: cents(left!),
    covered,
    struck: [...document.querySelectorAll('#tool .field li')].flatMap((cell, index) => (cell.classList.contains('struck') ? [index + 1] : [])),
  };
});

/** The figures that are wider or narrower than others with as many digits: what follows them would move when they change. */
const uneven = (page: Page) => page.evaluate(() => {
  const words = document.createRange();
  const width = (element: Element) => {
    words.selectNodeContents(element);
    return Math.round(words.getBoundingClientRect().width * 10);
  };
  const alike = Map.groupBy(document.querySelectorAll('#tool :is(.six, dd, small)'), ({ textContent }) => textContent.replaceAll(/\d/g, '0'));
  return [...alike].filter(([, elements]) => new Set(elements.map(width)).size > 1).map(([pattern]) => pattern);
});

/** Where the form and the summary beside it stand on the page. The figures in it line up on their right. */
const places = (page: Page) => page.evaluate(() => [...document.querySelectorAll('#tool .pair :not(option)')].map((element) => {
  const { left, right, top, bottom } = element.getBoundingClientRect();
  return [element.tagName, ...[element.matches('dt') ? left : right, top + scrollY, bottom + scrollY].map(Math.round)].join(' ');
}));

test.concurrent.each(BOTH)('the generator answers every form with bets that add up, and nothing a finger is on moves, on a %s', async (device) => {
  await using visitor = await visit(device, '/dashboard/generator');
  const { page } = visitor;
  const budget = page.getByLabel('Orçamento em reais');
  const still = await places(page);

  const check = async (cents: number) => {
    const { bets, costs, count, cost, left, covered, struck } = await shown(page);
    expect(cost + left).toBe(cents);
    expect(costs.reduce((sum, value) => sum + value)).toBe(cost);
    expect(count).toBe(bets.length);
    expect([...new Set(bets.flat())].toSorted((a, b) => a - b)).toEqual(struck);
    expect(covered).toBe(`${struck.length} de 60`);
    expect(await places(page)).toEqual(still);
    expect(await uneven(page)).toEqual([]);
    return bets;
  };

  await check(5000);
  await budget.click();
  await page.waitForFunction(() => document.querySelector<HTMLInputElement>('input:focus')?.selectionStart === 0);
  await page.keyboard.type('70');
  await check(7000);
  for (const preset of await page.getByRole('group', { name: 'Valores rápidos' }).getByRole('button').all()) {
    await preset.click();
    const reais = Number(await preset.getAttribute('value'));
    expect(await budget.inputValue()).toBe(`${reais},00`);
    await check(reais * 100);
  }

  const before = await check(50_000);
  await page.getByRole('button', { name: 'Gerar outras apostas' }).click();
  expect(await check(50_000)).not.toEqual(before);
  await budget.press('Enter');
  await check(50_000);
  expect(page.url()).toEndWith('/dashboard/generator');

  for (const list of await page.getByRole('combobox').all()) {
    for (const value of await list.locator('option').evaluateAll((options: HTMLOptionElement[]) => options.map((option) => option.value))) {
      await list.selectOption(value);
      await check(50_000);
    }
  }
});

test.concurrent('an amount outside the limits is explained and changes nothing', async () => {
  await using visitor = await visit('phone', '/dashboard/generator');
  const { page, trouble } = visitor;
  const budget = page.getByLabel('Orçamento em reais');
  const before = await shown(page);
  const still = await places(page);
  for (const text of ['', 'abc', '5', '5,99', '-50', '20.000,01', '1e3', '50,001']) {
    await budget.fill(text);
    await page.getByRole('button', { name: 'Gerar outras apostas' }).click();
    expect(await budget.evaluate((input: HTMLInputElement) => input.validationMessage)).toMatch(/^Informe um valor\. De R\$\s6,00 a R\$\s20\.000,00\.$/);
    expect(await shown(page)).toEqual(before);
    expect(await places(page)).toEqual(still);
  }
  expect(await inaccessible(page)).toEqual([]);

  // Nobody is corrected in the middle of typing 100.
  const looks = () => budget.evaluate((input) => [getComputedStyle(input).borderColor, getComputedStyle(document.querySelector('form small')!).color]);
  await budget.fill('10');
  const calm = await looks();
  await budget.fill('1');
  expect(await looks()).toEqual(calm);
  await budget.blur();
  expect(await looks()).not.toEqual(calm);

  // Each way to divide the budget has limits of its own.
  await budget.fill('30');
  await page.getByLabel('Divisão do orçamento').selectOption('multiple');
  expect(await page.locator('form small').textContent()).toStartWith('De R$\u00a042,00');
  expect(await budget.evaluate((input: HTMLInputElement) => input.checkValidity())).toBe(false);
  // It makes two hundred bets at most, and more money would only be left over.
  await page.getByLabel('Divisão do orçamento').selectOption('simple');
  expect(await page.locator('form small').textContent()).toEndWith('a R$\u00a01.200,00.');
  expect(await trouble()).toEqual([]);
});

test.concurrent('bets can be copied, one or all', async () => {
  await using visitor = await visit('phone', '/dashboard/generator');
  const { page } = visitor;
  const copied = () => page.evaluate(() => window.seen.copied);
  // Only `runFor` moves this clock, however slow the machine is.
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(60_000);
  const bets = await page.locator('.bets .six').allTextContents();
  const all = page.locator('[data-copy="Copiar todas"]');
  const wide = (await all.boundingBox())!.width;
  /** What a screen reader is told. */
  const said = () => page.locator('output').textContent();

  await all.click();
  expect(await copied()).toBe(bets.join('\n'));
  expect(await all.textContent()).toBe('Copiado');
  expect(await said()).toBe('Copiado');
  expect((await all.boundingBox())!.width).toBe(wide);
  // A second press is answered for as long as the first.
  await page.clock.runFor(1500);
  await all.click();
  await page.clock.runFor(1500);
  expect(await all.textContent()).toBe('Copiado');
  await page.clock.runFor(500);
  expect(await all.textContent()).toBe('Copiar todas');
  expect(await said()).toBe('');

  // The answer is about the bets that were copied, and not about the ones that took their place.
  await all.click();
  await page.getByRole('button', { name: 'Gerar outras apostas' }).click();
  expect([await all.textContent(), await said()]).toEqual(['Copiar todas', '']);
  const others = await page.locator('.bets .six').allTextContents();

  const one = page.locator('.bets button').last();
  await all.click();
  await one.click();
  expect(await copied()).toBe(others.at(-1)!);
  expect([await all.textContent(), await one.textContent()]).toEqual(['Copiar todas', 'Copiado']);

  // Slow clipboard writes must never mark new bets or clobber a newer copy.
  await page.clock.runFor(2000);
  await page.evaluate(() => {
    const pending: (() => void)[] = [];
    Object.assign(window, { resolveCopy: async (index: number) => { pending[index]?.(); await Promise.resolve(); await Promise.resolve(); } });
    Object.defineProperty(navigator.clipboard, 'writeText', {
      configurable: true,
      value: () => new Promise<void>((resolve) => { pending.push(resolve); }),
    });
  });
  await all.click();
  await page.getByRole('button', { name: 'Gerar outras apostas' }).click();
  await page.evaluate(() => window.resolveCopy(0));
  expect([await all.textContent(), await said()]).toEqual(['Copiar todas', '']);

  const fresh = page.locator('.bets button').last();
  await fresh.click();
  await all.click();
  await page.evaluate(() => window.resolveCopy(2));
  expect([await all.textContent(), await fresh.textContent()]).toEqual(['Copiado', 'Copiar']);
  await page.evaluate(() => window.resolveCopy(1));
  expect([await all.textContent(), await fresh.textContent()]).toEqual(['Copiado', 'Copiar']);

  // Existing feedback must still expire on its timer while a newer write remains pending.
  await page.clock.runFor(2000);
  await all.click();
  await page.evaluate(() => window.resolveCopy(3));
  expect(await all.textContent()).toBe('Copiado');
  await fresh.click();
  await page.clock.runFor(2000);
  expect([await all.textContent(), await said()]).toEqual(['Copiar todas', '']);
  await page.evaluate(() => window.resolveCopy(4));
  expect([await fresh.textContent(), await all.textContent()]).toEqual(['Copiado', 'Copiar todas']);

  await page.evaluate(() => Object.defineProperty(navigator.clipboard, 'writeText', { value: () => Promise.reject(new Error('denied')) }));
  await all.click();
  expect(await all.textContent()).toBe('Não copiado');
});

test.concurrent('without JavaScript the generator says so, and everything else still reads', async () => {
  await using visitor = await visit('phone', '/dashboard/generator', { javaScriptEnabled: false });
  const { page } = visitor;
  expect(await page.locator('noscript p').isVisible()).toBe(true);
  expect(await page.locator('#tool').isVisible()).toBe(false);
  await page.goto(`${base}/concurso/${draws.length}`);
  await page.getByRole('button', { name: 'Menu' }).click();
  expect(await page.locator('#menu').isVisible()).toBe(true);
});
