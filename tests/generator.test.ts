/** Money in, bets out: nothing lost, nothing overspent, nothing repeated. */
import { expect, test } from 'bun:test';
import * as fc from 'fast-check';
import { money, NUMBERS } from '../src/format';
import { generateBets, limits, parseBudget, price, type Mode, type Strategy } from '../src/generator';

const strategies = fc.constantFrom<Strategy[]>('balanced', 'hot', 'cold', 'random', 'fibonacci');
const forms = fc.constantFrom<Mode[]>('optimized', 'simple', 'mixed', 'multiple').chain((mode) => {
  const { min, max } = limits(mode);
  // Small budgets are where the rules pull against each other.
  const budget = fc.oneof(fc.integer({ min, max: 60_000 }), fc.integer({ min, max }));
  return fc.record({ mode: fc.constant(mode), strategy: strategies, budget });
});
const rankings = fc.shuffledSubarray(NUMBERS, { minLength: 60 });

const count = <T>(items: readonly T[], matches: (item: T) => boolean) => items.filter(matches).length;

/** How many different bets of `size` numbers there are among `from`. */
const combinations = (from: number, size: number): number => (size === 0 ? 1 : (combinations(from - 1, size - 1) * from) / size);

/** The numbers each strategy takes from. */
const ownNumbers = (strategy: Strategy, ranking: readonly number[]): readonly number[] => ({
  balanced: NUMBERS, random: NUMBERS, hot: ranking.slice(0, 30), cold: ranking.slice(30), fibonacci: [1, 2, 3, 5, 8, 13, 21, 34, 55],
})[strategy];

test('bets never cost more than the budget, and no game of six is paid for twice', async () => {
  await fc.assert(fc.property(forms, rankings, (form, ranking) => {
    const bets = generateBets(form, ranking);
    expect(bets.length).toBeGreaterThan(0);
    expect(bets.length).toBeLessThanOrEqual(200);
    expect(bets.reduce((total, { cost }) => total + cost, 0)).toBeLessThanOrEqual(form.budget);
    bets.forEach(({ numbers }, index) => {
      const twice = bets.slice(0, index).filter((earlier) => count(numbers, (number) => earlier.numbers.includes(number)) >= 6);
      expect([numbers, ...twice.map((bet) => bet.numbers)]).toEqual([numbers]);
    });
    if (form.mode === 'simple') expect(bets.map(({ numbers }) => numbers.length)).toEqual(Array(Math.floor(form.budget / price(6))).fill(6));
    for (const { numbers, cost } of bets) {
      expect(cost).toBe(price(numbers.length));
      expect(numbers.every((number, index) => Number.isInteger(number) && number > (numbers[index - 1] ?? 0) && number <= 60)).toBe(true);
      if (form.mode === 'multiple') expect(numbers.length).toBeGreaterThan(6);
    }
  }), {
    numRuns: 60,
    examples: [
      [{ mode: 'optimized', strategy: 'fibonacci', budget: 50_000 }, [...NUMBERS]],
      [{ mode: 'optimized', strategy: 'fibonacci', budget: 2_000_000 }, [...NUMBERS]],
      [{ mode: 'mixed', strategy: 'hot', budget: 10_000_000 }, [...NUMBERS]],
    ],
  });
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
      // Simple bets stay in the strategy while new ones are easy to find there, and after that one number
      // from outside is enough for thousands. Beside a multiple one, a bet may repeat only five of its numbers.
      const isEasy = index < combinations(own.length, 6) / 4;
      const most = bets.every((bet) => bet.numbers.length === 6) ? Number(!isEasy) : numbers.length - 4;
      expect(outside).toBeLessThanOrEqual(index === 0 ? Math.max(0, numbers.length - own.length) : most);
      const half = numbers.length / 2;
      if (form.strategy === 'balanced') expect([Math.floor(half), Math.ceil(half)]).toContain(numbers.filter((number) => ranking.indexOf(number) < 30).length);
    });
  }), {
    numRuns: 60,
    // Six bets of seven and three of six just cover the sixty numbers, if the halves take turns with the seventh.
    examples: [[{ mode: 'optimized', strategy: 'balanced', budget: 27_000 }, [...NUMBERS]]],
  });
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

test.each<Strategy>(['fibonacci', 'hot', 'random'])('the optimized division is the best of all possible ones for %s', (strategy) => {
  const own = ownNumbers(strategy, NUMBERS).length;
  // A bet of ten numbers costs more than any of these budgets.
  const ways = Map.groupBy(waysToSpend(100, [6, 7, 8, 9]), (sizes) => sizes.reduce((sum, size) => sum + price(size), 0) / price(6));
  let best = worth([], own);
  for (let units = 1; units <= 100; units++) {
    for (const candidate of ways.get(units)!.map((sizes) => worth(sizes, own))) if (isBetter(candidate, best)) best = candidate;
    const bets = generateBets({ budget: units * price(6) + 599, strategy, mode: 'optimized' }, NUMBERS);
    expect([units, ...worth(bets.map(({ numbers }) => numbers.length), own)]).toEqual([units, ...best]);
  }
});

test('large optimized budgets chain multiples of every size including non-multiples of 7', () => {
  for (const [strategy, budget, expected] of [
    ['fibonacci', 1263 * price(6), [9, 1263 * price(6), -8, 66]],
    ['balanced', 1716 * price(6), [60, 1716 * price(6), -7, 63]],
    ['balanced', 3333 * price(6), [60, 3333 * price(6), -7, 67]],
  ] as const) {
    const bets = generateBets({ budget, strategy, mode: 'optimized' }, NUMBERS);
    expect(worth(bets.map(({ numbers }) => numbers.length), ownNumbers(strategy, NUMBERS).length)).toEqual([...expected]);
  }
  // Multiples stay ordered largest-first so the deterministic first hot bet takes the largest multiple.
  expect(generateBets({ budget: 22_800, strategy: 'hot', mode: 'optimized' }, NUMBERS).map(({ numbers }) => numbers.length)).toEqual([8, 7, 6, 6, 6]);
});

test('a budget is read however a Brazilian writes it, and nothing else is', async () => {
  await fc.assert(fc.property(fc.nat({ max: 10_000_000_00 }), (cents) => {
    const full = money(cents / 100);
    const plain = full.replace(/^R\$\s/, '');
    for (const text of [full, plain, plain.replaceAll('.', ''), (cents / 100).toFixed(2), ` ${plain} `, `R$${plain}`]) expect([text, parseBudget(text)]).toEqual([text, cents]);
    expect(parseBudget(String(Math.floor(cents / 100)))).toBe(cents - (cents % 100));
    expect(parseBudget(plain.slice(0, -1))).toBe(cents - (cents % 10));
  }), { numRuns: 100 });
  for (const text of ['', ' ', 'R$', 'abc', '-5', '+5', '1e3', '0x10', '5,123', '1,234.56', '12.34.567', '1.23,4', '10,00,00', '５', '10 20', 'NaN', 'Infinity']) expect([text, parseBudget(text)]).toEqual([text, null]);
});
