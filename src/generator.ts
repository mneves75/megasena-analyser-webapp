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
const MULTIPLES = SIZES.slice(1).map((size) => ({ size, cost: units(size) })).toReversed();
const INF = 0xffffffff;
/** `bets` (<= 200) sits in bits 12..19; `4095 - numbers` (numbers <= 4000) in bits 0..11 so lower is better. */
const NUM_COMPLEMENT = 4095;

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

/**
 * The bets that cover the most of `own` numbers; among those, the ones that spend the most;
 * among those, the fewest; and among those, the ones with the most numbers.
 *
 * Runs unbounded knapsack over multiple bets (size >= 7) on only reachable costs in ascending order,
 * then finishes every state in closed form with `min(maxUnits - cost, MAX_BETS - bets)` simple bets.
 */
function optimize(budget: number, own: number): number[] {
  const maxUnits = Math.floor(budget / UNIT);
  const stride = own + 1;
  const costToRow = new Int32Array(maxUnits + 1).fill(-1);
  costToRow[0] = 0;
  for (const { cost: optCost } of MULTIPLES) {
    if (optCost > maxUnits) continue;
    for (let c = 0; c <= maxUnits - optCost; c++) if (costToRow[c] === 0) costToRow[c + optCost] = 0;
  }
  const rowCost = new Uint16Array(maxUnits + 1);
  let numRows = 0;
  for (let c = 0; c <= maxUnits; c++) {
    if (costToRow[c] === 0) {
      costToRow[c] = numRows;
      rowCost[numRows++] = c;
    }
  }

  const scores = new Uint32Array(numRows * stride).fill(INF);
  const prev = new Uint16Array(numRows * stride);
  const rowMax = new Uint8Array(numRows);
  scores[0] = NUM_COMPLEMENT;
  const maxBetsScore = MAX_BETS << 12;

  for (const { size, cost: optCost } of MULTIPLES) {
    if (optCost > maxUnits) continue;
    const delta = (1 << 12) - size;
    const limit = maxUnits - optCost;
    for (let r = 0; r < numRows; r++) {
      const c = rowCost[r]!;
      if (c > limit) break;
      const srcBase = r * stride;
      const targetRow = costToRow[c + optCost]!;
      const dstBase = targetRow * stride;
      const maxC = rowMax[r]!;
      let tMax = rowMax[targetRow]!;
      for (let cov = 0; cov <= maxC; cov++) {
        const s = scores[srcBase + cov]!;
        if (s >= maxBetsScore) continue;
        const nextScore = s + delta;
        const nextCov = cov + size < own ? cov + size : own;
        const dstIdx = dstBase + nextCov;
        if (nextScore < scores[dstIdx]!) {
          scores[dstIdx] = nextScore;
          prev[dstIdx] = (size << 8) | cov;
          if (nextCov > tMax) tMax = nextCov;
        }
      }
      rowMax[targetRow] = tMax;
    }
  }

  let bestRank1 = -1;
  let bestRank2 = INF;
  let bestRow = 0;
  let bestRowCov = 0;
  let bestSimples = 0;

  for (let r = 0; r < numRows; r++) {
    const c = rowCost[r]!;
    const base = r * stride;
    const maxC = rowMax[r]!;
    const remCost = maxUnits - c;
    for (let cov = 0; cov <= maxC; cov++) {
      const s = scores[base + cov]!;
      if (s === INF) continue;
      const bets = s >>> 12;
      const nums = NUM_COMPLEMENT - (s & 4095);
      const remBets = MAX_BETS - bets;
      const k = remCost < remBets ? remCost : remBets;
      const totalNums = nums + k * SIMPLE;
      const rank1 = (totalNums < own ? totalNums : own) * 4096 + c + k;
      const rank2 = ((bets + k) << 12) | (NUM_COMPLEMENT - totalNums);
      if (rank1 > bestRank1 || (rank1 === bestRank1 && rank2 < bestRank2)) {
        bestRank1 = rank1;
        bestRank2 = rank2;
        bestRow = r;
        bestRowCov = cov;
        bestSimples = k;
      }
    }
  }

  const sizes: number[] = [];
  for (let r = bestRow, cov = bestRowCov; r !== 0;) {
    const packed = prev[r * stride + cov]!;
    const size = packed >>> 8;
    sizes.push(size);
    r = costToRow[rowCost[r]! - units(size)]!;
    cov = packed & 255;
  }
  sizes.reverse();
  for (let i = 0; i < bestSimples; i++) sizes.push(SIMPLE);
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
  const simpleCount = Math.min(Math.floor(left / UNIT), MAX_BETS - sizes.length);
  for (let i = 0; i < simpleCount; i++) sizes.push(SIMPLE);
  return sizes;
}

