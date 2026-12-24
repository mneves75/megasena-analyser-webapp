/** Money in, bets out: nothing lost, nothing overspent, nothing repeated. */
import { expect, test } from 'bun:test';
import * as fc from 'fast-check';
import { money } from '../src/format';
import { generateBets, limits, parseBudget, price, type Mode, type Strategy } from '../src/generator';
import { NUMBERS } from './arbitrary';

const strategies = fc.constantFrom<Strategy[]>('balanced', 'hot', 'cold', 'random', 'fibonacci');
const forms = fc.constantFrom<Mode[]>('optimized', 'simple', 'mixed', 'multiple').chain((mode) => {
  const { min, max } = limits(mode);
  // Small budgets are where the rules pull against each other.
  const budget = fc.oneof(fc.integer({ min, max: 60_000 }), fc.integer({ min, max: Math.min(max, 500_000) }));
  return fc.record({ mode: fc.constant(mode), strategy: strategies, budget });
});
const rankings = fc.shuffledSubarray(NUMBERS, { minLength: 60 });

test('bets never cost more than the budget, and no number or bet repeats', async () => {
  await fc.assert(fc.property(forms, rankings, (form, ranking) => {
    const bets = generateBets(form, ranking);
    expect(bets.length).toBeGreaterThan(0);
    expect(bets.length).toBeLessThanOrEqual(200);
    expect(bets.reduce((total, { cost }) => total + cost, 0)).toBeLessThanOrEqual(form.budget);
    expect(new Set(bets.map(({ numbers }) => numbers.join())).size).toBe(bets.length);
    for (const { numbers, cost } of bets) {
      expect(cost).toBe(price(numbers.length));
      expect(numbers.every((number, index) => Number.isInteger(number) && number > (numbers[index - 1] ?? 0) && number <= 60)).toBe(true);
      if (form.mode === 'simple') expect(numbers).toHaveLength(6);
      if (form.mode === 'multiple') expect(numbers.length).toBeGreaterThan(6);
    }
  }), { numRuns: 60 });
});

test('a bet follows its strategy until the strategy runs out of combinations', async () => {
  await fc.assert(fc.property(forms, rankings, (form, ranking) => {
    const hot = new Set(ranking.slice(0, 30));
    for (const { numbers, completed } of generateBets(form, ranking).slice(0, 5)) {
      if (completed) continue;
      const hotOnes = numbers.filter((number) => hot.has(number)).length;
      if (form.strategy === 'hot') expect(hotOnes).toBe(numbers.length);
      if (form.strategy === 'cold') expect(hotOnes).toBe(0);
      if (form.strategy === 'balanced') expect(hotOnes).toBe(Math.ceil(numbers.length / 2));
      if (form.strategy === 'fibonacci') expect(numbers.filter((number) => [1, 2, 3, 5, 8, 13, 21, 34, 55].includes(number))).toHaveLength(Math.min(9, numbers.length));
    }
  }), { numRuns: 40 });
});

/** Every way to spend `units` or less on bets of these sizes, the plain way. */
function* waysToSpend(units: number, sizes: readonly number[]): Generator<number[]> {
  yield [];
  for (const [index, size] of sizes.entries()) {
    const cost = price(size) / price(6);
    if (cost <= units) for (const rest of waysToSpend(units - cost, sizes.slice(index))) yield [size, ...rest];
  }
}

/** First cover the most numbers, then spend the most, then make the fewest bets, then the largest. */
function worth(sizes: readonly number[]) {
  const total = sizes.reduce((sum, size) => sum + size, 0);
  return [Math.min(60, total), sizes.reduce((sum, size) => sum + price(size), 0), -sizes.length, total];
}
const isBetter = (a: readonly number[], b: readonly number[]) => (a.map((value, index) => value - b[index]!).find((difference) => difference !== 0) ?? 0) > 0;

test('the optimized division is the best of all possible ones', async () => {
  await fc.assert(fc.property(fc.integer({ min: 1, max: 60 }), (units) => {
    let best = worth([]);
    for (const sizes of waysToSpend(units, [6, 7, 8, 9])) {
      const candidate = worth(sizes);
      if (isBetter(candidate, best)) best = candidate;
    }
    const bets = generateBets({ budget: units * price(6) + 599, strategy: 'random', mode: 'optimized' }, NUMBERS);
    expect(worth(bets.map(({ numbers }) => numbers.length))).toEqual(best);
  }), { numRuns: 30 });
});

test('a budget is read however a Brazilian writes it, and nothing else is', async () => {
  await fc.assert(fc.property(fc.nat({ max: 10_000_000_00 }), (cents) => {
    const full = money(cents / 100);
    const plain = full.replace(/^R\$\s/, '');
    for (const text of [full, plain, plain.replaceAll('.', ''), (cents / 100).toFixed(2), ` ${plain} `, `R$${plain}`]) expect([text, parseBudget(text)]).toEqual([text, cents]);
    expect(parseBudget(String(Math.floor(cents / 100)))).toBe(cents - (cents % 100));
  }), { numRuns: 100 });
  for (const text of ['', ' ', 'R$', 'abc', '-5', '+5', '1e3', '0x10', '5,123', '1,234.56', '12.34.567', '1.23,4', '10,00,00', '５', '10 20', 'NaN', 'Infinity']) expect([text, parseBudget(text)]).toEqual([text, null]);
});
