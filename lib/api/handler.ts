import { z } from 'zod';
import { BetGenerationInputError, BetGenerator } from '../analytics/bet-generator';
import { DecadeAnalysisEngine } from '../analytics/decade-analysis';
import { DelayAnalysisEngine } from '../analytics/delay-analysis';
import { DrawArchiveEngine } from '../analytics/draw-archive';
import { PairAnalysisEngine } from '../analytics/pair-analysis';
import { ParityAnalysisEngine } from '../analytics/parity-analysis';
import { PrimeAnalysisEngine } from '../analytics/prime-analysis';
import { PrizeCorrelationEngine } from '../analytics/prize-correlation';
import { StatisticsEngine } from '../analytics/statistics';
import { StreakAnalysisEngine } from '../analytics/streak-analysis';
import { SumAnalysisEngine } from '../analytics/sum-analysis';
import { TimeSeriesEngine, type TimePeriod } from '../analytics/time-series';
import type { AuditEventInput, AuditEventName } from '../audit';
import { BET_GENERATION_LIMITS, BET_GENERATION_MODE, MEGASENA_CONSTANTS } from '../constants';
import { logger } from '../logger';
import { RATE_LIMIT_MAX_REQUESTS, type RateLimitDecision } from '../rate-limit';
import { buildApiSecurityHeaders } from '../security/csp';
import {
  isJsonContentType,
  rateLimitSubject,
  readJsonBodyWithLimit,
  RequestBodyTooLargeError,
} from '../security/http';
import { hashForAudit, pseudonymizeClient } from '../security/pseudonymize';
import { auditedTrendPeriod, parseTrendNumbers, parseTrendsQuery } from '../security/trends-input';
import siteDomains from '../site-domains.json';
import { FIRST_DRAW_YEAR, LAST_ACCEPTED_YEAR, parseDrawsQuery, parseNumbersQuery } from './archive-contract';
import { buildResponseCacheKey, ContestResponseCache, getDrawsVersion } from './response-cache';

const MAX_REQUEST_BODY_SIZE = 10 * 1024;
const MIN_HEALTH_TOTAL_DRAWS = 1;

const generateBetsSchema = z.object({
  budget: z.number().min(BET_GENERATION_LIMITS.MIN_BUDGET).max(BET_GENERATION_LIMITS.MAX_BUDGET),
  strategy: z.enum(['random', 'hot_numbers', 'cold_numbers', 'balanced', 'fibonacci']).default('balanced'),
  mode: z.enum(['simple_only', 'multiple_only', 'mixed', 'optimized']).default(BET_GENERATION_MODE.OPTIMIZED),
});

/** The parts of `/api/statistics`, each computed only when its query parameter is `true`. */
const statisticsSections = {
  delays: () => {
    const engine = new DelayAnalysisEngine();
    const delays = engine.getNumberDelays();
    return { delays, delayDistribution: engine.getDelayDistribution(delays) };
  },
  decades: () => ({ decades: new DecadeAnalysisEngine().getDecadeDistribution() }),
  pairs: () => ({ pairs: new PairAnalysisEngine().getNumberPairs(5) }),
  parity: () => {
    const engine = new ParityAnalysisEngine();
    return { parity: engine.getParityDistribution(), parityStats: engine.getParityStats() };
  },
  primes: () => ({ primes: new PrimeAnalysisEngine().getPrimeDistribution() }),
  sum: () => ({ sumStats: new SumAnalysisEngine().getSumDistribution() }),
  streaks: () => new StreakAnalysisEngine(10).getStreakSets(15, 15),
  prize: () => new PrizeCorrelationEngine().getCorrelationSets(15, 15),
};
type Sections = typeof statisticsSections;
type Section = keyof Sections;

/** The names under which audit rows record the parts above. */
const auditedSection: Record<Section, string> = {
  delays: 'includeDelays',
  decades: 'includeDecades',
  pairs: 'includePairs',
  parity: 'includeParity',
  primes: 'includePrimes',
  sum: 'includeSum',
  streaks: 'includeStreaks',
  prize: 'includePrizeCorrelation',
};

export interface DashboardSummary {
  statistics: ReturnType<StatisticsEngine['getDrawStatistics']>;
  recentDraws: ReturnType<StatisticsEngine['getDrawHistory']>;
  hotNumbers: ReturnType<StreakAnalysisEngine['getHotNumbers']>;
}

