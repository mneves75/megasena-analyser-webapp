import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { PageJsonLd } from '@/components/seo/page-json-ld';
import {
  cn,
  formatCurrency,
  formatDate,
  formatDecimal,
  formatNumber,
  formatPercentage,
} from '@/lib/utils';
import type { DrawStatistics, NumberFrequency } from '@/lib/analytics/statistics';
import { countLabel, dezena } from '@/src/lib/format';
import {
  ArchiveLink,
  DezenaChips,
  FactList,
  PageTitle,
  RandomnessNote,
  RankedList,
  SectionHeading,
  SourceLine,
  TableFrame,
  cellClass,
  inlineLinkClass,
  rankBy,
  tableClass,
  thClass,
  phoneLineClass,
  wideCellClass,
  type Fact,
} from '@/src/components/archive-ui';
import { LatestDrawFigure } from '@/src/components/latest-draw-figure';
import { EdgeCacheable } from '@/src/components/edge-cacheable';
import { logger } from '@/lib/logger';
import { pt } from '@/lib/i18n';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { buildApiUrl, fetchApi } from '@/lib/api/api-fetch';
import { forwardedClientIpHeaders } from '@/lib/api/forwarded-client-ip';

interface RecentDraw {
  contestNumber: number;
  drawDate: string;
  numbers: number[];
  prizeSena: number;
  accumulated: boolean;
}

const senaPrize = (draw: RecentDraw): string =>
  draw.accumulated ? 'Acumulou' : formatCurrency(draw.prizeSena);

interface HotNumber {
  number: number;
  recentOccurrences: number;
  trend: 'hot' | 'normal' | 'cold';
  streakIntensity: number;
}

interface DashboardApiResponse {
  statistics: DrawStatistics;
  recentDraws: RecentDraw[];
  hotNumbers?: HotNumber[];
}

const DASHBOARD_CACHE_TTL_MS = 5 * 60 * 1000;
let cachedDashboard: { data: DashboardApiResponse; fetchedAt: number } | null = null;

export interface DashboardLoaderData {
  data: DashboardApiResponse;
  fresh: boolean;
}

