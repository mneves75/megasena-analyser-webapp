/** `/terms`: the terms of use. */
import { NAME, type Page } from '../page';

export const termsPage = (): Page => ({
  path: '/terms',
  title: `Termos de Uso | ${NAME}`,
  description: 'Termos de uso do Mega-Sena Analyzer. Ferramenta de visualização de dados históricos para fins educacionais. Não aumenta chances de ganhar.',
  name: 'Termos de uso',
  content: (
    <article class="prose">
      <h1>Termos de Uso</h1>
      <p class="source">Última atualização: 3 de dezembro de 2025</p>
      <p class="note">
        <strong>Esta ferramenta NÃO aumenta suas chances de ganhar na loteria.</strong> A Mega-Sena é um jogo puramente
        aleatório. Cada sorteio é independente. Padrões históricos não predizem resultados futuros. Todas as combinações têm
        exatamente a mesma probabilidade.
      </p>

      <h2>1. O que é esta ferramenta</h2>
      <p>
        O {NAME} é uma ferramenta de visualização de dados históricos da Mega-Sena para fins educacionais e recreativos.
        Oferece:
      </p>
      <ul>
        <li>Estatísticas de frequência de números sorteados</li>
        <li>Visualização de padrões históricos</li>
        <li>Geração de combinações aleatórias para apostas</li>
      </ul>

      <h2>2. O que esta ferramenta NÃO é</h2>
      <ul>
        <li>NÃO é um sistema de previsão de resultados</li>
        <li>NÃO é uma estratégia para aumentar chances de ganhar</li>
        <li>NÃO possui nenhum algoritmo capaz de prever números</li>
        <li>NÃO tem vínculo com a Caixa Econômica Federal</li>
      </ul>

      <h2>3. Sua responsabilidade</h2>
      <p>Ao usar esta ferramenta, você declara que:</p>
      <ul>
        <li>Tem 18&nbsp;anos ou mais</li>
        <li>Entende que loteria é jogo de azar</li>
        <li>Aceita total responsabilidade por suas decisões de apostas</li>
        <li>Apostará apenas valores que pode perder</li>
      </ul>

      <h2>4. Isenção de responsabilidade</h2>
      <p>
        O serviço é fornecido “como está” (as is), sem garantias de qualquer tipo. NÃO nos responsabilizamos por:
      </p>
      <ul>
        <li>Perdas financeiras de qualquer natureza</li>
        <li>Decisões de apostas baseadas nas informações exibidas</li>
        <li>Interpretação incorreta das estatísticas</li>
        <li>Indisponibilidade ou erros da plataforma</li>
        <li>Danos diretos, indiretos ou consequenciais</li>
      </ul>

      <h2>5. Jogo responsável</h2>
      <p>Se você ou alguém próximo está enfrentando problemas com jogos de azar:</p>
      <ul>
        <li><strong>CVV:</strong> <a href="tel:188">188</a> (24h, gratuito)</li>
        <li><strong>Jogadores Anônimos:</strong> <a href="https://www.jogadoresanonimos.com.br">jogadoresanonimos.com.br</a></li>
      </ul>

      <h2>6. Alterações</h2>
      <p>
        Estes termos podem ser alterados a qualquer momento. O uso continuado da plataforma após alterações constitui
        aceitação dos novos termos.
      </p>

      <h2>7. Lei aplicável</h2>
      <p>Estes termos são regidos pelas leis da República Federativa do Brasil.</p>
      <p>Ao utilizar o {NAME}, você confirma ter lido e concordado com estes termos.</p>
    </article>
  ),
});
