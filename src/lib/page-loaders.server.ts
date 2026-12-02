import { buildApiUrl } from '@/lib/api/api-fetch';
import {
  ArchiveApiError,
  fetchDashboardSummary,
  fetchStatisticsSummary,
} from '@/lib/api/archive-loader';
import { forwardedClientIpHeaders } from '@/lib/api/forwarded-client-ip';
import { logger } from '@/lib/logger';
import type { DrawStatistics, NumberFrequency, Pattern } from '@/lib/analytics/statistics';
import type { DelayStats } from '@/lib/analytics/delay-analysis';
import type { DecadeStats } from '@/lib/analytics/decade-analysis';
import type { PairStats } from '@/lib/analytics/pair-analysis';
import type { ParityStats } from '@/lib/analytics/parity-analysis';
import type { PrimeStats } from '@/lib/analytics/prime-analysis';
import type { SumStats } from '@/lib/analytics/sum-analysis';
import type { StreakStats } from '@/lib/analytics/streak-analysis';
import type { PrizeCorrelation } from '@/lib/analytics/prize-correlation';

export interface LatestDraw {
  contestNumber: number;
  drawDate: string;
  numbers: number[];
  prizeSena: number | null;
  accumulated: boolean;
}

export interface HomeSnapshot {
  latestDraw: LatestDraw | null;
  lastContestNumber: number | null;
  /** True only when this request fetched the latest draw; false for every fallback. */
  fresh: boolean;
}

export interface RecentDraw {
  contestNumber: number;
  drawDate: string;
  numbers: number[];
  prizeSena: number;
  accumulated: boolean;
}

export interface HotNumber {
  number: number;
  recentOccurrences: number;
  trend: 'hot' | 'normal' | 'cold';
  streakIntensity: number;
}

export interface DashboardApiResponse {
  statistics: DrawStatistics;
  recentDraws: RecentDraw[];
  hotNumbers?: HotNumber[];
}

export interface DashboardLoaderData {
  data: DashboardApiResponse;
  fresh: boolean;
}

export interface StatisticsApiResponse {
  summary: DrawStatistics;
  frequencies: NumberFrequency[];
  patterns: Pattern[];
  delays?: DelayStats[];
  delayDistribution?: Array<{ category: string; count: number }>;
  decades?: DecadeStats[];
  pairs?: PairStats[];
  parity?: ParityStats[];
  parityStats?: {
    mostCommon: ParityStats;
    leastCommon: ParityStats;
    balancedPercentage: number;
  };
  primes?: PrimeStats;
  sumStats?: SumStats;
  hotNumbers?: StreakStats[];
  coldNumbers?: StreakStats[];
  luckyNumbers?: PrizeCorrelation[];
  unluckyNumbers?: PrizeCorrelation[];
}

export interface StatisticsLoaderData {
  data: StatisticsApiResponse;
  fresh: boolean;
}

const DASHBOARD_CACHE_TTL_MS = 5 * 60 * 1000;
const STATISTICS_CACHE_TTL_MS = 10 * 60 * 1000;

let cachedDashboard: { data: DashboardApiResponse; fetchedAt: number } | null = null;
let cachedStatistics: { data: StatisticsApiResponse; fetchedAt: number } | null = null;

export async function fetchHomeSnapshot(): Promise<HomeSnapshot> {
  try {
    const data = await fetchDashboardSummary(await forwardedClientIpHeaders());
    const latestDraw = data.recentDraws?.[0] ?? null;
    return {
      latestDraw,
      lastContestNumber: data.statistics?.lastContestNumber ?? latestDraw?.contestNumber ?? null,
      fresh: latestDraw !== null,
    };
  } catch (error) {
    logger.warn('home.snapshot_fallback', {
      route: '/api/dashboard',
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    return { latestDraw: null, lastContestNumber: null, fresh: false };
  }
}

export async function fetchDashboardData(): Promise<DashboardLoaderData> {
  const url = buildApiUrl('/api/dashboard');
  let responseErrorLogged = false;

  try {
    const data = (await fetchDashboardSummary(
      await forwardedClientIpHeaders()
    )) as DashboardApiResponse;
    cachedDashboard = { data, fetchedAt: Date.now() };
    return { data, fresh: true };
  } catch (error) {
    if (error instanceof ArchiveApiError) {
      logger.error('dashboard.api_response_error', error, {
        statusCode: error.status,
        route: '/api/dashboard',
      });
      responseErrorLogged = true;
    }
    const cached = cachedDashboard;
    const now = Date.now();
    if (cached && now - cached.fetchedAt <= DASHBOARD_CACHE_TTL_MS) {
      logger.warn('dashboard.fetch_fallback_cache', {
        route: '/api/dashboard',
        targetUrl: url,
        cacheAgeMs: now - cached.fetchedAt,
        errorMessage: error instanceof Error ? error.message : String(error),
      });
      return { data: cached.data, fresh: false };
    }

    if (!responseErrorLogged) {
      logger.error('dashboard.fetch_failed', error, {
        route: '/api/dashboard',
        targetUrl: url,
      });
    }
    throw error;
  }
}

export async function fetchStatisticsData(): Promise<StatisticsLoaderData> {
  const params = new URLSearchParams({
    delays: 'true',
    decades: 'true',
    pairs: 'true',
    parity: 'true',
    primes: 'true',
    sum: 'true',
    streaks: 'true',
    prize: 'true',
  });

  const url = buildApiUrl(`/api/statistics?${params}`);
  let responseErrorLogged = false;

  try {
    const data = (await fetchStatisticsSummary(
      await forwardedClientIpHeaders()
    )) as StatisticsApiResponse;
    cachedStatistics = { data, fetchedAt: Date.now() };
    return { data, fresh: true };
  } catch (error) {
    if (error instanceof ArchiveApiError) {
      logger.error('statistics.api_response_error', error, {
        statusCode: error.status,
        route: '/api/statistics',
      });
      responseErrorLogged = true;
    }
    const cached = cachedStatistics;
    const now = Date.now();
    if (cached && now - cached.fetchedAt <= STATISTICS_CACHE_TTL_MS) {
      logger.warn('statistics.fetch_fallback_cache', {
        route: '/api/statistics',
        targetUrl: url,
        cacheAgeMs: now - cached.fetchedAt,
        errorMessage: error instanceof Error ? error.message : String(error),
      });
      return { data: cached.data, fresh: false };
    }

    if (!responseErrorLogged) {
      logger.error('statistics.fetch_failed', error, {
        route: '/api/statistics',
        targetUrl: url,
      });
    }
    throw error;
  }
}
