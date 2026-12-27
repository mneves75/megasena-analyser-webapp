/**
 * Splits a budget into Mega-Sena bets. It runs in the visitor's browser, and all it knows
 * about the archive is the order of the sixty numbers from most to least drawn.
 *
 * Money is in whole cents, so nothing is ever rounded in the player's disfavour.
 */
import { NUMBERS } from './format';

export type Strategy = 'balanced' | 'hot' | 'cold' | 'random' | 'fibonacci';
export type Mode = 'optimized' | 'simple' | 'mixed' | 'multiple';

export interface Bet {
  /** Ascending and without repeats. */
  numbers: readonly number[];
  cost: number;
  /** The strategy had too few numbers, or no new combination left, so some come from outside it. */
  completed: boolean;
}

const MAX_BETS = 200;
const TRIES = 60;
const TRIES_BEFORE_ONE_MORE_FROM_OUTSIDE = 10;
const FIBONACCI = [1, 2, 3, 5, 8, 13, 21, 34, 55];
const SIMPLE = 6;
const SIZES = Array.from({ length: 15 }, (_, index) => SIMPLE + index);

/** How many simple bets a bet of `size` numbers is worth: the groups of six in it. */
const units = (size: number) => [1, 2, 3, 4, 5, 6].reduce((groups, step) => (groups * (size - SIMPLE + step)) / step, 1);
const UNIT = 600;

export const price = (size: number) => units(size) * UNIT;

export const limits = (mode: Mode) => ({
  min: price(mode === 'multiple' ? 7 : SIMPLE),
  max: { optimized: 2_000_000, simple: MAX_BETS * UNIT, mixed: 10_000_000, multiple: 10_000_000 }[mode],
});

/** "50", "1.234,5" or "R$ 1.234,56" in cents; `null` if it is not an amount. */
export function parseBudget(text: string): number | null {
  const [, reais, cents = ''] = /^(?:R\$)?\s*(\d+|\d{1,3}(?:\.\d{3})+)(?:[.,](\d{0,2}))?$/.exec(text.trim()) ?? [];
  return reais === undefined ? null : Number(reais.replaceAll('.', '')) * 100 + Number(cents.padEnd(2, '0'));
}

interface Plan {
  bets: number;
  numbers: number;
  /** The last bet, and the plan before it. */
  size: number;
  previous: Plan | null;
}

/**
 * The bets that cover the most of `own` numbers; among those, the ones that spend the most;
 * among those, the fewest; and among those, the ones with the most numbers.
 */
function optimize(budget: number, own: number): number[] {
  // plans[cost][covered] is the best way to spend exactly `cost` and cover that many numbers.
  const plans: (Plan | undefined)[][] = Array.from({ length: Math.floor(budget / UNIT) + 1 }, () => []);
  plans[0]![0] = { bets: 0, numbers: 0, size: 0, previous: null };
  const options = SIZES.map((size) => ({ size, cost: units(size) }));

  for (const [cost, sameCost] of plans.entries()) {
    for (const previous of sameCost) {
      if (!previous || previous.bets === MAX_BETS) continue;
      for (const option of options) {
        const target = plans[cost + option.cost];
        if (!target) break;
        const plan = { bets: previous.bets + 1, numbers: previous.numbers + option.size, size: option.size, previous };
        const covered = Math.min(plan.numbers, own);
        const best = target[covered];
        if (!best || plan.bets < best.bets || (plan.bets === best.bets && plan.numbers > best.numbers)) target[covered] = plan;
      }
    }
  }

  const mostCovered = Math.max(...plans.map((sameCost) => sameCost.length)) - 1;
  const sizes: number[] = [];
  for (let plan = plans.findLast((sameCost) => sameCost[mostCovered])?.[mostCovered]; plan?.previous; plan = plan.previous) sizes.push(plan.size);
  return sizes;
}

/** The size of each bet that `mode` buys with `budget`, when the strategy has `own` numbers. */
function planSizes(budget: number, mode: Mode, own: number): number[] {
  if (mode === 'optimized') return optimize(budget, own);
  // Tenths of the budget for the one multiple bet, compared in whole numbers.
  const tenths = { simple: 0, mixed: 6, multiple: 10 }[mode];
  const multiple = SIZES.findLast((size) => size > SIMPLE && price(size) * 10 <= budget * tenths);
  const sizes = multiple === undefined ? [] : [multiple];
  if (mode === 'multiple') return sizes;
  const left = budget - (multiple === undefined ? 0 : price(multiple));
  return [...sizes, ...Array<number>(Math.min(Math.floor(left / UNIT), MAX_BETS - sizes.length)).fill(SIMPLE)];
}

/** The numbers a strategy takes from: one group, or two that share each bet. */
function groupsOf(strategy: Strategy, ranking: readonly number[]): (readonly number[])[] {
  const hot = ranking.slice(0, 30);
  const cold = ranking.slice(30).toReversed();
  return { hot: [hot], cold: [cold], balanced: [hot, cold], fibonacci: [FIBONACCI], random: [NUMBERS] }[strategy];
}

const shuffle = (numbers: readonly number[]) => numbers.map((number) => ({ number, key: Math.random() }))
  .toSorted((a, b) => a.key - b.key).map(({ number }) => number);

export function generateBets(
  { budget, strategy, mode }: { budget: number; strategy: Strategy; mode: Mode },
  ranking: readonly number[],
): Bet[] {
  const bets: Bet[] = [];
  const used = new Set<number>();
  const groups = groupsOf(strategy, ranking);
  const own = groups.flat();
  const outside = NUMBERS.filter((number) => !own.includes(number));

  /** Takes numbers that no earlier bet has first: that is what makes the bets cover as much as planned. */
  const pick = (from: readonly number[], count: number) => {
    // A single bet on the hottest numbers is exactly those.
    if (used.size === 0 && (strategy === 'hot' || strategy === 'cold')) return from.slice(0, count);
    return shuffle(from).toSorted((a, b) => Number(used.has(a)) - Number(used.has(b))).slice(0, count);
  };

  const unused = (group: readonly number[]) => group.filter((number) => !used.has(number)).length;
  /** Takes a bet from the strategy's own groups. The one with more unused numbers gives an odd bet its extra one. */
  const choose = (size: number) => groups.toSorted((a, b) => unused(b) - unused(a))
    .flatMap((group, index) => pick(group, Math.ceil((size - index) / groups.length)));

  for (const size of planSizes(budget, mode, own.length)) {
    for (let attempt = 0; attempt < TRIES; attempt++) {
      const chosen = choose(Math.min(size, own.length) - Math.min(outside.length, Math.floor(attempt / TRIES_BEFORE_ONE_MORE_FROM_OUTSIDE)));
      const others = pick(outside, size - chosen.length);
      const numbers = [...chosen, ...others].toSorted((a, b) => a - b);
      // Two bets with six numbers in common pay for the same game twice.
      const taken = new Set(numbers);
      if (bets.some((bet) => bet.numbers.filter((number) => taken.has(number)).length >= SIMPLE)) continue;
      numbers.forEach((number) => used.add(number));
      bets.push({ numbers, cost: price(size), completed: others.length > 0 });
      break;
    }
  }
  return bets;
}
