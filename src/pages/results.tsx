/** `/resultados`: the latest draw, the ones before it and the way into every year. */
import { archiveIndex, type Archive } from '../archive';
import { contests, date, dezenas, money, number, senaOutcome } from '../format';
import { ORIGIN, url, type Page } from '../page';
import { DrawsTable, Facts, Field, Links, Note, Section, Source, Tiles, Title } from '../ui';

export const CAIXA_RULES = 'https://loterias.caixa.gov.br/Paginas/Mega-Sena.aspx';

export function resultsPage(archive: Archive): Page {
  const { recent, years } = archiveIndex(archive);
  const first = archive[0]!;
  const latest = archive.at(-1)!;
  const { contestNumber: contest, accumulatedValue: accumulated, nextEstimatedPrize: estimate } = latest;

  return {
    path: '/resultados',
    title: 'Resultados da Mega-Sena: último concurso e histórico',
    description: 'Resultado do último concurso da Mega-Sena e o arquivo completo de sorteios desde 1996, com dezenas, ganhadores e prêmios de cada concurso, organizado por ano.',
    name: 'Resultados',
    data: {
      '@type': 'Dataset',
      name: 'Resultados históricos da Mega-Sena',
      description: `Resultados dos ${number(archive.length)} concursos da Mega-Sena registrados no arquivo, com dezenas sorteadas, data do sorteio, número de apostas ganhadoras e prêmio por aposta na sena, quina e quadra, arrecadação e valor acumulado, conforme publicados pela CAIXA Econômica Federal.`,
      url: url('/resultados'),
      inLanguage: 'pt-BR',
      isAccessibleForFree: true,
      creator: { '@type': 'Organization', name: 'Mega-Sena Analyzer', url: ORIGIN },
      isBasedOn: CAIXA_RULES,
      temporalCoverage: `${first.drawDate}/${latest.drawDate}`,
      spatialCoverage: 'Brasil',
      variableMeasured: ['Dezenas sorteadas', 'Data do sorteio', 'Apostas ganhadoras por faixa', 'Prêmio por aposta ganhadora', 'Valor acumulado'],
    },
    content: (
      <>
        <div class="hero">
          <Title text="Resultados da Mega-Sena" />
          <Field struck={latest.numbers} label={`Dezenas sorteadas no concurso ${contest}`} />
          <div class="stack">
            <p class="lead">
              O resultado mais recente do arquivo é o do concurso {contest}, sorteado em {date(latest.drawDate)}:{' '}
              {dezenas(latest.numbers)}. {senaOutcome(latest)} O arquivo reúne {contests(archive.length)} desde{' '}
              {first.drawDate.slice(0, 4)}, com dados oficiais da CAIXA.
            </p>
            <p><a href={`/concurso/${contest}`}>Prêmios e análise do concurso {contest}</a></p>
            <Source through={latest} />
          </div>
        </div>
        {estimate !== null && (
          <Section id="proximo" title={`Próximo concurso: ${contest + 1}`}>
            <Facts facts={[
              { term: 'Prêmio estimado', value: money(estimate), hint: `Estimativa da CAIXA após o concurso ${contest}, não uma previsão deste site. O prêmio final depende da arrecadação.` },
              ...(latest.accumulated && accumulated !== null
                ? [{ term: 'Acumulado da sena', value: money(accumulated), hint: `Ninguém acertou as seis dezenas no concurso ${contest}.` }]
                : []),
            ]} />
          </Section>
        )}
        <Section id="recentes" title="Últimos concursos">
          <DrawsTable caption="Últimos concursos da Mega-Sena" draws={recent} />
        </Section>
        <Section id="anos" title="Resultados por ano">
          <Tiles items={years} cell={({ year, firstContest, lastContest }) => (
            <><a href={`/resultados/${year}`}>{year}</a><small>{firstContest}{lastContest > firstContest && ` a ${lastContest}`}</small></>
          )} />
          <p class="source">Abaixo de cada ano, o primeiro e o último concurso.</p>
        </Section>
        <Links label="Mais resultados" links={[
          ['Todas as edições da Mega da Virada', '/mega-da-virada'],
          ['Frequência de cada número', '/numeros'],
          ['Estatísticas detalhadas', '/dashboard/statistics'],
        ]} />
        <Note />
      </>
    ),
  };
}
