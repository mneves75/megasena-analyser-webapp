/** `/numeros/:number`: one of the sixty numbers through the whole archive. */
import { numberPage as numberFacts, type Archive } from '../archive';
import { contests, date, dezena, fixed, number as count, percent, times } from '../format';
import type { Page } from '../page';
import { ContestLink, Facts, Field, Links, Note, NumberLink, Pager, Section, Source, Tiles, Title } from '../ui';

export function numberPage(archive: Archive, number: number): Page | null {
  const facts = numberFacts(archive, number);
  if (!facts) return null;
  const { frequency, rank, lastAppearance, averageInterval, longestGap, appearances, companions } = facts;
  const { contestNumber, drawsSince } = lastAppearance;
  const day = date(lastAppearance.drawDate);
  const total = archive.length;
  const share = percent(frequency, total);
  const padded = dezena(number);

  return {
    path: `/numeros/${number}`,
    title: `Número ${number} da Mega-Sena: saiu ${times(frequency)}, ${drawsSince === 0 ? 'inclusive no último concurso' : `atraso de ${contests(drawsSince)}`}`,
    description: `O número ${number} saiu ${times(frequency)} em ${contests(total)} da Mega-Sena (${share}), ${rank}º mais sorteado. Última vez no concurso ${contestNumber} (${day}).`,
    name: `Número ${number}`,
    parents: [['Números', '/numeros']],
    content: (
      <>
        <header class="stack">
          <Title text={`Número ${number} na Mega-Sena`} />
          <p class="lead">
            O número {number} saiu {times(frequency)} em {contests(total)} da Mega-Sena, ou seja, em {share} dos sorteios.
            A última vez foi no concurso {contestNumber}, em {day}
            {drawsSince === 0 ? ', o sorteio mais recente do arquivo.' : `; desde então, ${drawsSince === 1 ? 'passou-se' : 'passaram-se'} ${contests(drawsSince)}.`}
          </p>
          <Source through={archive.at(-1)!} />
        </header>
        <div class="pair">
          <Section id="indicadores" title={`Indicadores do número ${padded}`}>
            <Facts facts={[
              { term: 'Vezes sorteado', value: count(frequency), hint: `Se todos os números saíssem igualmente: ${fixed(total / 10, 1)} vezes.` },
              { term: 'Presença nos concursos', value: share, hint: 'Esperado para qualquer dezena: 10,0% (6 de 60).' },
              { term: 'Posição no ranking', value: `${rank}º de 60`, hint: '1º é o número que mais saiu.' },
              { term: 'Atraso atual', value: contests(drawsSince), hint: 'Concursos desde a última vez que saiu.' },
              { term: 'Intervalo médio', value: `${fixed(averageInterval, 1)} concursos`, hint: 'Média de concursos entre duas aparições.' },
              { term: 'Maior sequência sem sair', value: contests(longestGap) },
            ]} />
          </Section>
          <Section id="parceiras" title={`Dezenas que mais saíram junto com o ${padded}`}>
            <figure>
              <Field struck={companions.map((companion) => companion.number)} ring={number} label={`Dezenas que mais saíram junto com o ${padded}`} />
              <figcaption>O {padded} aparece com anel; as dezenas preenchidas são as que mais saíram no mesmo concurso que ele.</figcaption>
            </figure>
            <Tiles items={companions} cell={(companion) => <><NumberLink of={companion.number} /><small>{times(companion.count)}</small></>} />
          </Section>
        </div>
        <Section id="aparicoes" title="Últimas aparições">
          <Tiles items={appearances} cell={(draw) => <><ContestLink of={draw.contestNumber} /><small>{date(draw.drawDate)}</small></>} />
        </Section>
        <Pager
          label="Números vizinhos"
          previous={number > 1 && { label: 'Número anterior', path: `/numeros/${number - 1}`, name: dezena(number - 1) }}
          next={number < 60 && { label: 'Próximo número', path: `/numeros/${number + 1}`, name: dezena(number + 1) }}
        />
        <Links label="Mais estatísticas" links={[
          ['Todos os números de 01 a 60', '/numeros'],
          ['Estatísticas detalhadas', '/dashboard/statistics'],
          ['Resultados de todos os concursos', '/resultados'],
        ]} />
        <Note>
          Cada dezena tem sempre 10% de chance de sair em um concurso (6 de 60), não importa quantas vezes saiu antes.
          Frequência e atraso descrevem o passado.
        </Note>
      </>
    ),
  };
}