export type StatisticsSummary = {
  summary: DashboardSummary['statistics'];
  frequencies: ReturnType<StatisticsEngine['getNumberFrequencies']>;
  patterns: ReturnType<StatisticsEngine['detectPatterns']>;
} & Partial<
  ReturnType<Sections['delays']> & ReturnType<Sections['decades']> & ReturnType<Sections['pairs']> &
  ReturnType<Sections['parity']> & ReturnType<Sections['primes']> & ReturnType<Sections['sum']> &
  ReturnType<Sections['streaks']> & ReturnType<Sections['prize']>
>;

export interface TrendsSummary {
  data: ReturnType<TimeSeriesEngine['getFrequencyTimeSeries']>;
  numbers: number[];
  period: TimePeriod;
}

/** What the Worker knows about the caller; nothing in the request itself can set it. */
export interface ApiPeer {
  clientIp: string | null;
  secure?: boolean;
}

/** The last attempt to read new draws from CAIXA; `completedAt` is the last one that worked. Times are UTC. */
export interface LastRefresh {
  status: 'running' | 'success' | 'incomplete' | 'failed';
  attemptedAt: string;
  completedAt: string | null;
}

export interface ApiHandlerOptions {
  appVersion: string;
  ipHashSecret: string | undefined;
  allowedOrigins?: string | undefined;
  schedulerStatus?: () => Promise<{ enabled: boolean; nextAlarmAt: number | null; lastRefresh: LastRefresh | null }>;
  audit: (event: AuditEventInput) => void | Promise<void>;
  checkRateLimit: (clientId: string) => RateLimitDecision;
}

interface RequestContext {
  url: URL;
  /** Carried by every log line of the request. */
  source: { requestId: string; route: string; method: string };
  /** What the audit row says beyond route, status and time. */
  metadata?: Record<string, unknown>;
}

// One record per route, so its method, audit event and failure message cannot drift apart.
interface ApiRoute {
  method: 'GET' | 'POST';
  event: AuditEventName;
  failure: { event: string; message: string };
  handle: (ctx: RequestContext, req: Request) => Promise<Response> | Response;
}

function json(body: unknown, status = 200): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function errorResponse(ctx: RequestContext, error: string, status: number): Response {
  return json({ success: false, error, requestId: ctx.source.requestId, timestamp: new Date().toISOString() }, status);
}

/** Answers a request the visitor has to correct, and records why. */
function reject(ctx: RequestContext, error: string, metadata: Record<string, unknown> = {}, status = 400): Response {
  ctx.metadata = { validationError: true, ...metadata };
  return errorResponse(ctx, error, status);
}

