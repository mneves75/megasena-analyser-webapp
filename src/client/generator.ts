/**
 * The bet generator in the visitor's browser. The bets on screen are always the answer to the
 * last valid form; there is nothing to load, so there is no other state.
 */
import { dezena, money, plural } from '../format';
import { generateBets, limits, parseBudget, type Bet, type Mode, type Strategy } from '../generator';
import { beginCopy, completeCopy, createClipboardState, expireCopy, invalidateCopy } from './clipboard';

const tool = document.querySelector<HTMLElement>('#tool')!;
const form = tool.querySelector('form')!;
const budget = form.querySelector<HTMLInputElement>('[name=budget]')!;
const rangeHint = form.querySelector('small')!;
const list = tool.querySelector('.bets')!;
const row = tool.querySelector('template')!;
const facts = tool.querySelectorAll('dd');
const cells = tool.querySelectorAll('.field li');
/** Tells a screen reader what the button that was pressed answers. */
const spoken = tool.querySelector('output')!;
const ranking = form.dataset['ranking']!.split(',').map(Number);

const reais = (cents: number) => money(cents / 100);

function describe({ numbers, cost, completed }: Bet): string {
  const kind = numbers.length === 6 ? 'Simples' : `Múltipla de ${numbers.length} números`;
  return `${kind} · ${reais(cost)}${completed ? ' · completada com outras dezenas' : ''}`;
}

function show(bets: readonly Bet[], cents: number): void {
  // "Copiado" was said of the bets that leave now, and any pending write belongs to them too.
  invalidateCopy(clipboard);
  clearTimeout(answerTimer);
  endAnswer();
  const multiple = bets.filter(({ numbers }) => numbers.length > 6).length;
  const simple = bets.length - multiple;
  const cost = bets.reduce((total, bet) => total + bet.cost, 0);
  const covered = new Set(bets.flatMap(({ numbers }) => numbers));

  [
    [simple > 0 && `${simple} simples`, multiple > 0 && plural(multiple, 'múltipla', 'múltiplas')].filter(Boolean).join(' e '),
    reais(cost),
    reais(cents - cost),
    `${covered.size} de 60`,
  ].forEach((text, index) => { facts[index]!.textContent = text; });

  cells.forEach((cell, index) => {
    const struck = covered.has(index + 1);
    cell.classList.toggle('struck', struck);
    cell.ariaHidden = struck ? null : 'true';
  });

  list.replaceChildren(...bets.map((bet) => {
    const item = document.importNode(row.content, true);
    item.querySelector('.six')!.textContent = bet.numbers.map(dezena).join(' ');
    item.querySelector('small')!.textContent = describe(bet);
    return item;
  }));
}

function generate(): void {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the two lists of the form have these values and no others
  const { strategy, mode } = Object.fromEntries(new FormData(form)) as { strategy: Strategy; mode: Mode };
  const { min, max } = limits(mode);
  const range = `De ${reais(min)} a ${reais(max)}.`;
  rangeHint.textContent = range;
  const cents = parseBudget(budget.value);
  const valid = cents !== null && cents >= min && cents <= max;
  // The browser shows this message when an invalid form is sent.
  budget.setCustomValidity(valid ? '' : `Informe um valor. ${range}`);
  if (valid) show(generateBets({ budget: cents, strategy, mode }, ranking), cents);
}

/** Gives the last button that was pressed its name back. One answer ends before the next begins. */
const clipboard = createClipboardState<HTMLButtonElement>();
let endAnswer = () => {};
let answerTimer = 0;

async function copy(button: HTMLButtonElement): Promise<void> {
  const from = button.closest('li') ?? list;
  const text = [...from.querySelectorAll('.six')].map((numbers) => numbers.textContent).join('\n');
  const token = beginCopy(clipboard);
  let ok = true;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    ok = false;
  }
  if (!button.isConnected) return;
  const feedback = completeCopy(clipboard, token, button, ok);
  if (!feedback) return;
  clearTimeout(answerTimer);
  endAnswer();
  // The answer is shorter than the name, and the button keeps its size.
  button.style.width = getComputedStyle(button).width;
  button.textContent = feedback.answer;
  spoken.textContent = feedback.spoken;
  endAnswer = () => {
    spoken.textContent = '';
    button.textContent = button.dataset['copy']!;
    button.style.width = '';
  };
  answerTimer = window.setTimeout(() => {
    if (expireCopy(clipboard, token)) endAnswer();
  }, 2000);
}

form.addEventListener('input', generate);
// The next amount replaces the last one, which nobody has to delete with a thumb. Safari places the caret after `focus`.
budget.addEventListener('focus', () => setTimeout(() => budget.select()));
form.addEventListener('submit', (event) => {
  event.preventDefault();
  generate();
});
tool.addEventListener('click', ({ target }) => {
  const button = target instanceof Element && target.closest('button');
  if (!button) return;
  if (button.dataset['copy']) void copy(button);
  if (!button.value) return;
  budget.value = `${button.value},00`;
  generate();
});

generate();
tool.hidden = false;
