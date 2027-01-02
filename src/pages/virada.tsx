/** `/mega-da-virada`: every edition of the year-end special. */
import { megaDaVirada, type Archive, type Draw } from '../archive';
import { date, dezenas, extreme, money, NUMBERS, plural, senaOutcome, senaResult } from '../format';
import type { Page } from '../page';
import { ContestLink, Facts, Field, Heat, Links, Note, Numbers, SENA_RESULT, Section, Table } from '../ui';
import { CAIXA_RULES } from './results';

const winners = ({ sena }: Draw) => plural(sena.winners, 'aposta ganhadora', 'apostas ganhadoras');
const senaTotal = ({ sena }: Draw) => sena.prize * sena.winners;

export function viradaPage(archive: Archive): Page | null {
  const { editions } = megaDaVirada(archive);
  const latest = editions[0];
  const first = editions.at(-1);
  if (!latest || !first) return null;

  const highest = (value: (draw: Draw) => number) => editions.toSorted((a, b) => value(b.draw) - value(a.draw))[0]!;
  const topPrize = highest((draw) => draw.sena.prize);
  const topTotal = highest(senaTotal);
  const mostWinners = highest((draw) => draw.sena.winners);
  const freq = new Uint32Array(61);
  for (let i = 0; i < editions.length; i++) {
    const nums = editions[i]!.draw.numbers;
    for (let j = 0; j < 6; j++) freq[nums[j]!]!++;
  }
  const counts = NUMBERS.map((number) => ({ number, frequency: freq[number]! }));
  const never = counts.filter(({ frequency }) => frequency === 0).map(({ number }) => number);
  const contest = latest.draw.contestNumber;

  return {
    path: '/mega-da-virada',
    title: `Mega da Virada: resultados de todas as edições desde ${first.edition}`,
    description: 'Resultados de todas as edições da Mega da Virada: dezenas, apostas ganhadoras e prêmio de cada edição, as dezenas que mais saíram e as regras oficiais da CAIXA.',
    name: 'Mega da Virada',
    parents: [['Resultados', '/resultados']],
    content: (
      <>
        <div class="hero">
          <h1>Mega da Virada: todos os resultados</h1>
          <Field struck={latest.draw.numbers} label={`Dezenas sorteadas na Mega da Virada ${latest.edition}`} />
          <div class="stack">
            <p class="lead">
              A Mega da Virada mais recente do arquivo é a de {latest.edition}: concurso {contest}, sorteado em{' '}
              {date(latest.draw.drawDate)}, com as dezenas {dezenas(latest.draw.numbers)}. {senaOutcome(latest.draw)} O
              arquivo reúne {editions.length} edições, de {first.edition} a {latest.edition}
              {editions.every(({ draw }) => !draw.accumulated) && ', e todas tiveram apostas que acertaram as seis dezenas'}.
            </p>
            <p><a href={`/concurso/${contest}`}>Prêmios e análise do concurso {contest}</a></p>
            <p class="source">Fonte: CAIXA Econômica Federal.</p>
          </div>
        </div>
        <Section id="edicoes" title="Resultados de todas as edições">
          <Table caption="Resultados de todas as edições da Mega da Virada" rows={editions} columns={[
            { head: <>Edição<small>Concurso</small></>, width: 30, cell: ({ edition, draw }) => <>{edition}<small><ContestLink of={draw.contestNumber} /></small></> },
            {
              head: <>Dezenas<small>{SENA_RESULT}</small></>,
              width: 70,
              cell: ({ draw }) => <Numbers of={draw.numbers}>{senaResult(draw)}</Numbers>,
            },
          ]} />
        </Section>
        <Section id="recordes" title="Recordes da Mega da Virada">
          <Facts facts={[
            { term: 'Maior prêmio por aposta', value: money(topPrize.draw.sena.prize), hint: `Edição de ${topPrize.edition}, com ${winners(topPrize.draw)}.` },
            { term: 'Maior prêmio total da sena', value: money(senaTotal(topTotal.draw)), hint: `Edição de ${topTotal.edition}: prêmio por aposta vezes as apostas ganhadoras.` },
            { term: 'Mais apostas ganhadoras', value: mostWinners.draw.sena.winners, hint: `Edição de ${mostWinners.edition}, com ${money(mostWinners.draw.sena.prize)} para cada aposta.` },
          ]} />
        </Section>
        <Section id="dezenas" title="Dezenas que mais saíram na Mega da Virada">
          <p>
            {extreme(counts, 'mais', ['A dezena que mais saiu na Virada é a', 'As dezenas que mais saíram na Virada são'])}.
            {never.length > 0 && ` Nunca ${never.length === 1 ? 'saiu a dezena' : 'saíram as dezenas'} ${dezenas(never)}.`}
          </p>
          <Heat numbers={counts} label="Vezes que cada dezena saiu na Mega da Virada" />
          <Note>
            São só {editions.length} sorteios: uma dezena que saiu mais vezes na Virada não tem mais chance na próxima
            edição, e cada sorteio é independente.
          </Note>
        </Section>
        <Section id="regras" title="Como funciona a Mega da Virada">
          <p>
            Pelas regras da CAIXA, a Mega da Virada é o último concurso do ano com final 0 ou 5, sorteado em 31 de
            dezembro, com apostas próprias vendidas em novembro e dezembro. O prêmio principal não acumula: se ninguém
            acertar as seis dezenas, ele é dividido entre as apostas que acertaram cinco; sem quina, vai para a quadra.
          </p>
          <p>
            A sena da Virada recebe 90% do prêmio do próprio concurso e uma reserva formada ao longo do ano com 10% do
            prêmio bruto de cada concurso regular (<a href={CAIXA_RULES}>regras da Mega-Sena na CAIXA</a>).
          </p>
          {editions.filter(({ edition, draw }) => !draw.drawDate.startsWith(String(edition))).map(({ edition, draw }) => (
            <p>A edição de {edition} foi sorteada em {date(draw.drawDate)}, e não em 31 de dezembro.</p>
          ))}
          <p>
            O último concurso de 2008 (<a href="/concurso/1035">concurso 1035</a>, em 31/12/2008) não entra nesta lista:
            ninguém acertou as seis dezenas e o prêmio acumulou para o concurso 1036, como em um concurso comum.
          </p>
        </Section>
        <Links label="Mais resultados" links={[['Arquivo de resultados', '/resultados'], ['Frequência de todos os números', '/numeros']]} />
      </>
    ),
  };
}
