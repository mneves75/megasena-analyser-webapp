import { createFileRoute } from '@tanstack/react-router';
import { PageJsonLd } from '@/components/seo/page-json-ld';
import {
  cn,
  formatCurrency,
  formatDate,
  formatDecimal,
  formatNumber,
  formatPercentage,
} from '@/lib/utils';
import type { NumberFrequency } from '@/lib/analytics/statistics';
import { countLabel, dezena, senaPrizeLabel } from '@/src/lib/format';
import {
  DezenaChips,
  FactList,
  PageTitle,
  RandomnessNote,
  RankedList,
  SectionHeading,
  SourceLine,
  TableColumns,
  TableFrame,
  cellClass,
  inlineLinkClass,
  numberLinkClass,
  rankBy,
  tableClass,
  thClass,
  phoneLineClass,
  wideCellClass,
  type Fact,
} from '@/src/components/archive-ui';
import { LatestDrawFigure } from '@/src/components/latest-draw-figure';
import { EdgeCacheable } from '@/src/components/edge-cacheable';
import type { DashboardLoaderData, HotNumber, RecentDraw } from '@/src/lib/page-loaders.server';
import { pt } from '@/lib/i18n';
import { buildPageMetadata } from '@/lib/seo/metadata';


export const Route = createFileRoute('/dashboard/')({
  loader: async () => (await import('@/src/lib/page-loaders.server')).fetchDashboardData(),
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
      hint: `${countLabel(statistics.accumulatedCount, 'concurso', 'concursos')}.`,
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
                  {senaPrizeLabel(lastDraw)}
                </dd>
              </dl>
              <a
                href={`/concurso/${lastDraw.contestNumber}`}
                className={cn('inline-block', inlineLinkClass)}
              >
                Ganhadores e rateio do concurso {lastDraw.contestNumber}
              </a>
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
              <TableColumns widths={['w-[21%] sm:w-[20%]', 'w-[40%] sm:w-[41%]', 'w-[39%]']} />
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
                      <a
                        href={`/numeros/${hot.number}`}
                        className={numberLinkClass}
                      >
                        {dezena(hot.number)}
                      </a>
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
            <TableColumns widths={['w-[29%] sm:w-[16%]', 'hidden sm:table-column w-[20%]', 'w-[71%] sm:w-[42%]', 'hidden sm:table-column w-[22%]']} />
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
                    <a
                      href={`/concurso/${draw.contestNumber}`}
                      className={inlineLinkClass}
                    >
                      {draw.contestNumber}
                    </a>
                    <span className={phoneLineClass}>{formatDate(draw.drawDate)}</span>
                  </th>
                  <td className={cn(cellClass, wideCellClass)}>{formatDate(draw.drawDate)}</td>
                  <td className={cn(cellClass, 'whitespace-nowrap')}>
                    <DezenaChips numbers={draw.numbers} />
                    <span className={phoneLineClass}>{senaPrizeLabel(draw)}</span>
                  </td>
                  <td className={cn(cellClass, wideCellClass, 'text-right')}>{senaPrizeLabel(draw)}</td>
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
