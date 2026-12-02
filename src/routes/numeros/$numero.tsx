import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { PageJsonLd } from '@/components/seo/page-json-ld';
import type { NumberProfile } from '@/lib/api/archive-contract';
import { buildPageMetadata } from '@/lib/seo/metadata';
import type { BreadcrumbItem } from '@/lib/seo/schemas';
import { cn, formatDate, formatNumber } from '@/lib/utils';
import { NumberField } from '@/components/number-field';
import { loadNumberProfile } from '@/src/lib/archive';
import { countLabel, dezena, formatDecimal, formatPercentPtBr } from '@/src/lib/format';
import { resolveIntegerParam } from '@/src/lib/route-params';
import {
  AnswerSummary,
  ArchiveFreshness,
  ArchiveLink,
  Breadcrumbs,
  FactList,
  PageTitle,
  Pager,
  RandomnessNote,
  SectionHeading,
  TableFrame,
  cellClass,
  inlineLinkClass,
  tableClass,
  thClass,
  type Fact,
} from '@/src/components/archive-ui';
import { EdgeCacheable } from '@/src/components/edge-cacheable';

const getNumberProfileFn = createServerFn({ method: 'GET' })
  .validator((raw: { numero: string }) => raw)
  .handler(async ({ data }): Promise<NumberProfile> => {
    const number = resolveIntegerParam(data.numero, 1, 60, (value) => `/numeros/${value}`);
    return loadNumberProfile(number);
  });

function breadcrumbsFor(number: number): BreadcrumbItem[] {
  return [
    { name: 'Início', url: '/' },
    { name: 'Números', url: '/numeros' },
    { name: `Número ${number}`, url: `/numeros/${number}` },
  ];
}

function titleFor({ number, frequency, lastAppearance }: NumberProfile): string {
  const prefix = `Número ${number} da Mega-Sena`;
  if (lastAppearance === null) {
    return `${prefix}: ainda não sorteado`;
  }
  const times = countLabel(frequency, 'vez', 'vezes');
  return lastAppearance.drawsSince === 0
    ? `${prefix}: saiu ${times}, inclusive no último concurso`
    : `${prefix}: saiu ${times}, atraso de ${countLabel(lastAppearance.drawsSince, 'concurso', 'concursos')}`;
}

function elapsedSince(draws: number): string {
  return `${draws === 1 ? 'passou-se' : 'passaram-se'} ${countLabel(draws, 'concurso', 'concursos')}`;
}

export const Route = createFileRoute('/numeros/$numero')({
  loader: ({ params }) => getNumberProfileFn({ data: { numero: params.numero } }),
  head: ({ loaderData }) => {
    if (!loaderData) return { meta: [{ title: 'Número não encontrado' }], links: [] };
    const { number, frequency, rank, lastAppearance, archive } = loaderData;
    const totalDraws = countLabel(archive.totalDraws, 'concurso', 'concursos');

    return buildPageMetadata({
      path: `/numeros/${number}`,
      title: titleFor(loaderData),
      description: lastAppearance
        ? `O número ${number} saiu ${countLabel(frequency, 'vez', 'vezes')} em ${totalDraws} da Mega-Sena (${formatPercentPtBr(
            frequency,
            archive.totalDraws
          )}), ${rank}º mais sorteado. Última vez no concurso ${lastAppearance.contestNumber} (${formatDate(
            lastAppearance.drawDate
          )}).`
        : `O número ${number} ainda não saiu em nenhum dos ${totalDraws} da Mega-Sena registrados. Veja a frequência de todos os números de 01 a 60.`,
      absoluteTitle: true,
    });
  },
  component: NumberPage,
});

