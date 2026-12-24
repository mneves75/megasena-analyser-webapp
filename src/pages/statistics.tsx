/** `/dashboard/statistics`: what the archive says about numbers in general. */
import type { Archive } from '../archive';
import { contests, date, dezenas, extreme, fixed, money, number, percent, plural, times } from '../format';
import { NAME, type Page } from '../page';
import {
  decades, delays, frequencies, pairs, parity, parityStats, patterns, primes, prizes, RECENT_DRAWS, streaks, sumStats, summary,
} from '../stats';
import { Columns, Facts, Note, Profile, Ranking, Section, Source, Table, Title } from '../ui';

const SECTIONS = [
  ['frequencia', 'Frequência'],
  ['atraso', 'Atraso'],
  ['faixas', 'Faixas'],
  ['pares', 'Pares'],
  ['paridade', 'Par e ímpar'],
  ['primos', 'Primos'],
  ['soma', 'Soma'],
  ['recentes', 'Recentes'],
  ['premios', 'Prêmios'],
] as const;

const SUM_BAND = 10;
/** "30,8%", and never "0,0%" for something that happened. */
const share = (part: number, whole: number) => (part > 0 && part / whole < 0.0005 ? '< 0,1%' : percent(part, whole));
const signed = (value: number) => `${value < 0 ? '−' : '+'}${fixed(Math.abs(value), 2)} p.p.`;

