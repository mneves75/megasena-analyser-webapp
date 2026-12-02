import { createFileRoute, notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import {
  FIRST_DRAW_YEAR,
  LAST_ACCEPTED_YEAR,
  type DrawRecord,
  type YearArchive,
} from '@/lib/api/archive-contract';
import { PageJsonLd } from '@/components/seo/page-json-ld';
import { buildPageMetadata } from '@/lib/seo/metadata';
import type { BreadcrumbItem } from '@/lib/seo/schemas';
import { formatCurrency, formatDate, formatNumber } from '@/lib/utils';
import { loadYearArchive } from '@/src/lib/archive';
import { countLabel, dezena, joinPtBr } from '@/src/lib/format';
import { resolveIntegerParam } from '@/src/lib/route-params';
import {
  AnswerSummary,
  Breadcrumbs,
  DrawsTable,
  PageTitle,
  Pager,
  RandomnessNote,
  SectionHeading,
  SourceLine,
} from '@/src/components/archive-ui';
import { EdgeCacheable } from '@/src/components/edge-cacheable';

const TOP_NUMBERS_LISTED = 6;

const getYearArchiveFn = createServerFn({ method: 'GET' })
  .validator((raw: { ano: string }) => raw)
  .handler(async ({ data }): Promise<YearArchive> => {
    const year = resolveIntegerParam(
      data.ano,
      FIRST_DRAW_YEAR,
      LAST_ACCEPTED_YEAR,
      (value) => `/resultados/${value}`
    );
    const archive = await loadYearArchive(year);
    if (!archive) {
      throw notFound();
    }
    return archive;
  });

function breadcrumbsFor(year: number): BreadcrumbItem[] {
  return [
    { name: 'Início', url: '/' },
    { name: 'Resultados', url: '/resultados' },
    { name: String(year), url: `/resultados/${year}` },
  ];
}

function yearBounds(draws: DrawRecord[]): { first: DrawRecord; last: DrawRecord } {
  const last = draws[0];
  const first = draws.at(-1);
  if (!first || !last) {
    throw new Error('Year archive without draws');
  }
  return { first, last };
}

function mostDrawnThisYear(draws: DrawRecord[]): { numbers: number[]; times: number } {
  const counts = new Map<number, number>();
  for (const draw of draws) {
    for (const number of draw.numbers) {
      counts.set(number, (counts.get(number) ?? 0) + 1);
    }
  }
  const times = Math.max(...counts.values());
  const numbers = [...counts.entries()]
    .filter(([, count]) => count === times)
    .map(([number]) => number)
    .sort((a, b) => a - b);
  return { numbers, times };
}

export const Route = createFileRoute('/resultados/$ano')({
  loader: ({ params }) => getYearArchiveFn({ data: { ano: params.ano } }),
  head: ({ loaderData }) => {
    if (!loaderData) return { meta: [{ title: 'Ano não encontrado' }], links: [] };
    const { year, draws } = loaderData;
    const { first, last } = yearBounds(draws);
    const accumulated = draws.filter((draw) => draw.sena.winners === 0).length;

    return buildPageMetadata({
      path: `/resultados/${year}`,
      title:
        draws.length === 1
          ? `Resultado da Mega-Sena ${year}: o único concurso do ano`
          : `Resultados da Mega-Sena ${year}: todos os ${formatNumber(draws.length)} concursos`,
      description: `${countLabel(draws.length, 'concurso', 'concursos')} da Mega-Sena em ${year}, do ${first.contestNumber} ao ${last.contestNumber}: dezenas, ganhadores e prêmios de cada sorteio. ${formatNumber(accumulated)} ${accumulated === 1 ? 'acumulou' : 'acumularam'}.`,
      absoluteTitle: true,
    });
  },
  component: YearResultsPage,
});

function YearResultsPage(): React.JSX.Element {
  const { year, draws, previousYear, nextYear, lastModified } = Route.useLoaderData();
  const { first, last } = yearBounds(draws);
  const path = `/resultados/${year}`;
  const breadcrumbs = breadcrumbsFor(year);
  const withWinner = draws.filter((draw) => draw.sena.winners > 0);
  const accumulated = draws.length - withWinner.length;
  const biggest = withWinner.reduce<DrawRecord | null>(
    (best, draw) => (best === null || draw.sena.prize > best.sena.prize ? draw : best),
    null
  );
  const top = mostDrawnThisYear(draws);
  const topListed = top.numbers.slice(0, TOP_NUMBERS_LISTED).map(dezena);

  return (
    <div className="space-y-16 lg:space-y-20">
      <PageJsonLd
        path={path}
        name={`Resultados da Mega-Sena em ${year}`}
        description={`Todos os concursos da Mega-Sena realizados em ${year}.`}
        breadcrumbs={breadcrumbs}
        type="CollectionPage"
        dateModified={lastModified}
      />
      <EdgeCacheable />

      <header className="space-y-5">
        <Breadcrumbs items={breadcrumbs} />
        <PageTitle>Resultados da Mega-Sena em {year}</PageTitle>
        <AnswerSummary>
          Em {year}, a Mega-Sena teve {countLabel(draws.length, 'concurso', 'concursos')}, do{' '}
          {first.contestNumber} ({formatDate(first.drawDate)}) ao {last.contestNumber} (
          {formatDate(last.drawDate)}).{' '}
          {countLabel(withWinner.length, 'concurso teve', 'concursos tiveram')} ganhador na sena e{' '}
          {formatNumber(accumulated)} {accumulated === 1 ? 'acumulou' : 'acumularam'}.
          {biggest
            ? ` O maior prêmio por aposta foi de ${formatCurrency(biggest.sena.prize)}, no concurso ${biggest.contestNumber}.`
            : ''}{' '}
          {top.numbers.length === 1
            ? `A dezena que mais saiu no ano foi ${topListed[0]} (${countLabel(top.times, 'vez', 'vezes')}).`
            : `As dezenas que mais saíram no ano foram ${joinPtBr(topListed)}${
                top.numbers.length > topListed.length ? ' e outras' : ''
              } (${countLabel(top.times, 'vez', 'vezes')} cada).`}
        </AnswerSummary>
        <SourceLine />
      </header>

      <section aria-labelledby="concursos" className="space-y-4">
        <SectionHeading id="concursos">Concursos de {year}</SectionHeading>
        <DrawsTable caption={`Concursos de ${year}`} draws={draws} />
      </section>

      <Pager
        label="Outros anos"
        previous={
          previousYear !== null
            ? {
                href: `/resultados/${previousYear}`,
                label: 'Ano anterior',
                detail: String(previousYear),
              }
            : null
        }
        next={
          nextYear !== null
            ? { href: `/resultados/${nextYear}`, label: 'Próximo ano', detail: String(nextYear) }
            : null
        }
      />

      <RandomnessNote />
    </div>
  );
}
