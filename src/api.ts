/** The public JSON API: the same facts the pages show, read-only. */
import { Hono, type Context } from 'hono';
import {
  archiveIndex, archiveState, drawPage, draws, FIRST_YEAR, megaDaVirada, numberPage, numbersIndex, sitemap, yearPage, type Archive,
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
    /** When the next cleanup of old records runs; `null` when there is nothing left to clean. */
    nextCleanup?: () => Promise<number | null>;
  };
}

export const fail = (c: Context, status: 400 | 404 | 405 | 500, error: string) => c.json({ success: false, error }, status);

/** A whole number written the usual way, within bounds; otherwise `null`. */
export function integer(value: string, min = 1, max = Infinity): number | null {
  const parsed = /^[1-9]\d*$/.test(value) ? Number(value) : Number.NaN;
  return parsed >= min && parsed <= max ? parsed : null;
}

/** The facts of the page with this number. */
function readPage(c: Context, wanted: number | null, facts: (archive: Archive, wanted: number) => object | null) {
  if (wanted === null) return fail(c, 400, INVALID);
  const page = facts(draws, wanted);
  return page ? c.json(page) : fail(c, 404, 'Nenhum sorteio encontrado.');
}

function readDraws(c: Context) {
  const { year, contest, view } = c.req.query();
  if ([year, contest, view].filter((value) => value !== undefined).length > 1) return fail(c, 400, INVALID);
  if (year !== undefined) return readPage(c, integer(year, FIRST_YEAR, LAST_YEAR), yearPage);
  if (contest !== undefined) return readPage(c, integer(contest, 1, LAST_CONTEST), drawPage);
  if (view === 'mega-da-virada') return c.json(megaDaVirada(draws));
  return view === undefined ? c.json(archiveIndex(draws)) : fail(c, 400, INVALID);
}

function readNumbers(c: Context) {
  const n = c.req.query('n');
  if (n === undefined) return c.json(numbersIndex(draws));
  const number = integer(n, 1, 60);
  return number === null ? fail(c, 400, 'Informe um número válido entre 1 e 60.') : c.json(numberPage(draws, number));
}

function readTrends(c: Context) {
  const { numbers: list, period = 'yearly' } = c.req.query();
  if (!list) return fail(c, 400, 'Informe os números para análise.');
  if (list.length > NUMBERS_MAX_LENGTH || !NUMBERS_PATTERN.test(list) || !isPeriod(period)) return fail(c, 400, INVALID);
  const asked = list.split(',').map(Number);
  if (asked.length > 60 || asked.some((number) => number < 1 || number > 60)) return fail(c, 400, INVALID_NUMBERS);
  const numbers = [...new Set(asked)];
  return c.json({ data: trends(draws, numbers, period), numbers, period });
}

function readStatistics(c: Context) {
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
  .get('/dashboard', (c) => c.json(dashboard(draws)))
  .get('/draws', readDraws)
  .get('/health', readHealth)
  .get('/numbers', readNumbers)
  .get('/sitemap', (c) => c.json(sitemap(draws)))
  .get('/statistics', readStatistics)
  .get('/trends', readTrends);
