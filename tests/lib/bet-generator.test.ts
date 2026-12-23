// @vitest-environment node
import { cpuMs } from '../fixtures/cpu';
import { describe, expect, it, vi } from 'vitest';
import { BetGenerationInputError, BetGenerator, wholeCents } from '@/lib/analytics/bet-generator';
import { BET_GENERATION_LIMITS, BET_GENERATION_MODE, BET_PRICES } from '@/lib/constants';

/*
 * tests/properties/bet-generator.property.test.ts proves that every bet is valid
 * and that spent plus change is the budget. Here: cents, plans and refusals.
 */
const { SIMPLE_ONLY, MULTIPLE_ONLY, MIXED, OPTIMIZED } = BET_GENERATION_MODE;
const generate = (...args: Parameters<BetGenerator['generateOptimizedBets']>) => new BetGenerator().generateOptimizedBets(...args);

it('wholeCents truncates to the cents the caller sent, without binary tails', () => {
  for (const [amount, cents] of [[6.1, 610], [100.3, 10030], [99999.99, 9999999], [48, 4800], [47.999, 4799],
    [47.999999999, 4799], [47.9999999999999, 4799], [0.29, 29], [1e-7, 0]] as const) {
    expect(wholeCents(amount)).toBe(cents);
  }
});

it.each([
  // 100.3 - 96 is 4.299999999999997 in binary floating point.
  [100.3, SIMPLE_ONLY, 96, 4.3],
  [99999.99, SIMPLE_ONLY, 1200, 98799.99],
  [6.1, SIMPLE_ONLY, 6, 0.1],
  // The API accepts fractional cents: 47.999 - 42 must not round up to 6.
  [47.999, MULTIPLE_ONLY, 42, 5.99],
  [47.9999999999999, MULTIPLE_ONLY, 42, 5.99],
  [48, MULTIPLE_ONLY, 42, 6],
  // Optimized mode once rounded this up to 4800 cents and spent R$ 48.
  [47.999999999, OPTIMIZED, 42, 5.99],
])('a budget of %d in %s spends %d and returns exactly %d', (budget, mode, spent, change) => {
  const result = generate(budget, mode, 'random');
  expect([result.totalCost, result.remainingBudget]).toEqual([spent, change]);
});

it('buys one 20-number bet when the budget is its price', () => {
  const result = generate(BET_PRICES[20]!, MULTIPLE_ONLY, 'balanced');
  expect(result.bets.map((bet) => [bet.numberCount, bet.cost])).toEqual([[20, BET_PRICES[20]]]);
});

it('mixed buys the largest multiple bet within 60% of the budget, then simple bets', () => {
  const { bets, totalCost } = generate(300, MIXED, 'balanced');
  expect(bets.map((bet) => bet.numberCount)).toEqual([8, ...Array.from({ length: 22 }, () => 6)]);
  expect(totalCost).toBe(300);
});

it('marks a bet that had to leave the strategy pool, and leaves out one with no unseen set', () => {
  // The same shuffle every time repeats a set as soon as no unused number is left.
  const random = vi.spyOn(Math, 'random').mockReturnValue(0);
  try {
    // With tied frequencies the hot pool is 1 to 30.
    const bets = generate(14 * 6, SIMPLE_ONLY, 'hot_numbers').bets
      .map(({ strategy, numbers }) => [strategy, numbers.every((number) => number <= 30)]);
    expect(bets).toEqual([
      ...Array.from({ length: 6 }, () => ['hot_numbers', true]),
      ...Array.from({ length: 5 }, () => ['hot_numbers_fallback', false]),
    ]);
  } finally {
    random.mockRestore();
  }
});

it('balanced generation covers all 60 numbers when frequencies tie', () => {
  expect(generate(60, OPTIMIZED, 'balanced')).toMatchObject({ totalNumbers: 60, totalCost: 60, bets: { length: 10 } });
});

it.each([
  [2, SIMPLE_ONLY, /./],
  [10, MULTIPLE_ONLY, /Orçamento insuficiente para aposta múltipla/],
  [BET_GENERATION_LIMITS.OPTIMIZED_MAX_BUDGET + 1, OPTIMIZED, /Orçamento otimizado limitado/],
])('refuses a budget of %d in %s as an input error, which the API answers with 400', (budget, mode, message) => {
  const attempt = () => generate(budget, mode, 'random');
  expect(attempt).toThrow(BetGenerationInputError);
  expect(attempt).toThrow(message);
});

/**
 * Exact plans of the dynamic-programming sizer. In order, it maximizes coverage
 * (up to 60 numbers), then minimizes the bet count, then maximizes the numbers,
 * always spending as many units of R$ 6 as the budget holds. Below R$ 168 only
 * sizes 6 (R$ 6) and 7 (R$ 42) are affordable, so the plans follow by hand.
 */
describe('optimized plans', () => {
  it.each([
    [6, { 6: 1 }, 0],
    // One 7-number bet would cost the same and cover 7 numbers instead of 42.
    [42, { 6: 7 }, 0],
    [50, { 6: 8 }, 2],
    // Sixteen simple bets also cover 60 numbers, with six more bets.
    [100, { 6: 9, 7: 1 }, 4],
  ])('R$ %d buys %o and leaves R$ %d', (budget, sizes, change) => {
    const result = generate(budget, OPTIMIZED, 'balanced');
    const counts: Record<number, number> = {};
    for (const { numberCount } of result.bets) counts[numberCount] = (counts[numberCount] ?? 0) + 1;
    expect(counts).toEqual(sizes);
    expect(result.remainingBudget).toBe(change);
  });

  it('stays cheap at the budget cap', () => {
    // An earlier formulation allocated about 106 MB and took 75 ms here, enough for
    // concurrent requests to exhaust the container. This one takes about 1 ms.
    let result!: ReturnType<typeof generate>;
    expect(cpuMs(() => { result = generate(BET_GENERATION_LIMITS.OPTIMIZED_MAX_BUDGET, OPTIMIZED, 'random'); })).toBeLessThan(40);
    expect([result.totalCost, result.remainingBudget]).toEqual([19998, 2]);
    expect(result.bets.reduce((sum, bet) => sum + bet.numberCount, 0)).toBeGreaterThanOrEqual(60);
    expect(result.bets.length).toBeLessThanOrEqual(BET_GENERATION_LIMITS.MAX_BETS_PER_GENERATION);
  });
});
