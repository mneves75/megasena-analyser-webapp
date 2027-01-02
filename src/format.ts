/**
 * How the site writes dates, amounts and counts, in Brazilian Portuguese. Not with `Intl`: its first
 * use takes some 20 ms, more than a whole page, in every Worker that starts and every browser.
 */
import type { Draw } from './archive';

const WEEKDAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

/** "1.234,0": always the same number of decimals, so a column lines up. */
export const fixed = (value: number, digits: 0 | 1 | 2) => value.toFixed(digits).replace('.', ',').replaceAll(/\B(?=(?:\d{3})+(?:,|$))/g, '.');
/** "3.099" and "183,07": no more decimals than the value has, up to two. */
export const number = (value: number) => fixed(value, 2).replace(/,?0{1,2}$/, '');
/** "R$ 1.234,50", which never breaks after the sign. An average has no cents. */
export const money = (value: number, digits: 0 | 2 = 2) => `R$\u00a0${fixed(value, digits)}`;
/** 24.2 for 483 of 2000. Rounded once and as a whole number: 24.15 itself is a little less than that in binary. */
export const percentage = (part: number, whole: number, digits: 0 | 1 | 2) => Math.round((part * 100 * 10 ** digits) / whole) / 10 ** digits;
/** "11,8%" */
export const percent = (part: number, whole: number, digits: 0 | 1 | 2 = 1) => `${fixed(percentage(part, whole, digits), digits)}%`;

/** "2026-12-15" as "15/12/2026" */
export const date = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
/** "terça-feira" */
export const weekday = (iso: string) => WEEKDAYS[new Date(iso).getUTCDay()]!;
/** Whether a text is a day that exists, written like "2026-12-15". */
export const isDay = (text: string) => new Date(text).toJSON()?.slice(0, 10) === text;

/** The numbers of the game. */
export const NUMBERS: readonly number[] = Array.from({ length: 60 }, (_, index) => index + 1);
/** Mega-Sena numbers always have two digits. */
export const dezena = (value: number) => (value < 10 ? `0${value}` : `${value}`);
export const dezenas = (values: readonly number[]) => list(values.map(dezena));

/** "a", "a e b", "a, b e c" */
export const list = (items: readonly string[]) =>
  (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} e ${items.at(-1)}`);

/** "1 vez", "365 vezes". A line never ends between the count and what it counts. */
export const plural = (count: number, one: string, many: string) => `${number(count)}\u00a0${count === 1 ? one : many}`;
export const times = (count: number) => plural(count, 'vez', 'vezes');
export const contests = (count: number) => plural(count, 'concurso', 'concursos');

/** One sentence about the main prize of a draw. */
export function senaOutcome({ sena: { winners, prize } }: Draw): string {
  if (winners === 0) return 'Acumulou: nenhuma aposta acertou as seis dezenas.';
  return `${plural(winners, 'aposta acertou as seis dezenas e recebeu', 'apostas acertaram as seis dezenas e receberam')} ${money(prize)}${winners === 1 ? '' : ' cada'}.`;
}

/** The main prize of a draw, for a table cell. */
export const senaPrize = ({ sena }: Pick<Draw, 'sena'>) => (sena.winners === 0 ? 'Acumulou' : money(sena.prize));

/** "R$ 3.902.486,14 · 2 apostas": what each winning bet received, and how many there were. */
export const senaResult = (draw: Pick<Draw, 'sena'>) =>
  draw.sena.winners === 0 ? senaPrize(draw) : `${senaPrize(draw)} · ${plural(draw.sena.winners, 'aposta', 'apostas')}`;

/** "o mais sorteado é o 10 (365 vezes)", or every number that shares the place. */
export function extreme(
  numbers: readonly { number: number; frequency: number }[],
  degree: 'mais' | 'menos',
  [one, many]: readonly [string, string],
): string {
  const frequency = Math[degree === 'mais' ? 'max' : 'min'](...numbers.map((entry) => entry.frequency));
  const tied = numbers.filter((entry) => entry.frequency === frequency).map((entry) => dezena(entry.number));
  return tied.length === 1 ? `${one} ${tied[0]} (${times(frequency)})` : `${many} ${list(tied)} (${times(frequency)} cada)`;
}