/** The numbers a strategy takes from: one group, or two that share each bet. */
function groupsOf(strategy: Strategy, ranking: readonly number[]): (readonly number[])[] {
  const hot = ranking.slice(0, 30);
  const cold = ranking.slice(30).toReversed();
  return { hot: [hot], cold: [cold], balanced: [hot, cold], fibonacci: [FIBONACCI], random: [NUMBERS] }[strategy];
}

/** 30-bit SWAR popcount: numbers 1..30 live in `lo` and 31..60 in `hi`, keeping every mask a 30-bit Smi. */
function popcount30(bits: number): number {
  let x = bits - ((bits >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}

export function generateBets(
  { budget, strategy, mode }: { budget: number; strategy: Strategy; mode: Mode },
  ranking: readonly number[],
): Bet[] {
  const bets: Bet[] = [];
  const betLo = new Int32Array(MAX_BETS);
  const betHi = new Int32Array(MAX_BETS);
  let betCount = 0;
  let usedLo = 0;
  let usedHi = 0;

  const groups = groupsOf(strategy, ranking);
  const own = groups.flat();
  const outside = NUMBERS.filter((number) => !own.includes(number));
  const unusedBuf = new Uint8Array(60);
  const usedBuf = new Uint8Array(60);
  const deterministicFirst = strategy === 'hot' || strategy === 'cold';
  let candLo = 0;
  let candHi = 0;

  const isUsed = (n: number) => (n <= 30 ? (usedLo & (1 << (n - 1))) : (usedHi & (1 << (n - 31)))) !== 0;
  const addCand = (n: number) => {
    if (n <= 30) candLo |= 1 << (n - 1);
    else candHi |= 1 << (n - 31);
  };
  const sample = (buf: Uint8Array, len: number, take: number) => {
    for (let i = 0; i < take; i++) {
      const j = i + Math.floor(Math.random() * (len - i));
      const n = buf[j]!;
      buf[j] = buf[i]!;
      addCand(n);
    }
  };

  /** Takes numbers that no earlier bet has first: that is what makes the bets cover as much as planned. */
  const pickIntoCand = (from: readonly number[], count: number) => {
    // A single bet on the hottest or coldest numbers is exactly those.
    if ((usedLo | usedHi) === 0 && deterministicFirst) {
      for (let i = 0; i < count; i++) addCand(from[i]!);
      return;
    }
    let uLen = 0;
    let sLen = 0;
    for (let i = 0; i < from.length; i++) {
      const n = from[i]!;
      if (isUsed(n)) usedBuf[sLen++] = n;
      else unusedBuf[uLen++] = n;
    }
    const fromUnused = count < uLen ? count : uLen;
    sample(unusedBuf, uLen, fromUnused);
    sample(usedBuf, sLen, count - fromUnused);
  };

  const countUnused = (group: readonly number[]) => {
    let count = 0;
    for (let i = 0; i < group.length; i++) if (!isUsed(group[i]!)) count++;
    return count;
  };

  const [g0, g1] = groups;
  for (const size of planSizes(budget, mode, own.length)) {
    const baseOwn = Math.min(size, own.length);
    for (let attempt = 0; attempt < TRIES; attempt++) {
      const fromOwn = baseOwn - Math.min(outside.length, Math.floor(attempt / TRIES_BEFORE_ONE_MORE_FROM_OUTSIDE));
      const fromOut = size - fromOwn;

      candLo = 0;
      candHi = 0;
      if (g1 === undefined) {
        pickIntoCand(g0!, fromOwn);
      } else {
        // Balanced splits across two groups; the one with more unused numbers gives an odd bet its extra one.
        const first = countUnused(g1) > countUnused(g0!) ? g1 : g0!;
        const second = first === g0 ? g1 : g0!;
        const firstCount = (fromOwn + 1) >> 1;
        pickIntoCand(first, firstCount);
        pickIntoCand(second, fromOwn - firstCount);
      }
      if (fromOut > 0) pickIntoCand(outside, fromOut);

      // Two bets with six numbers in common pay for the same game twice.
      let clash = false;
      for (let i = 0; i < betCount; i++) {
        const a = candLo & betLo[i]!;
        const b = candHi & betHi[i]!;
        if ((a | b) !== 0 && popcount30(a) + popcount30(b) >= SIMPLE) {
          clash = true;
          break;
        }
      }
      if (clash) continue;

      usedLo |= candLo;
      usedHi |= candHi;
      betLo[betCount] = candLo;
      betHi[betCount++] = candHi;

      const numbers: number[] = [];
      for (let m = candLo; m !== 0; m &= m - 1) numbers.push(32 - Math.clz32(m & -m));
      for (let m = candHi; m !== 0; m &= m - 1) numbers.push(62 - Math.clz32(m & -m));
      bets.push({ numbers, cost: price(size), completed: fromOut > 0 });
      break;
    }
  }
  return bets;
}
