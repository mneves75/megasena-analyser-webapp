/** `/`: the latest draw, what the site is and the questions people ask. */
import type { Archive } from '../archive';
import { contests, date, extreme, senaPrize } from '../format';
import { NAME, ORIGIN, url, type Page } from '../page';
import { frequencies } from '../stats';
import { Facts, Field, Source, Title } from '../ui';

export function homePage(archive: Archive): Page {
  const latest = archive.at(-1)!;
  const contest = latest.contestNumber;

  const questions = [
    ['O Mega-Sena Analyzer aumenta minhas chances de ganhar?', (
      <>
        Não. A Mega-Sena é puramente aleatória e cada sorteio é independente. Nenhuma análise estatística pode prever
        resultados futuros. A ferramenta é educacional e recreativa.
      </>
    )],
    ['De onde vêm os dados dos sorteios?', (
      <>
        Da CAIXA Econômica Federal, a fonte oficial dos resultados das loterias brasileiras. A base é atualizada
        periodicamente, não em tempo real.
      </>
    )],
    ['Onde vejo o resultado de um concurso da Mega-Sena?', (
      <>
        Em <a href="/resultados">Resultados</a>, que mostra o concurso mais recente do arquivo e todos os anteriores,
        organizados por ano. Cada concurso tem uma página própria com as dezenas sorteadas, os ganhadores e o prêmio de
        cada faixa.
      </>
    )],
    ['Qual número mais saiu na Mega-Sena?', (
      <>
        Em {contests(archive.length)}, {extreme(frequencies(archive), 'mais', ['o que mais saiu foi o', 'os que mais saíram foram'])}.
        A página <a href="/numeros">Números</a> mostra a frequência, a posição no ranking e o atraso de cada um. As
        diferenças são esperadas em sorteios aleatórios e não indicam que um número tem mais chance no próximo concurso.
      </>
    )],
    ['Como funciona o gerador de apostas?', (
      <>
        Você informa um orçamento, e o <a href="/dashboard/generator">gerador</a> o divide entre apostas simples (6
        números) e múltiplas (de 7 a 20 números) para cobrir o máximo de dezenas e deixar o mínimo de troco. Ele não aumenta
        a chance de ganhar.
      </>
    )],
    ['O serviço é gratuito?', 'Sim. Não cobramos por nenhuma funcionalidade nem exigimos cadastro.'],
  ] as const;

  return {
    path: '/',
    title: `${NAME}: resultados, estatísticas e gerador de apostas`,
    description: 'Resultados de todos os concursos da Mega-Sena, frequência e atraso de cada número e gerador de apostas por orçamento. Grátis, com dados oficiais da CAIXA.',
    data: {
      '@type': 'WebSite',
      name: NAME,
      url: url('/'),
      inLanguage: 'pt-BR',
      publisher: { '@type': 'Organization', name: NAME, url: ORIGIN, logo: url('/apple-icon.png') },
    },
    content: (
      <>
        <div class="hero">
          <Title text="Resultados e estatísticas da Mega-Sena desde 1996" />
          <Field struck={latest.numbers} label={`Dezenas sorteadas no concurso ${contest}`} />
          <div class="stack">
            <p class="lead">Concurso {contest}, sorteado em {date(latest.drawDate)}.</p>
            <Facts facts={[{ term: 'Prêmio da sena', value: senaPrize(latest) }]} />
            <p><a href={`/concurso/${contest}`}>Ganhadores e rateio do concurso {contest}</a></p>
            <p class="actions">
              <a class="button" href="/resultados">Ver resultados</a>
              <a class="button quiet" href="/dashboard/generator">Gerar apostas</a>
            </p>
            <Source through={latest} />
          </div>
        </div>
        <div class="pair">
          <section id="sobre">
            <h2>O que é o {NAME}?</h2>
            <p>
              É uma ferramenta gratuita que reúne todos os sorteios da Mega-Sena, com dados oficiais da CAIXA. Ela mostra a
              frequência e o atraso de cada número, a distribuição dos resultados e um gerador que divide um orçamento em
              apostas.
            </p>
            <p>
              Foi feita para fins educacionais e recreativos e não prevê nada: cada sorteio é um evento independente. Veja{' '}
              <a href="/about">como os dados são calculados</a> e os <a href="/terms">termos de uso</a>.
            </p>
            <p class="note">Nada aqui aumenta suas chances de ganhar. A Mega-Sena é puramente aleatória. Jogue com responsabilidade.</p>
          </section>
          <section id="perguntas">
            <h2>Perguntas frequentes</h2>
            {questions.map(([question, answer]) => <details><summary>{question}</summary><p>{answer}</p></details>)}
          </section>
        </div>
      </>
    ),
  };
}
