/** `/resultados/:year`: every draw of one year. */
import { yearPage as yearFacts, type Archive } from '../archive';
import { contests, date, dezenas, money, plural, senaOutcome, times } from '../format';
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
  const biggest = won.toSorted((a, b) => b.sena.prize - a.sena.prize)[0];

  const freq = new Uint32Array(61);
  let most = 0;
  for (let i = 0; i < draws.length; i++) {
    const nums = draws[i]!.numbers;
    for (let j = 0; j < 6; j++) {
      const c = ++freq[nums[j]!]!;
      if (c > most) most = c;
    }
  }
  const top: number[] = [];
  for (let n = 1; n <= 60; n++) if (freq[n] === most) top.push(n);
  const listed = dezenas(top.slice(0, TOP_NUMBERS_LISTED));
  const only = draws.length === 1;
  const rolledCount = draws.length - won.length;
  const rolled = rolledCount === 0 ? 'nenhum acumulou' : plural(rolledCount, 'acumulou', 'acumularam');
  const rolledSentence = rolledCount === 0 ? 'Nenhum acumulou.' : `${rolled}.`;

  return {
    path: `/resultados/${year}`,
    title: only
      ? `Resultado da Mega-Sena ${year}: concurso ${first.contestNumber}`
      : `Resultados da Mega-Sena ${year}: todos os ${draws.length} concursos`,
    description: only
      ? `${contests(1)} da Mega-Sena em ${year}, o ${first.contestNumber}: dezenas, ganhadores e prêmios do sorteio. ${senaOutcome(first)}`
      : `${contests(draws.length)} da Mega-Sena em ${year}, do ${first.contestNumber} ao ${last.contestNumber}: dezenas, ganhadores e prêmios de cada sorteio. ${rolledSentence}`,
    name: String(year),
    parents: [['Resultados', '/resultados']],
    content: (
      <>
        <header class="stack">
          <Title text={`Resultados da Mega-Sena em ${year}`} />
          <p class="lead">
            {only ? (
              <>Em {year}, a Mega-Sena teve {contests(1)}, o {first.contestNumber} ({date(first.drawDate)}). {senaOutcome(first)}</>
            ) : (
              <>
                Em {year}, a Mega-Sena teve {contests(draws.length)}, do {first.contestNumber} ({date(first.drawDate)})
                ao {last.contestNumber} ({date(last.drawDate)}). {plural(won.length, 'concurso teve', 'concursos tiveram')} ganhador
                na sena e {rolled}.
                {biggest && ` O maior prêmio por aposta foi de ${money(biggest.sena.prize)}, no concurso ${biggest.contestNumber}.`}{' '}
                {top.length === 1
                  ? `A dezena que mais saiu no ano foi ${listed} (${times(most)}).`
                  : `As dezenas que mais saíram no ano foram ${listed}${top.length > TOP_NUMBERS_LISTED ? ' e outras' : ''} (${times(most)} cada).`}
              </>
            )}
          </p>
          <p class="source">Fonte: CAIXA Econômica Federal.</p>
        </header>
        <Section id="concursos" title={`Concursos de ${year}`}>
          <DrawsTable caption={`Concursos de ${year}`} draws={draws} />
        </Section>
        <Pager
          label="Outros anos"
          previous={previousYear !== null && { label: 'Ano anterior', path: `/resultados/${previousYear}`, name: previousYear }}
          next={nextYear !== null && { label: 'Próximo ano', path: `/resultados/${nextYear}`, name: nextYear }}
        />
        <Note />
      </>
    ),
  };
}
