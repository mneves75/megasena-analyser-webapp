/** Money in, bets out: nothing lost, nothing overspent, nothing repeated. */
import { expect, test } from 'bun:test';
import * as fc from 'fast-check';
import { money, NUMBERS } from '../src/format';
import { generateBets, limits, parseBudget, price, type Mode, type Strategy } from '../src/generator';

const strategies = fc.constantFrom<Strategy[]>('balanced', 'hot', 'cold', 'random', 'fibonacci');
const forms = fc.constantFrom<Mode[]>('optimized', 'simple', 'mixed', 'multiple').chain((mode) => {
  const { min, max } = limits(mode);
  // Small budgets are where the rules pull against each other.
  const budget = fc.oneof(fc.integer({ min, max: 60_000 }), fc.integer({ min, max: Math.min(max, 500_000) }));
  return fc.record({ mode: fc.constant(mode), strategy: strategies, budget });
});
const rankings = fc.shuffledSubarray(NUMBERS, { minLength: 60 });

/** The numbers each strategy takes from. */
const ownNumbers = (strategy: Strategy, ranking: readonly number[]): readonly number[] => ({
  balanced: NUMBERS, random: NUMBERS, hot: ranking.slice(0, 30), cold: ranking.slice(30), fibonacci: [1, 2, 3, 5, 8, 13, 21, 34, 55],
})[strategy];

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

test('bets cover all they can of their strategy, and say when they had to take a number from outside', async () => {
  await fc.assert(fc.property(forms, rankings, (form, ranking) => {
    const own = ownNumbers(form.strategy, ranking);
    const bets = generateBets(form, ranking);
    const room = bets.reduce((total, { numbers }) => total + numbers.length, 0);
    expect(new Set(bets.flatMap(({ numbers }) => numbers)).intersection(new Set(own)).size).toBe(Math.min(own.length, room));

    bets.forEach(({ numbers, completed }, index) => {
      const outside = numbers.filter((number) => !own.includes(number)).length;
      expect(completed).toBe(outside > 0);
      // One is enough for hundreds of new combinations.
      if (index < 5) expect(outside).toBeLessThanOrEqual(Math.max(1, numbers.length - own.length));
      const half = numbers.length / 2;
      if (form.strategy === 'balanced') expect([Math.floor(half), Math.ceil(half)]).toContain(numbers.filter((number) => ranking.indexOf(number) < 30).length);
    });
  }), { numRuns: 60 });
});

/** Every way to spend `units` or less on bets of these sizes, the plain way. */
function* waysToSpend(units: number, sizes: readonly number[]): Generator<number[]> {
  yield [];
  for (const [index, size] of sizes.entries()) {
    const cost = price(size) / price(6);
    if (cost <= units) for (const rest of waysToSpend(units - cost, sizes.slice(index))) yield [size, ...rest];
  }
}

/** First cover the most numbers of the strategy, then spend the most, then make the fewest bets, then the largest. */
function worth(sizes: readonly number[], own: number) {
  const total = sizes.reduce((sum, size) => sum + size, 0);
  return [Math.min(own, total), sizes.reduce((sum, size) => sum + price(size), 0), -sizes.length, total];
}
const isBetter = (a: readonly number[], b: readonly number[]) => (a.map((value, index) => value - b[index]!).find((difference) => difference !== 0) ?? 0) > 0;

test('the optimized division is the best of all possible ones', async () => {
  await fc.assert(fc.property(fc.integer({ min: 1, max: 60 }), strategies, (units, strategy) => {
    const own = ownNumbers(strategy, NUMBERS).length;
    let best = worth([], own);
    for (const sizes of waysToSpend(units, [6, 7, 8, 9])) {
      const candidate = worth(sizes, own);
      if (isBetter(candidate, best)) best = candidate;
    }
    const bets = generateBets({ budget: units * price(6) + 599, strategy, mode: 'optimized' }, NUMBERS);
    expect(worth(bets.map(({ numbers }) => numbers.length), own)).toEqual(best);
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
