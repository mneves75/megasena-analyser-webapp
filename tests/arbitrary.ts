/** Random archives for the property tests: any numbers, days, winners and amounts that CAIXA could publish. */
import * as fc from 'fast-check';
import { megaDaViradaEdition, type Archive } from '../src/archive';

const DAY = 86_400_000;
export const NUMBERS = Array.from({ length: 60 }, (_, index) => index + 1);

const amount = fc.integer({ min: 1, max: 100_000_000_000 }).map((cents) => cents / 100);
const maybeAmount = fc.option(amount, { nil: null });
const paid = fc.record({ winners: fc.integer({ min: 1, max: 20_000 }), prize: amount });
const tier = fc.oneof(fc.constant({ winners: 0, prize: 0 }), paid);

const ascending = (numbers: readonly number[]) => numbers.toSorted((a, b) => a - b);
const six = fc.uniqueArray(fc.constantFrom(...NUMBERS), { minLength: 6, maxLength: 6 });
/** Ten draws in which every number comes up once. */
const everyNumber = fc.shuffledSubarray(NUMBERS, { minLength: 60 })
  .map((all) => Array.from({ length: 10 }, (_, index) => all.slice(index * 6, index * 6 + 6)));

/** The last day is often around New Year, where years end and the Mega da Virada is drawn. */
const lastDay = fc.oneof(
  fc.constantFrom('2008-12-31', '2009-12-31', '2025-12-31', '2026-01-01', '2026-01-03'),
  fc.integer({ min: 0, max: 10_000 }).map((days) => new Date(Date.UTC(2000, 0, 1) + days * DAY).toISOString().slice(0, 10)),
);

/** Like the real one: no gaps, days that only advance, and every number drawn at least twice. */
export const archives: fc.Arbitrary<Archive> = fc.tuple(everyNumber, everyNumber, fc.array(six, { maxLength: 20 }), lastDay).chain(([first, second, more, last]) => {
  const numbers = [...first, ...second, ...more].map(ascending);
  const details = fc.record({ sena: tier, quina: tier, quadra: paid, accumulatedValue: maybeAmount, nextEstimatedPrize: maybeAmount, totalCollection: maybeAmount, wait: fc.integer({ min: 1, max: 20 }) });
  return fc.array(details, { minLength: numbers.length, maxLength: numbers.length }).map((all) => {
    let time = Date.parse(last);
    return all.map(({ wait, ...draw }, index) => {
      const position = numbers.length - 1 - index;
      const drawDate = new Date(time).toISOString().slice(0, 10);
      time -= wait * DAY;
      const contest = { contestNumber: position + 1, drawDate };
      // The Mega da Virada never rolls over.
      const sena = megaDaViradaEdition(contest) === null || draw.sena.winners > 0 ? draw.sena : { winners: 1, prize: 0.01 };
      return { ...draw, ...contest, sena, numbers: numbers[position]!, accumulated: sena.winners === 0 };
    }).toReversed();
  });
});
