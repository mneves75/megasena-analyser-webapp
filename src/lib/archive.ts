import type {
  ArchiveIndex,
  DrawPage,
  MegaDaViradaArchive,
  NumberProfile,
  NumbersIndex,
  SitemapData,
  YearArchive,
} from '@/lib/api/archive-contract';
import type { DashboardSummary, StatisticsSummary } from '@/lib/api/handler';
import { fetchApi } from '@/lib/cloudflare/api-transport';
import { pt } from '@/lib/i18n';

/** What the pages read from the API while the server renders them. */

export class ArchiveApiError extends Error {
  constructor(readonly status: number, readonly retryAfter: string | null = null) {
    super(`A API do arquivo respondeu com HTTP ${status}.`);
  }
}

export function isRateLimited(error: unknown): error is ArchiveApiError {
  return error instanceof ArchiveApiError && error.status === 429;
}

/** The head of an archive page without data: it does not exist, the visitor has to wait, or the API failed. */
export function missingPageHead(error: unknown, notFound: string) {
  const failure = isRateLimited(error) ? pt.errors.rateLimited : pt.errors.generic;
  return { meta: [{ title: error instanceof Error ? failure.title : notFound }], links: [] };
}

/** For answers that are not pages: over the limit, the visitor waits, as on a page. */
export async function orWait(answer: () => Promise<Response>): Promise<Response> {
  try {
    return await answer();
  } catch (error) {
    if (!isRateLimited(error)) throw error;
    return new Response(`${pt.errors.rateLimited.title}. ${pt.errors.rateLimited.description}\n`, {
      status: 429,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        ...(error.retryAfter ? { 'Retry-After': error.retryAfter } : {}),
      },
    });
  }
}

async function read<T>(path: `/api/${string}`, timeoutMs = 8_000): Promise<T> {
  const response = await fetchApi(path, timeoutMs);
  if (response.ok) return response.json() as Promise<T>;
  await response.body?.cancel().catch(() => {});
  throw new ArchiveApiError(response.status, response.headers.get('Retry-After'));
}

/** Null when the archive has no such contest or year. */
async function find<T>(path: `/api/${string}`): Promise<T | null> {
  try {
    return await read<T>(path);
  } catch (error) {
    if (error instanceof ArchiveApiError && error.status === 404) return null;
    throw error;
  }
}

export const loadDashboard = () => read<DashboardSummary>('/api/dashboard');
export const loadStatistics = () => read<StatisticsSummary>(
  '/api/statistics?delays=true&decades=true&pairs=true&parity=true&primes=true&sum=true&streaks=true&prize=true',
  15_000
);
export const loadArchiveIndex = () => read<ArchiveIndex>('/api/draws');
export const loadYearArchive = (year: number) => find<YearArchive>(`/api/draws?year=${year}`);
export const loadDrawPage = (contest: number) => find<DrawPage>(`/api/draws?contest=${contest}`);
export const loadMegaDaVirada = () => read<MegaDaViradaArchive>('/api/draws?view=mega-da-virada');
export const loadNumbersIndex = () => read<NumbersIndex>('/api/numbers');
export const loadNumberProfile = (number: number) => read<NumberProfile>(`/api/numbers?n=${number}`);
export const loadSitemapData = () => read<SitemapData>('/api/sitemap');
