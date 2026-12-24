/** `/dashboard/generator`: the form that `src/client/generator.ts` turns into bets, in the browser. */
import type { Archive } from '../archive';
import { money } from '../format';
import { limits, type Mode, type Strategy } from '../generator';
import { NAME, type Page } from '../page';
import { frequencies } from '../stats';
import { Facts, Field, Note, Section, Title } from '../ui';

const STRATEGIES: [Strategy, string][] = [
  ['balanced', 'Balanceada: mais e menos sorteadas'],
  ['hot', 'Quentes: as mais sorteadas'],
  ['cold', 'Frias: as menos sorteadas'],
  ['random', 'Aleatória: qualquer dezena'],
  ['fibonacci', 'Fibonacci: 1, 2, 3, 5, 8, 13…'],
];

const MODES: [Mode, string][] = [
  ['optimized', 'Otimizada: cobre mais, sobra menos'],
  ['simple', 'Só simples: 6 números cada'],
  ['mixed', 'Mista: 60% em uma múltipla'],
  ['multiple', 'Uma múltipla: de 7 a 20 números'],
];

const PRESETS = [10, 20, 50, 100, 200, 500];

const Options = ({ options }: { options: readonly (readonly [string, string])[] }) => (
  <>{options.map(([value, text]) => <option value={value}>{text}</option>)}</>
);

export function generatorPage(archive: Archive, script: string): Page {
  const { min, max } = limits('optimized');

  return {
    path: '/dashboard/generator',
    title: `Gerador de apostas da Mega-Sena por orçamento | ${NAME}`,
    description: 'Informe um orçamento e receba apostas da Mega-Sena, simples e múltiplas, que cobrem o máximo de dezenas com o mínimo de troco. Grátis, direto no navegador.',
    name: 'Gerador de apostas',
    parents: [['Painel', '/dashboard']],
    content: (
      <>
        <header class="stack">
          <Title text="Gerador de apostas da Mega-Sena" />
          <p class="lead">
            Divide o seu orçamento entre apostas simples e múltiplas, aqui no navegador. Nada é enviado ao site.
          </p>
        </header>
        <noscript><p class="note">O gerador precisa de JavaScript, que está desligado neste navegador.</p></noscript>
        {/* Its script stands right after it: the tool shows up full, before anything below it is drawn. */}
        <div id="tool" class="stack" hidden>
          <div class="pair">
            <form autocomplete="off" data-ranking={frequencies(archive).map(({ number }) => number).join()}>
              <label>
                Orçamento em reais
                <input name="budget" value="50,00" inputmode="decimal" enterkeyhint="done" maxlength={14} required aria-describedby="limits" />
              </label>
              <p id="limits" class="source">De {money(min / 100)} a {money(max / 100)}.</p>
              <div class="presets" role="group" aria-label="Valores rápidos">
                {PRESETS.map((value) => <button type="button" class="button quiet" value={value}>R$ {value}</button>)}
              </div>
              <label>Dezenas<select name="strategy"><Options options={STRATEGIES} /></select></label>
              <label>Divisão do orçamento<select name="mode"><Options options={MODES} /></select></label>
              <button class="button">Gerar outras apostas</button>
            </form>
            <div role="status">
              <Field struck={[]} label="Dezenas cobertas pelas apostas" />
              <Facts facts={['Apostas', 'Custo total', 'Sobra', 'Dezenas cobertas'].map((term) => ({ term, value: '' }))} />
            </div>
          </div>
          <Section id="apostas" title="Suas apostas">
            <ol class="bets" />
            <p><button type="button" class="button quiet" data-copy="Copiar todas">Copiar todas</button></p>
            <template>
              <li><span class="six" /><small /><button type="button" class="button quiet" data-copy="Copiar">Copiar</button></li>
            </template>
          </Section>
        </div>
        <script dangerouslySetInnerHTML={{ __html: script }} />
        <Note>
          Sorteios são aleatórios e independentes: nenhuma forma de escolher dezenas aumenta a chance de ganhar, e na média
          uma aposta devolve menos do que custa.
        </Note>
      </>
    ),
  };
}
