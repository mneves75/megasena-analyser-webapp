/** `/about`: where the data comes from and how every figure is calculated. */
import { NAME, type Page } from '../page';
import { Title } from '../ui';
import { CAIXA_RULES } from './results';

const SECURITY_EMAIL = 'security@megasena-analyzer.com.br';

export const aboutPage = (): Page => ({
  path: '/about',
  title: `Sobre o projeto e a metodologia | ${NAME}`,
  description: 'Conheça o Mega-Sena Analyzer: ferramenta gratuita de análise estatística da Mega-Sena. Dados oficiais da CAIXA, metodologia transparente e código aberto.',
  name: 'Sobre',
  content: (
    <article class="prose">
      <Title text={`Sobre o ${NAME}`} />
      <p class="lead">
        O {NAME} é uma ferramenta gratuita de análise estatística dos sorteios da Mega-Sena, feita para fins educacionais e
        recreativos. É um projeto independente, sem vínculo com a Caixa Econômica Federal ou com operadores de loterias.
      </p>

      <h2>Fonte dos dados</h2>
      <p>
        Todos os sorteios vêm da <strong>CAIXA Econômica Federal</strong>, a fonte oficial dos resultados das loterias
        brasileiras. O arquivo vai do primeiro concurso, em 1996, até o mais recente incluído na última atualização.
      </p>
      <p>
        A base não é atualizada em tempo real: as páginas de resultados e de números informam até qual concurso os dados
        vão, e a página de cada concurso mostra apenas aquele sorteio.
      </p>

      <h2>Como calculamos</h2>
      <p>
        As páginas de <a href="/resultados">resultados</a>, de cada concurso, de cada <a href="/numeros">número</a> e as{' '}
        <a href="/dashboard/statistics">estatísticas</a> são geradas a partir do mesmo arquivo de sorteios, com estas
        definições:
      </p>
      <ul>
        <li>
          <strong>Frequência:</strong> quantas vezes o número foi sorteado em todos os concursos do arquivo. A posição no
          ranking vai de 1º (o que mais saiu) a 60º; números com a mesma frequência dividem a posição.
        </li>
        <li><strong>Atraso:</strong> quantos concursos aconteceram desde a última vez que o número saiu.</li>
        <li><strong>Intervalo médio:</strong> a média de concursos entre duas aparições.</li>
        <li><strong>Maior sequência sem sair:</strong> o maior número de concursos seguidos em que ele não apareceu.</li>
        <li>
          <strong>Histórico na página de um concurso:</strong> conta apenas os concursos até aquele sorteio. Por isso a página
          de um concurso antigo mostra os números como estavam naquele dia e não muda quando novos sorteios são incluídos.
        </li>
        <li>
          <strong>Soma, paridade, baixas e altas, primos:</strong> características descritivas das seis dezenas. A comparação
          da soma usa apenas os concursos anteriores.
        </li>
        <li>
          <strong>Faixas:</strong> as dezenas de 01 a 60 em seis grupos de dez, comparados com os 16,67% esperados para cada
          grupo.
        </li>
        <li>
          <strong>Pares:</strong> quantas vezes dois números saíram no mesmo concurso, comparado com o esperado pela
          frequência de cada um.
        </li>
        <li>
          <strong>Gerador de apostas:</strong> um algoritmo de programação dinâmica divide o orçamento entre apostas simples e
          múltiplas para cobrir o máximo de dezenas da estratégia escolhida, gastar o máximo do orçamento e usar o mínimo de
          apostas, nessa ordem.
        </li>
      </ul>

      <h2>Previsão de loteria é impossível</h2>
      <p>
        A Mega-Sena é um jogo puramente aleatório. Cada sorteio é um evento independente e o passado não influencia o futuro.
        Nenhuma análise estatística, por mais sofisticada, pode prever os números que serão sorteados. Padrões históricos são
        coincidências, não tendências.
      </p>
      <p>
        Segundo a CAIXA, o prêmio bruto corresponde a 43,79% da arrecadação de cada concurso (<a href={CAIXA_RULES}>regras da
        Mega-Sena</a>). Na média, portanto, cada real apostado devolve menos da metade em prêmios. Jogue com responsabilidade e
        apenas valores que você pode perder.
      </p>

      <h2>Correções</h2>
      <p>
        A fonte de verdade é o resultado oficial publicado pela CAIXA. Se algum número, data ou valor de prêmio deste site
        divergir dele, a informação da CAIXA prevalece e a correção entra na próxima atualização da base.
      </p>

      <h2>Código e contato</h2>
      <p>
        O código é aberto, com a licença Apache 2.0. Para informar uma divergência ou um problema de segurança, escreva para{' '}
        <a href={`mailto:${SECURITY_EMAIL}`}>{SECURITY_EMAIL}</a>.
      </p>
    </article>
  ),
});
