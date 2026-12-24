/** `/resultados/:year`: every draw of one year. */
import { yearPage as yearFacts, type Archive } from '../archive';
import { contests, date, dezenas, money, number, plural, times } from '../format';
import type { Page } from '../page';
import { DrawsTable, Note, Pager, Section, Title } from '../ui';

const TOP_NUMBERS_LISTED = 6;

export function yearPage(archive: Archive, year: number): Page | null {
  const facts = yearFacts(archive, year);
  if (!facts) return null;
  const { draws, previousYear, nextYear } = facts;
  const last = draws[0]!;
  const first = draws.at(-1)!;
  const won = draws.filter((draw) => !draw.accumulated);
  const accumulated = draws.length - won.length;
  const biggest = won.toSorted((a, b) => b.sena.prize - a.sena.prize)[0];

  const counts = [...Map.groupBy(draws.flatMap((draw) => draw.numbers), (value) => value)]
    .map(([value, found]) => ({ value, count: found.length }));
  const most = Math.max(...counts.map(({ count }) => count));
  const top = counts.filter(({ count }) => count === most).map(({ value }) => value).toSorted((a, b) => a - b);
  const listed = dezenas(top.slice(0, TOP_NUMBERS_LISTED));
  const rolled = `${number(accumulated)} ${accumulated === 1 ? 'acumulou' : 'acumularam'}`;

  return {
    path: `/resultados/${year}`,
    title: draws.length === 1
      ? `Resultado da Mega-Sena ${year}: o único concurso do ano`
      : `Resultados da Mega-Sena ${year}: todos os ${draws.length} concursos`,
    description: `${contests(draws.length)} da Mega-Sena em ${year}, do ${first.contestNumber} ao ${last.contestNumber}: dezenas, ganhadores e prêmios de cada sorteio. ${rolled}.`,
    name: String(year),
    parents: [['Resultados', '/resultados']],
    content: (
      <>
        <header class="stack">
          <Title text={`Resultados da Mega-Sena em ${year}`} />
          <p class="lead">
            Em {year}, a Mega-Sena teve {contests(draws.length)}, do {first.contestNumber} ({date(first.drawDate)}) ao{' '}
            {last.contestNumber} ({date(last.drawDate)}). {plural(won.length, 'concurso teve', 'concursos tiveram')} ganhador
            na sena e {rolled}.
            {biggest && ` O maior prêmio por aposta foi de ${money(biggest.sena.prize)}, no concurso ${biggest.contestNumber}.`}{' '}
            {top.length === 1
              ? `A dezena que mais saiu no ano foi ${listed} (${times(most)}).`
              : `As dezenas que mais saíram no ano foram ${listed}${top.length > TOP_NUMBERS_LISTED ? ' e outras' : ''} (${times(most)} cada).`}
          </p>
          <p class="source">Fonte: CAIXA Econômica Federal.</p>
        </header>
        <Section id="concursos" title={`Concursos de ${year}`}>
          <DrawsTable caption={`Concursos de ${year}`} draws={draws} />
        </Section>
        <Pager
          label="Outros anos"
          previous={previousYear !== null && ['Ano anterior', `/resultados/${previousYear}`, String(previousYear)]}
          next={nextYear !== null && ['Próximo ano', `/resultados/${nextYear}`, String(nextYear)]}
        />
        <Note />
      </>
    ),
  };
}
