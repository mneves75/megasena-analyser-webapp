/** `/dashboard`: the archive at a glance. */
import type { Archive } from '../archive';
import { contests, date, dezenas, fixed, money, number, percent, plural, senaOutcome, times } from '../format';
import { NAME, type Page } from '../page';
import { frequencies, streaks, summary } from '../stats';
import { DrawsTable, Facts, Links, Note, Ranking, Section, Source, Title } from '../ui';

export function dashboardPage(archive: Archive): Page {
  const latest = archive.at(-1)!;
  const { accumulatedCount, averagePrizeSena } = summary(archive);

  return {
    path: '/dashboard',
    title: `Painel da Mega-Sena: último sorteio e destaques | ${NAME}`,
    description: 'Painel da Mega-Sena com o último sorteio do arquivo, números mais e menos frequentes, números em alta e taxa de acumulação, com dados oficiais da CAIXA.',
    name: 'Painel',
    content: (
      <>
        <header class="stack">
          <Title text="Painel da Mega-Sena" />
          <p class="lead">
            O último sorteio do arquivo é o do <a href={`/concurso/${latest.contestNumber}`}>concurso {latest.contestNumber}</a>,
            de {date(latest.drawDate)}: {dezenas(latest.numbers)}. {senaOutcome(latest)}
          </p>
          <Source through={latest} />
        </header>
        <Section id="arquivo" title="O arquivo em números">
          <Facts facts={[
            { term: 'Concursos registrados', value: number(archive.length) },
            { term: 'Concursos que acumularam', value: percent(accumulatedCount, archive.length), hint: `${contests(accumulatedCount)} sem ganhador na sena.` },
            { term: 'Prêmio médio da sena', value: money(averagePrizeSena, 0), hint: 'Por aposta, nos concursos com ganhador.' },
          ]} />
        </Section>
        <div class="pair">
          <Section id="mais-sorteados" title="Mais sorteados">
            <Ranking rows={frequencies(archive)} value={(row) => row.frequency} detail={(row) => times(row.frequency)} />
          </Section>
          <Section id="menos-sorteados" title="Menos sorteados">
            <Ranking rows={frequencies(archive).toReversed()} value={(row) => row.frequency} detail={(row) => times(row.frequency)} />
          </Section>
        </div>
        <div class="pair">
          <Section id="em-alta" title="Em alta nos últimos 10 concursos">
            <Ranking
              rows={streaks(archive).hotNumbers}
              value={(row) => row.streakIntensity}
              detail={(row) => `${plural(row.recentOccurrences, 'saída', 'saídas')} · ${fixed(row.streakIntensity, 1)}× a média`}
            />
            <p class="source">Comparação com a média histórica da própria dezena.</p>
          </Section>
          <Section id="ultimos" title="Últimos concursos">
            <DrawsTable caption="Últimos concursos" draws={archive.slice(-5).toReversed()} />
          </Section>
        </div>
        <Links label="Mais dados" links={[
          ['/dashboard/statistics', 'Estatísticas detalhadas'],
          ['/numeros', 'Frequência de cada número'],
          ['/resultados', 'Arquivo de resultados'],
        ]} />
        <Note />
      </>
    ),
  };
}
