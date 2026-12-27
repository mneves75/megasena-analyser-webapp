/** `/concurso/:number`: one draw, its prizes and how its numbers stood at that moment. */
import { drawPage, total, type Archive, type Tier } from '../archive';
import { contests, date, dezena, dezenas, list, money, number, plural, senaOutcome, weekday } from '../format';
import type { Page } from '../page';
import { PRIMES } from '../stats';
import { ContestLink, Facts, Field, Links, Note, NumberLink, Pager, Section, Table, Title } from '../ui';

export function contestPage(archive: Archive, contest: number): Page | null {
  const page = drawPage(archive, contest);
  if (!page) return null;
  const { draw, previous, next, numberHistory, sumContext, megaDaViradaEdition: edition } = page;
  const { numbers } = draw;
  const year = draw.drawDate.slice(0, 4);
  const day = date(draw.drawDate);
  const joined = numbers.map(dezena).join('-');
  const heading = edition === null ? `Resultado da Mega-Sena ${contest}` : `Resultado da Mega da Virada ${edition} (concurso ${contest})`;

  const even = numbers.filter((value) => value % 2 === 0).length;
  const low = numbers.filter((value) => value <= 30).length;
  const primes = numbers.filter((value) => PRIMES.includes(value));
  const repeated = numbers.filter((value) => previous?.numbers.includes(value));
  const starts = numbers.filter((value) => numbers.includes(value + 1) && !numbers.includes(value - 1));
  const ends = numbers.filter((value) => numbers.includes(value - 1) && !numbers.includes(value + 1));
  const runs = starts.map((start, index) => `${dezena(start)}–${dezena(ends[index]!)}`);
  const comeback = numberHistory.reduce((longest, entry) => (
    (entry.previous?.drawsBetween ?? 0) > (longest.previous?.drawsBetween ?? 0) ? entry : longest));

  const tiers: { name: string; hits: number; tier: Tier; none: string }[] = [
    { name: 'Sena', hits: 6, tier: draw.sena, none: 'Acumulou' },
    { name: 'Quina', hits: 5, tier: draw.quina, none: '—' },
    { name: 'Quadra', hits: 4, tier: draw.quadra, none: '—' },
  ];
  const amounts = [
    ['Arrecadação total', draw.totalCollection],
    [`Acumulado para o concurso ${contest + 1}`, draw.accumulated ? draw.accumulatedValue : null],
    [`Estimativa para o concurso ${contest + 1}`, draw.nextEstimatedPrize],
  ] as const;

  return {
    path: `/concurso/${contest}`,
    title: edition === null ? `${heading} (${day}): ${joined}` : `${heading}: ${joined}`,
    description: `${edition === null ? `Resultado do concurso ${contest} da Mega-Sena` : `Mega da Virada ${edition}, concurso ${contest}`} (${day}): ${dezenas(numbers)}. ${senaOutcome(draw)}`,
    name: `Concurso ${contest}`,
    parents: [['Resultados', '/resultados'], [year, `/resultados/${year}`]],
    image: { path: `/concurso/${contest}/opengraph-image`, alt: `Dezenas sorteadas no concurso ${contest} da Mega-Sena: ${dezenas(numbers)}` },
    content: (
      <>
        <div class="hero">
          <Title text={heading} />
          <Field struck={numbers} label={`Dezenas sorteadas no concurso ${contest}`} />
          <div class="stack">
            <p class="lead">
              {edition === null ? `O concurso ${contest} da Mega-Sena foi sorteado` : `O concurso ${contest} foi a Mega da Virada ${edition}, sorteada`}{' '}
              em {day}, {weekday(draw.drawDate)}. As dezenas sorteadas foram {dezenas(numbers)}. {senaOutcome(draw)}
              {comeback.previous && comeback.previous.drawsBetween > 0
                && ` A dezena ${dezena(comeback.number)} voltou depois de ${contests(comeback.previous.drawsBetween)} sem sair.`}
              {draw.nextEstimatedPrize !== null
                && ` A estimativa de prêmio para o concurso ${contest + 1} ${next ? 'era' : 'é'} de ${money(draw.nextEstimatedPrize)}.`}
            </p>
            <p class="source">Fonte: CAIXA Econômica Federal.</p>
          </div>
        </div>
        <div class="pair">
          <Section id="premiacao" title="Premiação">
            {/* The shares leave room for a prize above a billion, in a wide font on a narrow phone. */}
            <Table caption={`Premiação do concurso ${contest}: apostas ganhadoras em cada faixa e o prêmio de cada uma`} rows={tiers} columns={[
              { head: 'Faixa', width: 19, cell: ({ name, hits }) => <>{name}<small>{hits} acertos</small></> },
              { head: 'Apostas', width: 24, right: true, cell: ({ tier }) => number(tier.winners) },
              { head: 'Prêmio por aposta', width: 57, right: true, cell: ({ tier, none }) => (tier.winners === 0 ? none : money(tier.prize)) },
            ]} />
            <Facts facts={amounts.flatMap(([term, amount]) => (amount === null ? [] : [{ term, value: money(amount) }]))} />
          </Section>
          <Section id="analise" title="Análise do sorteio">
            <Facts facts={[
              {
                term: 'Soma das dezenas',
                value: total(numbers),
                hint: previous ? `${number(sumContext.lowerSum)} de ${plural(sumContext.earlierDraws, 'concurso anterior teve', 'concursos anteriores tiveram')} soma menor.` : undefined,
              },
              { term: 'Pares e ímpares', value: `${plural(even, 'par', 'pares')} · ${plural(6 - even, 'ímpar', 'ímpares')}` },
              { term: 'Baixas e altas', value: `${plural(low, 'baixa', 'baixas')} · ${plural(6 - low, 'alta', 'altas')}`, hint: 'Baixas vão de 01 a 30; altas, de 31 a 60.' },
              { term: 'Números primos', value: primes.length === 0 ? 'Nenhum' : `${primes.length} (${dezenas(primes)})` },
              { term: 'Repetidas do concurso anterior', value: !previous ? '—' : dezenas(repeated) || 'Nenhuma', hint: previous ? undefined : 'Este é o primeiro concurso do arquivo.' },
              { term: 'Dezenas consecutivas', value: list(runs) || 'Nenhuma' },
            ]} />
          </Section>
        </div>
        <Section id="historico" title="As dezenas no histórico até este concurso">
          <p>Quantas vezes cada dezena tinha saído até o concurso {contest}, e há quantos concursos ela não aparecia antes deste sorteio.</p>
          <Table caption={`Histórico das dezenas até o concurso ${contest}`} rows={numberHistory} columns={[
            { head: 'Dezena', width: 17, cell: (entry) => <NumberLink of={entry.number} /> },
            { head: 'Vezes sorteada', width: 23, right: true, cell: (entry) => number(entry.timesDrawn) },
            {
              head: 'Aparição anterior',
              width: 35,
              cell: ({ previous: before }) => (before ? <><ContestLink of={before.contestNumber} /><small>{date(before.drawDate)}</small></> : 'Primeira vez'),
            },
            { head: 'Concursos sem sair', width: 25, right: true, cell: ({ previous: before }) => (before ? number(before.drawsBetween) : '—') },
          ]} />
        </Section>
        <Pager
          label="Concursos vizinhos"
          previous={previous && { label: 'Concurso anterior', path: `/concurso/${previous.contestNumber}`, name: previous.contestNumber }}
          next={next && { label: 'Próximo concurso', path: `/concurso/${next.contestNumber}`, name: next.contestNumber }}
        />
        <Links label="Mais resultados" links={[
          edition !== null && ['Todas as edições da Mega da Virada', '/mega-da-virada'],
          [`Todos os concursos de ${year}`, `/resultados/${year}`],
          ['Arquivo de resultados', '/resultados'],
          ['Frequência de todos os números', '/numeros'],
        ]} />
        <Note />
      </>
    ),
  };
}
