import type { DashboardSummary, StatisticsSummary } from '@/lib/api/handler';
import { logger } from '@/lib/logger';
import { ArchiveApiError, loadDashboard, loadStatistics } from './archive';

export type RecentDraw = DashboardSummary['recentDraws'][number];
export type HotNumber = DashboardSummary['hotNumbers'][number];

/** `fresh` is true only when this request read the data; false for every fallback. */
interface Loaded<T> {
  data: T;
  fresh: boolean;
}
export type DashboardLoaderData = Loaded<DashboardSummary>;
export type StatisticsLoaderData = Loaded<StatisticsSummary>;

export interface HomeSnapshot {
  latestDraw: RecentDraw | null;
  lastContestNumber: number | null;
  fresh: boolean;
}

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Loads a page's data; when that fails, answers with the last good copy younger than `maxAgeMs`. */
function withLastGoodCopy<T>(name: 'dashboard' | 'statistics', maxAgeMs: number, load: () => Promise<T>) {
  const route = `/api/${name}`;
  let last: { data: T; fetchedAt: number } | null = null;

  return async (): Promise<Loaded<T>> => {
    try {
      const data = await load();
      last = { data, fetchedAt: Date.now() };
      return { data, fresh: true };
    } catch (error) {
      if (error instanceof ArchiveApiError) {
        logger.error(`${name}.api_response_error`, error, { statusCode: error.status, route });
      }
      const cacheAgeMs = last ? Date.now() - last.fetchedAt : Infinity;
      if (last && cacheAgeMs <= maxAgeMs) {
        logger.warn(`${name}.fetch_fallback_cache`, { route, cacheAgeMs, errorMessage: errorMessage(error) });
        return { data: last.data, fresh: false };
      }
      if (!(error instanceof ArchiveApiError)) logger.error(`${name}.fetch_failed`, error, { route });
      throw error;
    }
  };
}

export const fetchDashboardData = withLastGoodCopy('dashboard', 5 * 60 * 1000, loadDashboard);
export const fetchStatisticsData = withLastGoodCopy('statistics', 10 * 60 * 1000, loadStatistics);

export async function fetchHomeSnapshot(): Promise<HomeSnapshot> {
  try {
    const { recentDraws, statistics } = await loadDashboard();
    const latestDraw = recentDraws[0] ?? null;
    return { latestDraw, lastContestNumber: statistics.lastContestNumber, fresh: latestDraw !== null };
  } catch (error) {
    logger.warn('home.snapshot_fallback', { route: '/api/dashboard', errorMessage: errorMessage(error) });
    return { latestDraw: null, lastContestNumber: null, fresh: false };
  }
}
