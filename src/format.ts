/** How the site writes dates, amounts and counts, in Brazilian Portuguese. */
import type { Draw } from './archive';

const decimals = (minimum: number, maximum = minimum) =>
  new Intl.NumberFormat('pt-BR', { minimumFractionDigits: minimum, maximumFractionDigits: maximum });
const fixedDecimals = [decimals(0), decimals(1), decimals(2)] as const;
const upToTwoDecimals = decimals(0, 2);
const reais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const weekdays = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' });

/** "R$ 1.234,50" */
export const money = (value: number) => reais.format(value);
/** "3.099" and "183,07": no more decimals than the value has, up to two. */
export const number = (value: number) => upToTwoDecimals.format(value);
/** "10,0": always the same number of decimals, so a column lines up. */
export const fixed = (value: number, digits: 0 | 1 | 2) => fixedDecimals[digits].format(value);
/** "11,8%" */
export const percent = (part: number, whole: number, digits: 0 | 1 | 2 = 1) => `${fixed((part / whole) * 100, digits)}%`;

/** "2026-12-15" as "15/12/2026" */
export const date = (iso: string) => iso.split('-').toReversed().join('/');
/** "terça-feira" */
export const weekday = (iso: string) => weekdays.format(new Date(iso));
/** Whether a text is a day that exists, written like "2026-12-15". */
export const isDay = (text: string) => new Date(text).toJSON()?.slice(0, 10) === text;

/** Mega-Sena numbers always have two digits. */
export const dezena = (value: number) => String(value).padStart(2, '0');
export const dezenas = (values: readonly number[]) => list(values.map(dezena));

/** "a", "a e b", "a, b e c" */
export const list = (items: readonly string[]) =>
  (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} e ${items.at(-1)}`);

/** "1 vez", "365 vezes" */
export const plural = (count: number, one: string, many: string) => `${number(count)} ${count === 1 ? one : many}`;
export const times = (count: number) => plural(count, 'vez', 'vezes');
export const contests = (count: number) => plural(count, 'concurso', 'concursos');

/** One sentence about the main prize of a draw. */
export function senaOutcome({ sena: { winners, prize } }: Draw): string {
  if (winners === 0) return 'Acumulou: nenhuma aposta acertou as seis dezenas.';
  return winners === 1
    ? `1 aposta acertou as seis dezenas e recebeu ${money(prize)}.`
    : `${number(winners)} apostas acertaram as seis dezenas e receberam ${money(prize)} cada.`;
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
