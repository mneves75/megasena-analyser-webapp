/**
 * Splits a budget into Mega-Sena bets. It runs in the visitor's browser, and all it knows
 * about the archive is the order of the sixty numbers from most to least drawn.
 *
 * Money is in whole cents, so nothing is ever rounded in the player's disfavour.
 */

export type Strategy = 'balanced' | 'hot' | 'cold' | 'random' | 'fibonacci';
export type Mode = 'optimized' | 'simple' | 'mixed' | 'multiple';

export interface Bet {
  /** Ascending and without repeats. */
  numbers: readonly number[];
  cost: number;
  /** The strategy had no new combination left, so all sixty numbers were used. */
  completed: boolean;
}

const MAX_BETS = 200;
const TRIES = 60;
const TRIES_WITH_STRATEGY = 10;
const NUMBERS = Array.from({ length: 60 }, (_, index) => index + 1);
const FIBONACCI = [1, 2, 3, 5, 8, 13, 21, 34, 55];
const SIMPLE = 6;
const SIZES = Array.from({ length: 15 }, (_, index) => SIMPLE + index);

/** How many simple bets a bet of `size` numbers is worth: the groups of six in it. */
const units = (size: number) => [1, 2, 3, 4, 5, 6].reduce((groups, step) => (groups * (size - SIMPLE + step)) / step, 1);
const UNIT = 600;

export const price = (size: number) => units(size) * UNIT;

export const limits = (mode: Mode) => ({
  min: price(mode === 'multiple' ? 7 : SIMPLE),
  max: mode === 'optimized' ? 2_000_000 : 10_000_000,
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
 * The bets that cover the most of the sixty numbers; among those, the ones that spend the most;
 * among those, the fewest; and among those, the ones with the most numbers.
 */
function optimize(budget: number): number[] {
  // plans[cost][covered] is the best way to spend exactly `cost` and cover that many numbers.
  const plans: (Plan | undefined)[][] = Array.from({ length: Math.floor(budget / UNIT) + 1 }, () => []);
  plans[0]![0] = { bets: 0, numbers: 0, size: 0, previous: null };
  const options = SIZES.map((size) => ({ size, cost: units(size) }));

  plans.forEach((sameCost, cost) => sameCost.forEach((plan) => {
    if (!plan || plan.bets === MAX_BETS) return;
    for (const option of options) {
      const target = plans[cost + option.cost];
      if (!target) return;
      const next = { bets: plan.bets + 1, numbers: plan.numbers + option.size, size: option.size, previous: plan };
      const covered = Math.min(next.numbers, NUMBERS.length);
      const best = target[covered];
      if (!best || next.bets < best.bets || (next.bets === best.bets && next.numbers > best.numbers)) target[covered] = next;
    }
  }));

  const mostCovered = Math.max(...plans.map((sameCost) => sameCost.length)) - 1;
  const sizes: number[] = [];
  for (let plan = plans.findLast((sameCost) => sameCost[mostCovered])?.[mostCovered]; plan?.previous; plan = plan.previous) sizes.push(plan.size);
  return sizes;
}

/** The size of each bet that `mode` buys with `budget`. */
function planSizes(budget: number, mode: Mode): number[] {
  if (mode === 'optimized') return optimize(budget);
  // Tenths of the budget for the one multiple bet, compared in whole numbers.
  const tenths = { simple: 0, mixed: 6, multiple: 10 }[mode];
  const multiple = SIZES.findLast((size) => size > SIMPLE && price(size) * 10 <= budget * tenths);
  const sizes = multiple === undefined ? [] : [multiple];
  if (mode === 'multiple') return sizes;
  const left = budget - (multiple === undefined ? 0 : price(multiple));
  return [...sizes, ...Array<number>(Math.min(Math.floor(left / UNIT), MAX_BETS - sizes.length)).fill(SIMPLE)];
}

/** Which numbers a strategy takes, and how many of each kind. */
function kinds(strategy: Strategy, size: number, ranking: readonly number[]): [numbers: readonly number[], count: number][] {
  const hot = ranking.slice(0, 30);
  const cold = ranking.slice(30).toReversed();
  const taken: Record<Strategy, [readonly number[], number][]> = {
    hot: [[hot, size]],
    cold: [[cold, size]],
    balanced: [[hot, Math.ceil(size / 2)], [cold, Math.floor(size / 2)]],
    fibonacci: [[FIBONACCI, size]],
    random: [],
  };
  return taken[strategy];
}

export function generateBets(
  { budget, strategy, mode }: { budget: number; strategy: Strategy; mode: Mode },
  ranking: readonly number[],
  random: () => number = Math.random,
): Bet[] {
  const bets: Bet[] = [];
  const seen = new Set<string>();
  const used = new Set<number>();
  const shuffle = (numbers: readonly number[]) => numbers.map((number) => ({ number, key: random() }))
    .toSorted((a, b) => a.key - b.key).map(({ number }) => number);

  /** Numbers no earlier bet has come first: that is what makes the bets cover as much as planned. */
  const pick = (from: readonly number[], count: number) => {
    // A single bet on the hottest numbers is exactly those.
    if (used.size === 0 && (strategy === 'hot' || strategy === 'cold')) return from.slice(0, count);
    return shuffle(from).toSorted((a, b) => Number(used.has(a)) - Number(used.has(b))).slice(0, count);
  };

  for (const size of planSizes(budget, mode)) {
    for (let attempt = 0; attempt < TRIES; attempt++) {
      const completed = attempt >= TRIES_WITH_STRATEGY;
      const chosen = completed ? [] : kinds(strategy, size, ranking).flatMap(([from, count]) => pick(from, count));
      const numbers = [...chosen, ...pick(NUMBERS.filter((number) => !chosen.includes(number)), size - chosen.length)].toSorted((a, b) => a - b);
      const name = numbers.join(' ');
      if (seen.has(name)) continue;
      seen.add(name);
      numbers.forEach((number) => used.add(number));
      bets.push({ numbers, cost: price(size), completed });
      break;
    }
  }
  return bets;
}
