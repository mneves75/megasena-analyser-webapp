/** `/numeros`: the sixty numbers side by side. */
import { numberSummaries, type Archive } from '../archive';
import { contests, extreme, percent, times } from '../format';
import type { Page } from '../page';
import { delays, frequencies } from '../stats';
import { ContestLink, Heat, Note, NumberLink, Ranking, Section, Source, Table, Title } from '../ui';

export function numbersPage(archive: Archive): Page {
  const numbers = numberSummaries(archive);
  const max = frequencies(archive)[0]!.frequency;

  return {
    path: '/numeros',
    title: 'Números da Mega-Sena: frequência e atraso de 1 a 60',
    description: 'Frequência, posição no ranking e atraso de cada número da Mega-Sena, de 01 a 60, calculados sobre todos os concursos. Veja os mais e os menos sorteados.',
    name: 'Números',
    content: (
      <>
        <header class="stack">
          <Title text={'Números de 1\u00a0a\u00a060 da Mega-Sena'} />
          <p class="lead">
            Em {contests(archive.length)}, {extreme(numbers, 'mais', ['o mais sorteado é o', 'os mais sorteados são'])} e{' '}
            {extreme(numbers, 'menos', ['o menos sorteado é o', 'os menos sorteados são'])}.
          </p>
          <Source through={archive.at(-1)!} />
        </header>
        <Section id="grade" title="Escolha um número">
          <Heat numbers={numbers} label="Frequência de cada número de 01 a 60" />
        </Section>
        <div class="pair">
          <Section id="mais-sorteados" title="Números mais sorteados">
            <Ranking rows={frequencies(archive)} value={(row) => row.frequency} detail={(row) => times(row.frequency)} />
          </Section>
          <Section id="mais-atrasados" title="Números mais atrasados">
            <Ranking rows={delays(archive)} value={(row) => row.delayDraws} detail={(row) => contests(row.delayDraws)} />
          </Section>
        </div>
        <p>
          O atraso não muda a chance do próximo sorteio: em todo concurso, cada dezena tem 10% de chance de sair. As
          listas descrevem o histórico; não são palpites.
        </p>
        <Section id="tabela" title="Frequência e atraso de cada número">
          <Table caption="Frequência e atraso dos números de 1 a 60" rows={numbers} columns={[
            { head: 'Número', width: 22, cell: (row) => <NumberLink of={row.number} /> },
            {
              head: 'Vezes',
              width: 44,
              cell: (row) => (
                <>
                  <span class="bar">{row.frequency}<meter aria-hidden="true" max={max} value={row.frequency} /></span>
                  <small>{percent(row.frequency, archive.length)} · {row.rank}º lugar</small>
                </>
              ),
            },
            {
              head: 'Atraso',
              width: 34,
              right: true,
              cell: ({ lastAppearance: last }) => <>{last.drawsSince}<small>último no <ContestLink of={last.contestNumber} /></small></>,
            },
          ]} />
        </Section>
        <Note>
          Cada dezena tem sempre 10% de chance de sair em um concurso (6 de 60). Diferenças de frequência entre os
          números são esperadas em sorteios aleatórios e não indicam tendência.
        </Note>
      </>
    ),
  };
}