function NumberPage(): React.JSX.Element {
  const profile = Route.useLoaderData();
  const {
    number,
    frequency,
    rank,
    lastAppearance,
    averageInterval,
    longestGap,
    appearances,
    companions,
    archive,
  } = profile;
  const path = `/numeros/${number}`;
  const breadcrumbs = breadcrumbsFor(number);

  const facts: Fact[] = [
    {
      term: 'Vezes sorteado',
      value: formatNumber(frequency),
      hint: `Se todos os números saíssem igualmente: ${formatDecimal(archive.totalDraws / 10)} vezes.`,
    },
    {
      term: 'Presença nos concursos',
      value: formatPercentPtBr(frequency, archive.totalDraws),
      hint: 'Esperado para qualquer dezena: 10,0% (6 de 60).',
    },
    {
      term: 'Posição no ranking',
      value: `${rank}º de 60`,
      hint: '1º é o número que mais saiu.',
    },
    {
      term: 'Atraso atual',
      value: lastAppearance ? countLabel(lastAppearance.drawsSince, 'concurso', 'concursos') : '—',
      hint: 'Concursos desde a última vez que saiu.',
    },
    {
      term: 'Intervalo médio',
      value: averageInterval === null ? '—' : `${formatDecimal(averageInterval)} concursos`,
      hint: 'Média de concursos entre duas aparições.',
    },
    {
      term: 'Maior sequência sem sair',
      value: longestGap === null ? '—' : countLabel(longestGap, 'concurso', 'concursos'),
    },
  ];

  return (
    <div className="space-y-16 lg:space-y-20">
      <PageJsonLd
        path={path}
        name={`Número ${number} na Mega-Sena`}
        description={`Frequência, atraso e histórico do número ${dezena(number)} na Mega-Sena.`}
        breadcrumbs={breadcrumbs}
        {...(archive.lastModified ? { dateModified: archive.lastModified } : {})}
      />
      <EdgeCacheable />

      <header className="space-y-5">
        <Breadcrumbs items={breadcrumbs} />
        <PageTitle>Número {number} na Mega-Sena</PageTitle>
        <AnswerSummary>
          {lastAppearance ? (
            <>
              O número {number} saiu {countLabel(frequency, 'vez', 'vezes')} em{' '}
              {countLabel(archive.totalDraws, 'concurso', 'concursos')} da Mega-Sena, ou seja, em{' '}
              {formatPercentPtBr(frequency, archive.totalDraws)} dos sorteios. A última vez foi no
              concurso {lastAppearance.contestNumber}, em {formatDate(lastAppearance.drawDate)}
              {lastAppearance.drawsSince === 0
                ? ', o sorteio mais recente do arquivo.'
                : `; desde então, ${elapsedSince(lastAppearance.drawsSince)}.`}
            </>
          ) : (
            <>
              O número {number} ainda não saiu em nenhum dos{' '}
              {countLabel(archive.totalDraws, 'concurso', 'concursos')} registrados.
            </>
          )}
        </AnswerSummary>
        <ArchiveFreshness archive={archive} />
      </header>

      <section aria-labelledby="indicadores" className="space-y-4">
        <SectionHeading id="indicadores">Indicadores do número {dezena(number)}</SectionHeading>
        <FactList facts={facts} />
      </section>

      {appearances.length > 0 ? (
        <section aria-labelledby="aparicoes" className="space-y-4">
          <SectionHeading id="aparicoes">Últimas aparições</SectionHeading>
          <TableFrame label={`Últimas vezes que o ${number} saiu`}>
            <table className={tableClass}>
              <caption className="sr-only">Últimas vezes que o {number} saiu</caption>
              <thead>
                <tr>
                  <th scope="col" className={thClass}>
                    Concurso
                  </th>
                  <th scope="col" className={thClass}>
                    Data
                  </th>
                </tr>
              </thead>
              <tbody>
                {appearances.map((appearance) => (
                  <tr key={appearance.contestNumber}>
                    <td className={cellClass}>
                      <ArchiveLink
                        href={`/concurso/${appearance.contestNumber}`}
                        className={inlineLinkClass}
                      >
                        {appearance.contestNumber}
                      </ArchiveLink>
                    </td>
                    <td className={cellClass}>{formatDate(appearance.drawDate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableFrame>
        </section>
      ) : null}

      {companions.length > 0 ? (
        <section aria-labelledby="parceiras" className="space-y-4">
          <SectionHeading id="parceiras">
            Dezenas que mais saíram junto com o {dezena(number)}
          </SectionHeading>
          <div className="grid gap-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-12">
            <figure className="space-y-3">
              <NumberField
                struck={companions.map((companion) => companion.number)}
                ringed={number}
                linked
                label={`Dezenas que mais saíram junto com o ${dezena(number)}`}
              />
              <figcaption className="text-sm text-muted-foreground">
                O {dezena(number)} aparece com anel; as dezenas preenchidas são as que mais saíram
                no mesmo concurso que ele.
              </figcaption>
            </figure>
            <ol className="self-start border-t-2 border-primary">
              {companions.map((companion) => (
                <li
                  key={companion.number}
                  className="flex items-baseline justify-between gap-4 border-b border-border py-2.5"
                >
                  <ArchiveLink
                    href={`/numeros/${companion.number}`}
                    className={cn(inlineLinkClass, 'font-condensed text-lg tabular-nums')}
                  >
                    {dezena(companion.number)}
                  </ArchiveLink>
                  <span className="tabular-nums text-muted-foreground">
                    {countLabel(companion.count, 'vez', 'vezes')}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </section>
      ) : null}

      <Pager
        label="Números vizinhos"
        previous={
          number > 1
            ? {
                href: `/numeros/${number - 1}`,
                label: 'Número anterior',
                detail: `Número ${number - 1}`,
              }
            : null
        }
        next={
          number < 60
            ? {
                href: `/numeros/${number + 1}`,
                label: 'Próximo número',
                detail: `Número ${number + 1}`,
              }
            : null
        }
      />

      <nav aria-label="Mais estatísticas" className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <ArchiveLink href="/numeros" className={inlineLinkClass}>
          Todos os números de 01 a 60
        </ArchiveLink>
        <ArchiveLink href="/dashboard/statistics" className={inlineLinkClass}>
          Estatísticas detalhadas
        </ArchiveLink>
        <ArchiveLink href="/resultados" className={inlineLinkClass}>
          Resultados de todos os concursos
        </ArchiveLink>
      </nav>

      <RandomnessNote>
        Cada dezena tem sempre 10% de chance de sair em um concurso (6 de 60), não importa quantas
        vezes saiu antes. Frequência e atraso descrevem o passado.
      </RandomnessNote>
    </div>
  );
}
