/** The public JSON API: the same facts the pages show, read-only. */
import { Hono, type Context } from 'hono';
import {
  archiveIndex, archiveState, drawPage, draws, FIRST_YEAR, megaDaVirada, numberPage, numbersIndex, sitemap, yearPage, years, type Archive,
} from './archive';
import { version } from '../package.json';
import { dashboard, frequencies, isPeriod, patterns, sections, summary, trends } from './stats';

const LAST_YEAR = 2100;
const LAST_CONTEST = 999_999;
const NUMBERS_PATTERN = /^\d+(?:,\d+)*$/;
const NUMBERS_MAX_LENGTH = 180;

const INVALID = 'Parâmetros de consulta inválidos.';
const INVALID_NUMBERS = 'Informe números válidos entre 1 e 60.';

export interface ApiEnv {
  Bindings: {
    /** New on every build, so it is the version of everything the site answers. Empty while developing. */
    BUILD_ID?: string;
    /** When the next cleanup of old records runs; `null` when there is nothing left to clean. */
    nextCleanup?: () => Promise<number | null>;
  };
}

export const fail = (c: Context, status: 400 | 404 | 405 | 500, error: string) => c.json({ success: false, error }, status);

/** RFC 9110 §8.8.3 / §13.1.2 `If-None-Match` matcher: exact entity-tag list or lone `*`, O(n) with no regex backtracking. */
export function matchesTag(header: string | undefined, tag: string): boolean {
  if (!header) return false;
  const text = header.trim();
  if (text === '*') return true;
  let matched = false;
  let i = 0;
  const len = text.length;
  while (i < len) {
    while (i < len && (text.charCodeAt(i) === 32 || text.charCodeAt(i) === 9)) i++;
    if (text.startsWith('W/', i)) i += 2;
    if (text.charCodeAt(i) !== 34) return false;
    const end = text.indexOf('"', i + 1);
    if (end === -1) return false;
    if (text.slice(i, end + 1) === tag) matched = true;
    i = end + 1;
    while (i < len && (text.charCodeAt(i) === 32 || text.charCodeAt(i) === 9)) i++;
    if (i < len) {
      if (text.charCodeAt(i) !== 44) return false;
      i++;
      if (i === len) return false;
    }
  }
  return matched;
}

/** Short-circuits conditional revalidation before heavy body serialization once existence is verified. */
export function notModified(
  c: { env: { BUILD_ID?: string }; req: { header(name: string): string | undefined } },
  contentType: string,
  cacheControl = 'no-cache, no-transform',
  csp?: string,
): Response | null {
  const buildId = c.env.BUILD_ID;
  if (!buildId) return null;
  const tag = `"${buildId}"`;
  if (!matchesTag(c.req.header('If-None-Match'), tag)) return null;
  const headers = new Headers({ 'Content-Type': contentType, 'Cache-Control': cacheControl, ETag: `W/${tag}` });
  if (csp) headers.set('Content-Security-Policy', csp);
  return new Response(null, { status: 304, headers });
}

/** A whole number written the usual way, within bounds; otherwise `null`. */
export function integer(value: string, min = 1, max = Infinity): number | null {
  const parsed = /^[1-9]\d*$/.test(value) ? Number(value) : Number.NaN;
  return parsed >= min && parsed <= max ? parsed : null;
}

/** The facts of the page with this number. */
function readPage(
  c: Context<ApiEnv>,
  wanted: number | null,
  exists: (wanted: number) => boolean,
  facts: (archive: Archive, wanted: number) => object | null,
) {
  if (wanted === null) return fail(c, 400, INVALID);
  if (!exists(wanted)) return fail(c, 404, 'Nenhum sorteio encontrado.');
  return notModified(c, 'application/json') ?? c.json(facts(draws, wanted)!);
}

function readDraws(c: Context<ApiEnv>) {
  const { year, contest, view } = c.req.query();
  if ([year, contest, view].filter((value) => value !== undefined).length > 1) return fail(c, 400, INVALID);
  if (year !== undefined) return readPage(c, integer(year, FIRST_YEAR, LAST_YEAR), (y) => years(draws).some((item) => item.year === y), yearPage);
  if (contest !== undefined) return readPage(c, integer(contest, 1, LAST_CONTEST), (n) => draws[n - 1] !== undefined, drawPage);
  if (view === 'mega-da-virada') return notModified(c, 'application/json') ?? c.json(megaDaVirada(draws));
  return view === undefined ? (notModified(c, 'application/json') ?? c.json(archiveIndex(draws))) : fail(c, 400, INVALID);
}

function readNumbers(c: Context<ApiEnv>) {
  const n = c.req.query('n');
  if (n === undefined) return notModified(c, 'application/json') ?? c.json(numbersIndex(draws));
  const number = integer(n, 1, 60);
  if (number === null) return fail(c, 400, 'Informe um número válido entre 1 e 60.');
  return notModified(c, 'application/json') ?? c.json(numberPage(draws, number));
}

function readTrends(c: Context<ApiEnv>) {
  const { numbers: list, period = 'yearly' } = c.req.query();
  if (!list) return fail(c, 400, 'Informe os números para análise.');
  if (list.length > NUMBERS_MAX_LENGTH || !NUMBERS_PATTERN.test(list) || !isPeriod(period)) return fail(c, 400, INVALID);
  const asked = list.split(',').map(Number);
  if (asked.length > 60 || asked.some((number) => number < 1 || number > 60)) return fail(c, 400, INVALID_NUMBERS);
  const fresh = notModified(c, 'application/json');
  if (fresh) return fresh;
  const numbers = [...new Set(asked)];
  return c.json({ data: trends(draws, numbers, period), numbers, period });
}

function readStatistics(c: Context<ApiEnv>) {
  const fresh = notModified(c, 'application/json');
  if (fresh) return fresh;
  const wanted = Object.entries(sections).filter(([name]) => c.req.query(name) === 'true');
  return c.json(Object.assign(
    { summary: summary(draws), frequencies: frequencies(draws), patterns: patterns(draws) },
    ...wanted.map(([, read]) => read(draws)),
  ));
}

async function readHealth(c: Context<ApiEnv>) {
  const { totalDraws, lastContestNumber, lastDrawDate } = archiveState(draws);
  c.header('Cache-Control', 'no-store');
  return c.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    version,
    database: { totalDraws, lastContestNumber, lastDrawDate },
    retention: { nextCleanupAt: await c.env.nextCleanup?.() ?? null },
  });
}

export const api = new Hono<ApiEnv>()
  .get('/dashboard', (c) => notModified(c, 'application/json') ?? c.json(dashboard(draws)))
  .get('/draws', readDraws)
  .get('/health', readHealth)
  .get('/numbers', readNumbers)
  .get('/sitemap', (c) => notModified(c, 'application/json') ?? c.json(sitemap(draws)))
  .get('/statistics', readStatistics)
  .get('/trends', readTrends);
