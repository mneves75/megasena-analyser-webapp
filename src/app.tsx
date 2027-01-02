/** Every address of the site. Each answer is built from the archive when it is asked for; nothing is stored. */
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { api, fail, integer, matchesTag, notModified, type ApiEnv } from './api';
import { draws, megaDaVirada, years } from './archive';
import { primaryDomain, redirectDomains } from './domains.json';
import { Document, ORIGIN, SPECULATION, type Inline, type Page } from './page';
import { aboutPage } from './pages/about';
import { contestPage } from './pages/contest';
import { dashboardPage } from './pages/dashboard';
import { failurePage, notFoundPage } from './pages/errors';
import { generatorPage } from './pages/generator';
import { homePage } from './pages/home';
import { numberPage } from './pages/number';
import { numbersPage } from './pages/numbers';
import { privacyPage, rightsPage } from './pages/privacy';
import { resultsPage } from './pages/results';
import { statisticsPage } from './pages/statistics';
import { termsPage } from './pages/terms';
import { viradaPage } from './pages/virada';
import { yearPage } from './pages/year';
import { llmsText, sitemapXml } from './text';

export interface AppEnv {
  Bindings: ApiEnv['Bindings'] & {
    ASSETS: { fetch(request: Request): Promise<Response> };
    /** New on every build, so it is the version of everything the site answers. Empty while developing. */
    BUILD_ID: string;
    DEPLOYMENT_STAGE: string;
  };
  Variables: {
    hostname: string;
  };
}

/** Addresses of earlier versions that other sites may still hold. */
const MOVED = new Map([
  ['/opengraph-image', '/og-default.png'],
  ['/twitter-image', '/og-default.png'],
  ['/icon', '/icon.png'],
  ['/apple-icon', '/apple-icon.png'],
]);

/**
 * One address for each page: lower case, no empty parts, no leading zeros. It goes part by part:
 * a single expression over the whole address could take seconds on one made to be slow.
 */
const tidy = (path: string) => `/${path.toLowerCase().split('/').filter(Boolean)
  .map((part) => (/^\d+$/.test(part) ? part.replace(/^0+(?=\d)/, '') : part)).join('/')}`;

const isProduction = (c: Context<AppEnv>) => c.env.DEPLOYMENT_STAGE === 'production';
const ANALYTICS_HOSTS = new Set([primaryDomain, ...redirectDomains, 'bolao.megasena-analyzer.com.br']);

function redirect(c: Context, path: string, origin = c.req.url) {
  const target = new URL(origin);
  // The path goes in by itself, so one like //host cannot change where this leads.
  target.pathname = path;
  target.search = new URL(c.req.url).search;
  return c.redirect(target.href, 301);
}

/** Not with `node:crypto`, whose loading would add to every start of the Worker. */
const hash = async (code: string) =>
  `'sha256-${new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))).toBase64()}'`;

/** Only this build's own scripts and styles run, each known by its hash. */
const pagePolicy = async ({ early, script, generator, styles }: Inline) => [
  "default-src 'none'",
  `script-src 'self' ${(await Promise.all([early, script, generator, SPECULATION].map(hash))).join(' ')}`,
  `style-src ${await hash(styles)}`,
  "connect-src 'self'",
  "font-src 'self'",
  "img-src 'self'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
  "require-trusted-types-for 'script'",
  "trusted-types 'none'",
].join('; ');

/** One host, and reading only. */
const admit: MiddlewareHandler<AppEnv> = async (c, next) => {
  const { hostname, pathname } = new URL(c.req.url);
  c.set('hostname', hostname);
  if (isProduction(c) && redirectDomains.includes(hostname)) return redirect(c, pathname, `https://${primaryDomain}`);
  if (c.req.method === 'GET' || c.req.method === 'HEAD') return next();
  c.header('Allow', 'GET, HEAD');
  return fail(c, 405, 'Método não permitido.');
};

const protect: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next();
  const { headers } = c.res;
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  headers.set('Permissions-Policy', 'camera=(), geolocation=(), microphone=(), payment=(), usb=()');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  if (!headers.has('Content-Security-Policy')) headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  if (c.req.url.startsWith('https:')) headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  if (!isProduction(c)) headers.set('X-Robots-Tag', 'noindex, nofollow');
};

/**
 * A browser keeps every answer and asks whether it still stands, which it does until the next build.
 * `no-transform` keeps Cloudflare from adding its own scripts to the pages.
 */
const revalidate: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next();
  const { headers, status } = c.res;
  if (!headers.has('Cache-Control')) headers.set('Cache-Control', 'no-cache, no-transform');
  if (!c.env.BUILD_ID || status !== 200 || headers.get('Cache-Control') === 'no-store') return;
  const version = `"${c.env.BUILD_ID}"`;
  // Weak, because the same answer leaves compressed or not. The visitor may send it back either way.
  headers.set('ETag', `W/${version}`);
  if (matchesTag(c.req.header('If-None-Match'), version)) c.res = new Response(null, { status: 304, headers });
};

/** With `no-transform` Cloudflare leaves the compression to us: the runtime does it when an answer names one. */
const compress: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next();
  const { headers } = c.res;
  if (headers.get('Content-Type')?.startsWith('image/')) return;
  headers.set('Vary', 'Accept-Encoding');
  if (!c.res.body) return;
  // Cloudflare rewrites the visitor's own header, and keeps it here.
  const { cf } = c.req.raw as Request & { cf?: { clientAcceptEncoding?: string } };
  const accepted = cf?.clientAcceptEncoding ?? c.req.header('Accept-Encoding');
  const encoding = ['br', 'gzip'].find((name) => accepted?.includes(name));
  if (encoding) headers.set('Content-Encoding', encoding);
};

