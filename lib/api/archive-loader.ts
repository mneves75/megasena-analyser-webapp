import { fetchApi } from './api-fetch';
import type {
  ArchiveIndex,
  DrawPage,
  MegaDaViradaArchive,
  NumberProfile,
  NumbersIndex,
  SitemapData,
  YearArchive,
} from './archive-contract';
import type { TimePeriod } from '../analytics/time-series';
import type { DashboardSummary, StatisticsSummary, TrendsSummary } from './handler';

export class ArchiveApiError extends Error {
  constructor(readonly status: number, readonly retryAfter: string | null = null) {
    super(`A API do arquivo respondeu com HTTP ${status}.`);
  }
}

export function isRateLimited(error: unknown): error is ArchiveApiError {
  return error instanceof ArchiveApiError && error.status === 429;
}

/**
 * SSR only. Pass the visitor headers selected by the server adapter so the
 * shared API can meter and audit the originating client.
 */
function read<T>(
  path: string, headers: HeadersInit | undefined, options: { allowNotFound: true }
): Promise<T | null>;
function read<T>(
  path: string, headers?: HeadersInit, options?: { timeoutMs?: number }
): Promise<T>;
async function read<T>(
  path: string,
  headers?: HeadersInit,
  { allowNotFound = false, timeoutMs = 8_000 } = {}
): Promise<T | null> {
  if (typeof window !== 'undefined') throw new Error('A leitura do arquivo exige execução no servidor.');
  const response = await fetchApi(path, {
    ...(headers && { headers }),
    cache: 'no-store',
    redirect: 'manual',
    timeoutMs,
  }, 'server');
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    if (allowNotFound && response.status === 404) return null;
    throw new ArchiveApiError(response.status, response.headers.get('Retry-After'));
  }

  // The in-process API produces these types. The Bun fallback must point to
  // the trusted application API, whose responses use the same handler.
  return response.json() as Promise<T>;
}

export function fetchDashboardSummary(headers?: HeadersInit): Promise<DashboardSummary> {
  return read('/api/dashboard', headers);
}

export function fetchStatisticsSummary(headers?: HeadersInit): Promise<StatisticsSummary> {
  return read('/api/statistics?delays=true&decades=true&pairs=true&parity=true&primes=true&sum=true&streaks=true&prize=true',
    headers, { timeoutMs: 15_000 });
}

export function fetchDrawsArchivePage(year?: undefined, headers?: HeadersInit): Promise<ArchiveIndex>;
export function fetchDrawsArchivePage(year: number, headers?: HeadersInit): Promise<YearArchive | null>;
export function fetchDrawsArchivePage(year?: number, headers?: HeadersInit): Promise<ArchiveIndex | YearArchive | null> {
  if (year === undefined) return read<ArchiveIndex>('/api/draws', headers);
  return read<YearArchive>(`/api/draws?year=${year}`, headers, { allowNotFound: true });
}

export function fetchContestDetail(contest: number, headers?: HeadersInit): Promise<DrawPage | null> {
  return read(`/api/draws?contest=${contest}`, headers, { allowNotFound: true });
}

export function fetchNumbersIndex(headers?: HeadersInit): Promise<NumbersIndex> {
  return read('/api/numbers', headers);
}

export function fetchNumberDetail(number: number, headers?: HeadersInit): Promise<NumberProfile> {
  return read(`/api/numbers?n=${number}`, headers);
}

export function fetchMegaDaViradaSummary(headers?: HeadersInit): Promise<MegaDaViradaArchive> {
  return read('/api/draws?view=mega-da-virada', headers);
}

export function fetchTrendsSummary(
  numbers: readonly number[],
  period: TimePeriod = 'yearly',
  headers?: HeadersInit
): Promise<TrendsSummary> {
  const query = new URLSearchParams({ numbers: numbers.join(','), period });
  return read(`/api/trends?${query}`, headers);
}

export function fetchSitemapData(headers?: HeadersInit): Promise<SitemapData> {
  return read('/api/sitemap', headers);
}