export function statisticsPage(archive: Archive): Page {
  const total = archive.length;
  const ranked = frequencies(archive);
  const byNumber = ranked.toSorted((a, b) => a.number - b.number);
  const waiting = Map.groupBy(delays(archive), (row) => row.delayCategory);
  const waitingFor = (name: string, category: 'recent' | 'normal' | 'overdue' | 'critical') => {
    const count = waiting.get(category)?.length ?? 0;
    return { name, value: count, text: String(count) };
  };
  const primeStats = primes(archive);
  const sums = sumStats(archive);
  const { p5, p25, p75, p95 } = sums.percentiles;
  const sumsBetween = (low: number, high: number) => sums.distribution
    .reduce((count, row) => count + (row.sum >= low && row.sum <= high ? row.count : 0), 0);
  const firstBand = sums.minSum - (sums.minSum % SUM_BAND);
  const sumBands = Array.from({ length: Math.ceil((sums.maxSum + 1 - firstBand) / SUM_BAND) }, (_, index) => {
    const start = firstBand + index * SUM_BAND;
    return sumsBetween(start, start + SUM_BAND - 1);
  });
  const absent = delays(archive).filter((row) => row.delayDraws >= RECENT_DRAWS).map((row) => row.number).toSorted((a, b) => a - b);
  const pattern = (wanted: string) => patterns(archive).find(({ type }) => type === wanted)!;
  const consecutive = pattern('consecutive');
  const allEven = pattern('all_even');
  const expected = fixed(total / 10, 1);

  return {
    path: '/dashboard/statistics',
    title: `Estatísticas da Mega-Sena: frequências e atrasos | ${NAME}`,
    description: 'Estatísticas completas da Mega-Sena: frequências, padrões, atrasos, faixas, pares frequentes, paridade, primos, soma e prêmio médio de cada dezena.',
    name: 'Estatísticas',
    parents: [['Painel', '/dashboard']],
    content: (
      <>
        <header class="stack">
          <Title text="Estatísticas da Mega-Sena" />
          <p class="lead">
            Em {contests(total)}, {extreme(ranked, 'mais', ['a dezena mais sorteada é a', 'as dezenas mais sorteadas são'])} e{' '}
            {extreme(ranked, 'menos', ['a menos sorteada é a', 'as menos sorteadas são'])}. Se todas saíssem igualmente, cada
            uma teria saído {expected} vezes.
          </p>
          <Source through={archive.at(-1)!} />
        </header>
        <nav class="sections" aria-label="Seções desta página">{SECTIONS.map(([id, name]) => <a href={`#${id}`}>{name}</a>)}</nav>

        <Section id="frequencia" title="Frequência de cada dezena">
          <Profile
            values={byNumber.map((row) => row.frequency)}
            line={total / 10}
            ends={['01', '60']}
            label={`Vezes que cada dezena de 01 a 60 foi sorteada: de ${ranked.at(-1)!.frequency} a ${ranked[0]!.frequency} vezes`}
          >
            Linha tracejada: {expected} vezes, a média se todas saíssem igualmente. Veja{' '}
            <a href="/numeros">os valores de cada número</a>.
          </Profile>
          <div class="pair">
            <div>
              <h3>Mais sorteadas</h3>
              <Ranking rows={ranked} value={(row) => row.frequency} detail={(row) => `${times(row.frequency)} · último no ${row.lastDrawnContest}`} />
            </div>
            <div>
              <h3>Menos sorteadas</h3>
              <Ranking rows={ranked.toReversed()} value={(row) => row.frequency} detail={(row) => `${times(row.frequency)} · último no ${row.lastDrawnContest}`} />
            </div>
          </div>
        </Section>

        <Section id="atraso" title="Atraso: há quantos concursos cada dezena não sai">
          <div class="pair">
            <div>
              <h3>Mais atrasadas</h3>
              <Ranking rows={delays(archive)} value={(row) => row.delayDraws} detail={(row) => `${contests(row.delayDraws)} · último no ${row.lastDrawnContest}`} />
            </div>
            <div>
              <h3>Dezenas por atraso</h3>
              <Columns bars={[
                waitingFor('Recente', 'recent'),
                waitingFor('Normal', 'normal'),
                waitingFor('Longo', 'overdue'),
                waitingFor('Muito longo', 'critical'),
              ]} />
              <p class="source">
                Recente: até 5 concursos. Normal: até o intervalo médio da própria dezena. Longo: até 50% acima dele. Muito
                longo: mais que isso.
              </p>
            </div>
          </div>
        </Section>

        <Section id="faixas" title="Distribuição por faixa">
          <Table caption="Dezenas sorteadas em cada faixa de dez números" rows={decades(archive)} columns={[
            { head: 'Faixa', width: 20, cell: (row) => row.decade.replace('-', ' a ') },
            { head: 'Saídas', width: 26, right: true, cell: (row) => <>{number(row.totalOccurrences)}<small>{fixed(row.percentage, 2)}%</small></> },
            { head: 'Desvio', width: 26, right: true, cell: (row) => signed(row.deviation) },
            { head: 'Mais sorteadas', width: 28, right: true, cell: (row) => dezenas(row.topNumbers.map((top) => top.number)) },
          ]} />
          <p class="source">Desvio em relação aos {fixed(100 / 6, 2)}% esperados para cada faixa.</p>
        </Section>

        <Section id="pares" title="Pares que mais saíram juntos">
          <Ranking rows={pairs(archive)} value={(row) => row.frequency} detail={(row) => `${times(row.frequency)} · ${fixed(row.correlation, 2)}× o esperado`} />
          <p class="source">O esperado considera quantas vezes cada dezena do par foi sorteada.</p>
        </Section>

        <Section id="paridade" title="Pares e ímpares">
          <Columns bars={parity(archive).toSorted((a, b) => a.evenCount - b.evenCount).map((row) => ({
            name: `${row.evenCount} / ${row.oddCount}`, value: row.occurrences, text: share(row.occurrences, total),
          }))} />
          <p>
            Cada coluna mostra quantos números pares e quantos ímpares o concurso teve. O mais comum é{' '}
            {parityStats(archive).mostCommon.evenCount} pares e {parityStats(archive).mostCommon.oddCount} ímpares, e{' '}
            {fixed(parityStats(archive).balancedPercentage, 2)}% dos concursos tiveram de 2 a 4 pares. Só com pares foram{' '}
            {contests(allEven.occurrences)}, o último em {date(allEven.lastSeen!)}.
          </p>
        </Section>

        <Section id="primos" title="Números primos">
          <p>
            {primeStats.totalPrimes} dos 60 números são primos. Cada concurso teve em média{' '}
            {fixed(primeStats.averagePrimesPerDraw, 2)} primos, e o mais comum foi ter {primeStats.mostCommonCount}.
          </p>
          <div class="pair">
            <div>
              <h3>Primos por concurso</h3>
              <Columns bars={primeStats.distribution.toSorted((a, b) => a.primeCount - b.primeCount).map((row) => ({
                name: String(row.primeCount), value: row.occurrences, text: share(row.occurrences, total),
              }))} />
            </div>
            <div>
              <h3>Primos mais sorteados</h3>
              <Ranking rows={primeStats.primeFrequencies} value={(row) => row.frequency} detail={(row) => times(row.frequency)} />
            </div>
          </div>
        </Section>

        <Section id="soma" title="Soma das seis dezenas">
          <Profile
            values={sumBands}
            ends={[String(sums.minSum), String(sums.maxSum)]}
            label={`Concursos por soma das seis dezenas, de ${sums.minSum} a ${sums.maxSum}, com a maior parte perto de ${sums.median}`}
          >
            {percent(sumsBetween(p25, p75), total)} dos concursos somaram entre {number(p25)} e {number(p75)};{' '}
            {percent(sumsBetween(p5, p95), total)}, entre {number(p5)} e {number(p95)}.
          </Profile>
          <Facts facts={[
            { term: 'Média', value: fixed(sums.mean, 2) },
            { term: 'Mediana', value: number(sums.median) },
            { term: 'Soma mais comum', value: sums.mode },
            { term: 'Desvio padrão', value: fixed(sums.stdDev, 2) },
          ]} />
        </Section>

        <Section id="recentes" title={`Os últimos ${RECENT_DRAWS} concursos`}>
          <h3>Dezenas acima da própria média</h3>
          <Ranking
            rows={streaks(archive).hotNumbers}
            value={(row) => row.streakIntensity}
            detail={(row) => `${plural(row.recentOccurrences, 'saída', 'saídas')} · ${fixed(row.streakIntensity, 2)}× a média`}
          />
          {absent.length > 0 && <p>{plural(absent.length, 'dezena não saiu', 'dezenas não saíram')}: {dezenas(absent)}.</p>}
          <p>
            {contests(consecutive.occurrences)} de {number(total)} tiveram dezenas consecutivas; o último foi em{' '}
            {date(consecutive.lastSeen!)}.
          </p>
          <Note>
            Cada sorteio é um evento independente. A frequência recente de um número não influencia sua probabilidade em
            sorteios futuros.
          </Note>
        </Section>

        <Section id="premios" title="Prêmio médio da sena por dezena">
          <div class="pair">
            <div>
              <h3>Acima da média</h3>
              <Ranking rows={prizes(archive).luckyNumbers} value={(row) => row.averagePrizeSena} detail={(row) => `${money(row.averagePrizeSena, 0)} · ${fixed(row.correlationScore, 2)}×`} />
            </div>
            <div>
              <h3>Abaixo da média</h3>
              <Ranking rows={prizes(archive).unluckyNumbers} value={(row) => row.averagePrizeSena} detail={(row) => `${money(row.averagePrizeSena, 0)} · ${fixed(row.correlationScore, 2)}×`} />
            </div>
          </div>
          <Note>
            Média dos concursos com ganhador em que a dezena saiu, comparada com a de todos ({money(summary(archive).averagePrizeSena, 0)}).
            O valor do prêmio depende do acúmulo e do número de ganhadores, não dos números sorteados: a diferença é
            coincidência.
          </Note>
        </Section>
      </>
    ),
  };
}