/** The number in the address, or 0, which no page has. */
const from = (c: Context, name: string) => integer(c.req.param(name) ?? '') ?? 0;

export async function createApp(inline: Inline, analyticsScript = '') {
  const app = new Hono<AppEnv>();
  const policy = await pagePolicy(inline);

  const show = (c: Context<AppEnv>, page: Page | null, status: 200 | 404 | 500 = 200) => {
    if (!page) return c.notFound();
    const analytics = isProduction(c) && ANALYTICS_HOSTS.has(c.get('hostname'));
    c.header('Content-Security-Policy', policy);
    return c.html(<Document page={page} inline={inline} analytics={analytics} />, status);
  };

  /** Short-circuits `304 Not Modified` before rendering HTML once route existence is confirmed. */
  const render = (c: Context<AppEnv>, build: () => Page | null) =>
    notModified(c, 'text/html; charset=UTF-8', undefined, policy) ?? show(c, build());

  app.use(protect, compress, revalidate, admit);
  app.route('/api', api);

  app.get('/', (c) => render(c, () => homePage(draws)));
  app.get('/resultados', (c) => render(c, () => resultsPage(draws)));
  app.get('/resultados/:year', (c) => {
    const year = from(c, 'year');
    if (!years(draws).some((item) => item.year === year)) return c.notFound();
    return render(c, () => yearPage(draws, year));
  });
  app.get('/concurso/:contest', (c) => {
    const contest = from(c, 'contest');
    if (!draws[contest - 1]) return c.notFound();
    return render(c, () => contestPage(draws, contest));
  });
  app.get('/numeros', (c) => render(c, () => numbersPage(draws)));
  app.get('/numeros/:number', (c) => {
    const num = from(c, 'number');
    if (num < 1 || num > 60) return c.notFound();
    return render(c, () => numberPage(draws, num));
  });
  app.get('/mega-da-virada', (c) => {
    if (megaDaVirada(draws).editions.length === 0) return c.notFound();
    return render(c, () => viradaPage(draws));
  });
  app.get('/dashboard', (c) => render(c, () => dashboardPage(draws)));
  app.get('/dashboard/statistics', (c) => render(c, () => statisticsPage(draws)));
  app.get('/dashboard/generator', (c) => render(c, () => generatorPage(draws, inline.generator)));
  app.get('/about', (c) => render(c, aboutPage));
  app.get('/terms', (c) => render(c, termsPage));
  app.get('/privacy', (c) => render(c, privacyPage));
  app.get('/privacy/direitos', (c) => render(c, rightsPage));

  app.get('/concurso/:contest/twitter-image', (c) => redirect(c, `/concurso/${c.req.param('contest')}/opengraph-image`));
  app.get('/concurso/:contest/opengraph-image', async (c) => {
    const draw = draws[from(c, 'contest') - 1];
    if (!draw) return c.notFound();
    const cacheControl = 'public, max-age=604800, no-transform';
    const fresh = notModified(c, 'image/png', cacheControl);
    if (fresh) return fresh;
    const atlas = await c.env.ASSETS.fetch(new Request(new URL('/og-atlas.png', c.req.url)));
    c.header('Cache-Control', cacheControl);
    c.header('Content-Type', 'image/png');
    // Loaded with the first card, because it would make every start of the Worker slower.
    const { contestCard } = await import('./og');
    return c.body(contestCard(new Uint8Array(await atlas.arrayBuffer()), draw));
  });

  app.get('/robots.txt', (c) => notModified(c, 'text/plain; charset=UTF-8') ?? c.text(isProduction(c)
    ? `User-Agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${ORIGIN}/sitemap.xml\n`
    : 'User-Agent: *\nDisallow: /\n'));
  app.get('/glass-boot.js', (c) => {
    if (!analyticsScript) return c.notFound();
    const cacheControl = 'public, max-age=3600, no-transform';
    const fresh = notModified(c, 'application/javascript; charset=utf-8', cacheControl);
    if (fresh) return fresh;
    c.header('Content-Type', 'application/javascript; charset=utf-8');
    c.header('Cache-Control', cacheControl);
    return c.body(analyticsScript);
  });
  app.get('/llms.txt', (c) => notModified(c, 'text/plain; charset=UTF-8') ?? c.text(llmsText(draws)));
  app.get('/sitemap.xml', (c) => {
    const fresh = notModified(c, 'application/xml; charset=utf-8');
    if (fresh) return fresh;
    c.header('Content-Type', 'application/xml; charset=utf-8');
    return c.body(sitemapXml(draws));
  });

  app.notFound((c) => {
    const { pathname } = new URL(c.req.url);
    if (pathname.startsWith('/api/')) return fail(c, 404, 'Não encontrado.');
    const target = MOVED.get(pathname) ?? tidy(pathname);
    return target === pathname ? show(c, notFoundPage(), 404) : redirect(c, target);
  });

  app.onError((error, c) => {
    console.error('request.failed', c.req.path, error);
    return c.req.path.startsWith('/api/') ? fail(c, 500, 'Erro interno. Tente novamente em alguns instantes.') : show(c, failurePage(), 500);
  });

  return app;
}