export async function fetchDashboardData(): Promise<DashboardLoaderData> {
  const url = buildApiUrl('/api/dashboard');
  let responseErrorLogged = false;

  try {
    const response = await fetchApi('/api/dashboard', {
      headers: await forwardedClientIpHeaders(),
      cache: 'no-store',
      timeoutMs: 12000,
    });

    if (!response.ok) {
      const text = await response.text();
      logger.error('dashboard.api_response_error', new Error('Dashboard API error'), {
        statusCode: response.status,
        statusText: response.statusText,
        route: '/api/dashboard',
        responseBodyLength: text.length,
        responseBodySnippet: text.slice(0, 120),
      });
      responseErrorLogged = true;
      throw new Error(
        `Não foi possível carregar os dados do painel: ${response.status} ${response.statusText}`
      );
    }

    const data = (await response.json()) as DashboardApiResponse;
    cachedDashboard = { data, fetchedAt: Date.now() };
    return { data, fresh: true };
  } catch (error) {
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

const getDashboardDataFn = createServerFn({ method: 'GET' }).handler(() => fetchDashboardData());

export const Route = createFileRoute('/dashboard/')({
  loader: () => getDashboardDataFn(),
  head: () =>
    buildPageMetadata({
      path: '/dashboard',
      title: pt.meta.dashboard.title,
      description: pt.meta.dashboard.description,
      socialDescription: pt.meta.dashboard.openGraphDescription,
    }),
  component: DashboardPage,
});

function DashboardPage(): React.JSX.Element {
  return <DashboardPageView {...Route.useLoaderData()} />;
}

export function DashboardPageView({
  data: { statistics, recentDraws, hotNumbers },
  fresh,
}: DashboardLoaderData): React.JSX.Element {
  const lastDraw = recentDraws[0];
  const through = statistics.lastContestNumber;
  const times = (entry: NumberFrequency): string => countLabel(entry.frequency, 'vez', 'vezes');
  const maxFrequency = Math.max(
    0,
    ...statistics.mostFrequentNumbers.map((entry) => entry.frequency)
  );
  const facts: Fact[] = [
    { term: pt.dashboard.totalDraws, value: formatNumber(statistics.totalDraws) },
    {
      term: pt.dashboard.accumulationRate,
      value: formatPercentage(statistics.accumulationRate),
      hint: `${formatNumber(statistics.accumulatedCount)} concursos.`,
    },
    {
      term: pt.dashboard.averagePrizeSena,
      value: formatCurrency(statistics.averagePrizeSena),
      hint: pt.dashboard.averagePrizeHint,
    },
  ];

  return (
    <div className="space-y-16 lg:space-y-20">
      <PageJsonLd
        path="/dashboard"
        name={pt.meta.dashboard.title}
        description={pt.meta.dashboard.description}
        breadcrumbs={[
          { name: 'Início', url: '/' },
          { name: 'Dashboard', url: '/dashboard' },
        ]}
      />
      {fresh ? <EdgeCacheable /> : null}

      <div className="space-y-8">
        <header className="space-y-3">
          <PageTitle>{pt.dashboard.title}</PageTitle>
          <SourceLine through={through} />
        </header>

        {lastDraw ? (
          <section aria-labelledby="dashboard-last">
            <LatestDrawFigure
              heading={
                <SectionHeading id="dashboard-last">
                  Concurso {lastDraw.contestNumber}
                </SectionHeading>
              }
              numbers={lastDraw.numbers}
              fieldLabel={`Dezenas sorteadas no concurso ${lastDraw.contestNumber}`}
            >
              <p className="text-muted-foreground tabular-nums">
                Sorteio de {formatDate(lastDraw.drawDate)}
              </p>
              <dl className="border-t border-border pt-4">
                <dt className="text-sm text-muted-foreground">Prêmio da sena</dt>
                <dd className="font-condensed text-2xl font-semibold tabular-nums">
                  {lastDraw.accumulated ? 'Acumulou' : formatCurrency(lastDraw.prizeSena)}
                </dd>
              </dl>
              <ArchiveLink
                href={`/concurso/${lastDraw.contestNumber}`}
                className={cn('inline-block', inlineLinkClass)}
              >
                Ganhadores e rateio do concurso {lastDraw.contestNumber}
              </ArchiveLink>
            </LatestDrawFigure>
          </section>
        ) : null}
      </div>

      <section aria-labelledby="dashboard-archive" className="space-y-4">
        <SectionHeading id="dashboard-archive">{pt.dashboard.archiveTitle}</SectionHeading>
        <FactList facts={facts} />
      </section>

      <div className="grid gap-12 lg:grid-cols-2">
        <section aria-labelledby="dashboard-most" className="space-y-4">
          <SectionHeading id="dashboard-most">{pt.dashboard.mostFrequent}</SectionHeading>
          <RankedList
            labelId="dashboard-most"
            entries={rankBy(10, statistics.mostFrequentNumbers, (entry) => entry.frequency, times)}
            barMax={maxFrequency}
          />
        </section>
        <section aria-labelledby="dashboard-least" className="space-y-4">
          <SectionHeading id="dashboard-least">{pt.dashboard.leastFrequent}</SectionHeading>
          <RankedList
            labelId="dashboard-least"
            entries={rankBy(
              10,
              statistics.leastFrequentNumbers,
              (entry) => -entry.frequency,
              times,
              (entry) => entry.frequency
            )}
            barMax={maxFrequency}
          />
        </section>
      </div>

      {hotNumbers && hotNumbers.length > 0 ? (
        <section aria-labelledby="dashboard-hot" className="space-y-4">
          <SectionHeading id="dashboard-hot">{pt.dashboard.hotNumbersTitle}</SectionHeading>
          <TableFrame label={pt.dashboard.hotNumbersTitle}>
            <table className={tableClass}>
              <caption className="px-4 py-3 text-left text-sm text-muted-foreground">
                {pt.dashboard.hotNumbersCaption}
              </caption>
              <thead>
                <tr>
                  <th scope="col" className={thClass}>
                    Dezena
                  </th>
                  <th scope="col" className={cn(thClass, 'text-right')}>
                    Saídas nos últimos 10
                  </th>
                  <th scope="col" className={cn(thClass, 'text-right')}>
                    Em relação à média
                  </th>
                </tr>
              </thead>
              <tbody>
                {hotNumbers.map((hot: HotNumber) => (
                  <tr key={hot.number}>
                    <th scope="row" className={cellClass}>
                      <ArchiveLink
                        href={`/numeros/${hot.number}`}
                        className={cn(inlineLinkClass, 'font-condensed text-base font-semibold')}
                      >
                        {dezena(hot.number)}
                      </ArchiveLink>
                    </th>
                    <td className={cn(cellClass, 'text-right')}>{hot.recentOccurrences}</td>
                    <td className={cn(cellClass, 'text-right')}>
                      {formatDecimal(hot.streakIntensity, 1)}×
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableFrame>
        </section>
      ) : null}

      <section aria-labelledby="dashboard-recent" className="space-y-4">
        <SectionHeading id="dashboard-recent">{pt.dashboard.recentDraws}</SectionHeading>
        <TableFrame label={pt.dashboard.recentDraws}>
          <table className={tableClass}>
            <caption className="sr-only">{pt.dashboard.recentDraws}</caption>
            <thead>
              <tr>
                <th scope="col" className={thClass}>
                  Concurso
                </th>
                <th scope="col" className={cn(thClass, wideCellClass)}>
                  Data
                </th>
                <th scope="col" className={thClass}>
                  Dezenas
                </th>
                <th scope="col" className={cn(thClass, wideCellClass, 'text-right')}>
                  Prêmio da sena
                </th>
              </tr>
            </thead>
            <tbody>
              {recentDraws.map((draw: RecentDraw) => (
                <tr key={draw.contestNumber}>
                  <th scope="row" className={cellClass}>
                    <ArchiveLink
                      href={`/concurso/${draw.contestNumber}`}
                      className={inlineLinkClass}
                    >
                      {draw.contestNumber}
                    </ArchiveLink>
                    <span className={phoneLineClass}>{formatDate(draw.drawDate)}</span>
                  </th>
                  <td className={cn(cellClass, wideCellClass)}>{formatDate(draw.drawDate)}</td>
                  <td className={cn(cellClass, 'whitespace-nowrap')}>
                    <DezenaChips numbers={draw.numbers} />
                    <span className={phoneLineClass}>{senaPrize(draw)}</span>
                  </td>
                  <td className={cn(cellClass, wideCellClass, 'text-right')}>{senaPrize(draw)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableFrame>
      </section>

      <RandomnessNote />
    </div>
  );
}