export function createApiHandler(options: ApiHandlerOptions) {
  const { appVersion, ipHashSecret } = options;
  if (!ipHashSecret || ipHashSecret.trim().length < 32) {
    throw new Error('IP_HASH_SECRET required (at least 32 characters)');
  }
  const startedAt = Date.now();
  const allowedOrigins = (options.allowedOrigins ?? `https://${siteDomains.primaryDomain}`)
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => {
      const secure = origin.startsWith('https://');
      if (!secure) logger.warn('security.origin_rejected_non_https', { origin });
      return secure;
    });

  const analyticsCache = new ContestResponseCache(32);
  // Visitors choose the numbers, so these keys must not evict the shared entries above.
  const trendsCache = new ContestResponseCache(64);
  // Listings scan the whole draws table: room for every accepted year, every number
  // profile, and the number index, archive index, Mega da Virada and sitemap.
  const archiveCache = new ContestResponseCache(
    LAST_ACCEPTED_YEAR - FIRST_DRAW_YEAR + 1 + MEGASENA_CONSTANTS.MAX_NUMBER + 4
  );
  const contestCache = new ContestResponseCache(128, 24 * 60 * 60 * 1000);
  const cacheKey = (ctx: RequestContext, parameters: Record<string, boolean | number | string> = {}) =>
    buildResponseCacheKey(ctx.source.route, parameters, appVersion);

  const routes: Record<string, ApiRoute> = {
    '/api/health': {
      method: 'GET',
      event: 'api.health_read',
      failure: { event: 'api.health_check_failed', message: 'Health check failed' },
      handle: async (ctx) => {
        const timestamp = new Date().toISOString();
        try {
          const { totalDraws, lastContestNumber, lastDrawDate } = new StatisticsEngine().getDrawSummary();
          const dataReady = totalDraws >= MIN_HEALTH_TOTAL_DRAWS;
          const scheduler = await options.schedulerStatus?.();
          return json({
            status: dataReady ? 'healthy' : 'unhealthy',
            timestamp,
            uptime: (Date.now() - startedAt) / 1000,
            database: {
              connected: true, totalDraws, minTotalDraws: MIN_HEALTH_TOTAL_DRAWS, lastContestNumber, lastDrawDate, dataReady,
            },
            version: appVersion,
            ...(scheduler && { scheduler: { enabled: scheduler.enabled, nextAlarmAt: scheduler.nextAlarmAt, lastRefresh: scheduler.lastRefresh } }),
          }, dataReady ? 200 : 503);
        } catch (error) {
          const { event, message } = routes['/api/health']!.failure;
          logger.error(event, error, ctx.source);
          return json({ status: 'unhealthy', timestamp, requestId: ctx.source.requestId, error: message }, 503);
        }
      },
    },

    '/api/dashboard': {
      method: 'GET',
      event: 'api.dashboard_read',
      failure: { event: 'api.dashboard_failed', message: 'Não foi possível carregar os dados do painel.' },
      handle: (ctx) => json(analyticsCache.getOrCompute(cacheKey(ctx), getDrawsVersion(), () => {
        const statistics = new StatisticsEngine();
        return {
          statistics: statistics.getDrawStatistics(),
          recentDraws: statistics.getDrawHistory(5),
          hotNumbers: new StreakAnalysisEngine(10).getHotNumbers(10),
        } satisfies DashboardSummary;
      })),
    },

    '/api/statistics': {
      method: 'GET',
      event: 'api.statistics_read',
      failure: { event: 'api.statistics_failed', message: 'Não foi possível carregar os dados estatísticos.' },
      handle: (ctx) => {
        const names = Object.keys(statisticsSections) as Section[];
        const sections = names.filter((section) => ctx.url.searchParams.get(section) === 'true');
        ctx.metadata = Object.fromEntries(names.map((section) => [auditedSection[section], sections.includes(section)]));
        return json(analyticsCache.getOrCompute(cacheKey(ctx, { sections: sections.join() }), getDrawsVersion(), () => {
          const statistics = new StatisticsEngine();
          return Object.assign({
            summary: statistics.getDrawStatistics(),
            frequencies: statistics.getNumberFrequencies(),
            patterns: statistics.detectPatterns(),
          }, ...sections.map((section) => statisticsSections[section]())) as StatisticsSummary;
        }));
      },
    },

    '/api/trends': {
      method: 'GET',
      event: 'api.trends_read',
      failure: { event: 'api.trends_failed', message: 'Não foi possível carregar os dados de tendência.' },
      handle: (ctx) => {
        const { searchParams } = ctx.url;
        const requested = searchParams.get('numbers');
        if (!requested) return reject(ctx, 'Informe os números para análise.', { reason: 'numbers_missing' });

        const numbersHash = hashForAudit(requested);
        const query = parseTrendsQuery(searchParams);
        if (!query.success) {
          return reject(ctx, 'Parâmetros de consulta inválidos.', { period: auditedTrendPeriod(searchParams), numbersHash });
        }
        const { period } = query.data;
        const parsed = parseTrendNumbers(query.data.numbers);
        if (!parsed.success) {
          return reject(ctx, 'Informe números válidos entre 1 e 60.', { period, numbersHash, reason: parsed.reason });
        }

        const { numbers } = parsed;
        ctx.metadata = { period, numbersHash, numbersCount: numbers.length };
        // The same numbers in any order share one entry; each caller gets its own order back.
        const sorted = [...numbers].sort((a, b) => a - b);
        const data = trendsCache.getOrCompute(cacheKey(ctx, { period, numbers: sorted.join() }), getDrawsVersion(),
          () => new TimeSeriesEngine().getFrequencyTimeSeries(sorted, period));
        return json({ data: JSON.parse(data) as TrendsSummary['data'], numbers, period } satisfies TrendsSummary);
      },
    },

    '/api/draws': {
      method: 'GET',
      event: 'api.draws_read',
      failure: { event: 'api.draws_failed', message: 'Não foi possível carregar os resultados.' },
      handle: (ctx) => {
        const query = parseDrawsQuery(ctx.url.searchParams);
        if (!query) return reject(ctx, 'Parâmetros de consulta inválidos.');
        ctx.metadata = { view: query.kind };
        const archive = new DrawArchiveEngine();

        let body: string;
        if (query.kind === 'contest') {
          const read = () => archive.getDrawPage(query.contest);
          let version: string | null = null;
          try {
            version = getDrawsVersion();
          } catch {
            // Without a revision nothing can be reused, but the draw itself may still be readable.
          }
          body = version === null
            ? JSON.stringify(read())
            : contestCache.getOrCompute(cacheKey(ctx, { contest: query.contest }), version, read, { storeNull: false });
        } else if (query.kind === 'year') {
          body = archiveCache.getOrCompute(cacheKey(ctx, { year: query.year }), getDrawsVersion(), () => archive.getYearArchive(query.year));
        } else {
          body = archiveCache.getOrCompute(cacheKey(ctx, { view: query.kind }), getDrawsVersion(),
            () => (query.kind === 'megaDaVirada' ? archive.getMegaDaVirada() : archive.getArchiveIndex()));
        }
        return body === 'null' ? errorResponse(ctx, 'Nenhum sorteio encontrado.', 404) : json(body);
      },
    },

    '/api/numbers': {
      method: 'GET',
      event: 'api.numbers_read',
      failure: { event: 'api.numbers_failed', message: 'Não foi possível carregar os números.' },
      handle: (ctx) => {
        const query = parseNumbersQuery(ctx.url.searchParams);
        if (!query) return reject(ctx, 'Informe um número válido entre 1 e 60.');
        ctx.metadata = { view: query.kind };
        const archive = new DrawArchiveEngine();
        return json(query.kind === 'number'
          ? archiveCache.getOrCompute(cacheKey(ctx, { n: query.number }), getDrawsVersion(), () => archive.getNumberProfile(query.number))
          : archiveCache.getOrCompute(cacheKey(ctx), getDrawsVersion(), () => archive.getNumbersIndex()));
      },
    },

    '/api/sitemap': {
      method: 'GET',
      event: 'api.sitemap_read',
      failure: { event: 'api.sitemap_failed', message: 'Não foi possível montar o índice do site.' },
      handle: (ctx) => json(archiveCache.getOrCompute(cacheKey(ctx), getDrawsVersion(), () => new DrawArchiveEngine().getSitemapData())),
    },

    '/api/generate-bets': {
      method: 'POST',
      event: 'bets.generate_requested',
      failure: { event: 'bets.generate_failed', message: 'Não foi possível gerar as apostas.' },
      handle: async (ctx, req) => {
        if (!isJsonContentType(req)) {
          return reject(ctx, 'Content-Type deve ser application/json.', { reason: 'invalid_content_type' }, 415);
        }
        let body: unknown;
        try {
          body = await readJsonBodyWithLimit(req, MAX_REQUEST_BODY_SIZE);
        } catch (error) {
          return error instanceof RequestBodyTooLargeError
            ? reject(ctx, 'Corpo da requisição muito grande.',
                { reason: 'body_too_large', actualSize: error.actualBytes, maxSize: error.maxBytes }, 413)
            : reject(ctx, 'JSON inválido no corpo da requisição.', { reason: 'invalid_json' });
        }
        const input = generateBetsSchema.safeParse(body);
        if (!input.success) return reject(ctx, 'Dados inválidos.', { reason: 'invalid_input' });

        const { budget, strategy, mode } = input.data;
        const maxBudget = BET_GENERATION_LIMITS.OPTIMIZED_MAX_BUDGET;
        if (mode === BET_GENERATION_MODE.OPTIMIZED && budget > maxBudget) {
          return reject(
            ctx,
            `Orçamento otimizado limitado a R$ ${maxBudget.toLocaleString('pt-BR')},00. Use outro modo para valores maiores.`,
            { reason: 'optimized_budget_too_high', budget, maxBudget }
          );
        }

        ctx.metadata = { budget, strategy, mode };
        try {
          const data = new BetGenerator().generateOptimizedBets(budget, mode, strategy);
          const { totalCost, totalNumbers, remainingBudget, budgetUtilization } = data;
          ctx.metadata = { budget, strategy, mode, betsCount: data.bets.length, totalCost, totalNumbers };
          logger.info('bets.generate_completed', { ...ctx.source, ...ctx.metadata, remainingBudget, budgetUtilization });
          return json({ success: true, data });
        } catch (error) {
          if (!(error instanceof BetGenerationInputError)) throw error;
          return reject(ctx, error.message, { reason: 'budget_below_mode_minimum' });
        }
      },
    },
  };

  function corsHeaders(origin: string | null, logRejection: boolean): Record<string, string> {
    if (!origin) return {};
    if (!allowedOrigins.includes(origin)) {
      if (logRejection) {
        logger.warn('security.cors_origin_rejected', { origin, allowedOriginsCount: allowedOrigins.length });
      }
      return {};
    }
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    };
  }

  async function dispatch(ctx: RequestContext, req: Request, route: ApiRoute | undefined): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204 });
    if (!route) return errorResponse(ctx, 'Não encontrado.', 404);
    if (req.method !== route.method) {
      const response = reject(ctx, 'Método não permitido.', { reason: 'method_not_allowed' }, 405);
      response.headers.set('Allow', route.method);
      return response;
    }
    try {
      return await route.handle(ctx, req);
    } catch (error) {
      logger.error(route.failure.event, error, ctx.source);
      return errorResponse(ctx, route.failure.message, 500);
    }
  }

  async function fetch(req: Request, peer: ApiPeer): Promise<Response> {
    const startTime = Date.now();
    const url = new URL(req.url);
    const route = Object.hasOwn(routes, url.pathname) ? routes[url.pathname] : undefined;
    const ctx: RequestContext = {
      url,
      // An unknown path is the visitor's own text, so it is never stored.
      source: { requestId: crypto.randomUUID(), route: route ? url.pathname : '/api/*', method: req.method },
    };
    const secured = (response: Response, headers: Record<string, string> = {}) => {
      const security = buildApiSecurityHeaders(peer.secure ?? url.protocol === 'https:');
      for (const [name, value] of Object.entries({ ...headers, ...security, 'X-Request-Id': ctx.source.requestId })) {
        response.headers.set(name, value);
      }
      return response;
    };

    try {
      // One quota per network: an IPv6 subscriber holds a whole /64 of addresses.
      const clientId = peer.clientIp
        ? pseudonymizeClient(rateLimitSubject(peer.clientIp) || peer.clientIp, ipHashSecret!)
        : 'unknown';
      // Every request counts, including health checks and preflights.
      const limit = options.checkRateLimit(clientId);
      // A flood writes rows for its first rejection in the window and nothing for the rest.
      const recorded = limit.allowed || limit.count === RATE_LIMIT_MAX_REQUESTS + 1;
      const headers: Record<string, string> = {
        ...corsHeaders(req.headers.get('origin'), recorded),
        'X-RateLimit-Limit': String(RATE_LIMIT_MAX_REQUESTS),
        'X-RateLimit-Remaining': String(limit.remaining),
        'X-RateLimit-Reset': String(limit.resetAt),
      };

      let response: Response;
      if (limit.allowed) {
        response = await dispatch(ctx, req, route);
      } else {
        const retryAfter = Math.ceil((limit.resetAt - Date.now()) / 1000);
        headers['Retry-After'] = String(retryAfter);
        ctx.metadata = { rateLimited: true };
        if (recorded) logger.warn('api.rate_limit_exceeded', { ...ctx.source, clientId });
        response = json({
          error: 'Muitas requisições',
          requestId: ctx.source.requestId,
          message: `Limite de requisições excedido. Tente novamente em ${retryAfter} segundos.`,
        }, 429);
      }

      const { status } = response;
      if (recorded) {
        const preflight = limit.allowed && req.method === 'OPTIONS';
        if (route && !preflight) {
          const userAgent = req.headers.get('user-agent');
          await options.audit({
            ...ctx.source,
            event: route.event,
            statusCode: status,
            success: status < 400,
            durationMs: Date.now() - startTime,
            clientIdHash: clientId,
            ...(userAgent && { userAgent }),
            ...(ctx.metadata && { metadata: ctx.metadata }),
          });
        }
        logger.info('api.request_completed', { ...ctx.source, statusCode: status, durationMs: Date.now() - startTime });
      }
      return secured(response, headers);
    } catch (error) {
      logger.error('api.unhandled_exception', error, { ...ctx.source, durationMs: Date.now() - startTime });
      return secured(errorResponse(ctx, 'Erro interno do servidor.', 500));
    }
  }

  return { fetch, routes: Object.keys(routes).sort() };
}
