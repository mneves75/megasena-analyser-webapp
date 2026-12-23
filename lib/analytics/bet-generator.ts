import { getDatabase } from '@/lib/db';
import {
  MEGASENA_CONSTANTS,
  BET_PRICES,
  BET_GENERATION_MODE,
  BET_ALLOCATION,
  BET_GENERATION_LIMITS,
  type BetGenerationMode
} from '@/lib/constants';
import {
  type Bet,
  type BetGenerationResult,
  type BetStrategy,
} from '@/lib/analytics/bet-generator.types';
import { formatCurrency } from '@/lib/utils';

/**
 * The caller supplied a budget the requested mode cannot satisfy. This is a
 * 400-class input error, not a server fault: the message already names the
 * minimum, so the API can return it verbatim instead of a generic 500.
 */
export class BetGenerationInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BetGenerationInputError';
  }
}

/**
 * Candidate pool for strategy-based number selection
 * Pre-fetched once per generation session for efficiency
 */
interface CandidatePool {
  hot: number[];
  cold: number[];
  all: number[];
}

/**
 * Whole cents in a non-negative amount, truncated. Read from the number's
 * shortest decimal form (what the caller sent) instead of `amount * 100`, whose
 * binary tails turn 6.1 into 609.99… and 47.999999999 into 600 after any epsilon.
 */
export function wholeCents(amount: number): number {
  const text = String(amount);
  if (/e/i.test(text)) return Math.floor(amount * 100);
  const [integer = '0', fraction = ''] = text.split('.');
  return Number(integer) * 100 + Number((fraction + '00').slice(0, 2));
}

export class BetGenerator {
  private db: ReturnType<typeof getDatabase>;
  private static readonly MAX_DEDUP_ATTEMPTS = 60;
  private static readonly STRATEGY_POOL_SIZE = 30; // Top 30 hot/cold numbers
  private static readonly FALLBACK_THRESHOLD = 10; // Fallback to random after N failed attempts
  private static readonly MAX_BETS_PER_GENERATION = BET_GENERATION_LIMITS.MAX_BETS_PER_GENERATION;
  private static readonly MIN_MULTIPLE_BET_NUMBERS = 7;

  constructor() {
    this.db = getDatabase();
  }

  /**
   * Creates a canonical signature for a bet's numbers (for deduplication)
   * Sorted numbers joined by hyphen ensures consistent comparison
   */
  private getBetSignature(numbers: number[]): string {
    return [...numbers].sort((a, b) => a - b).join('-');
  }

  /**
   * Pre-fetches candidate pools for hot/cold number strategies
   * Called once per generation session for efficiency
   */
  private fetchCandidatePools(): CandidatePool {
    const hot = this.db
      .prepare(
        `SELECT number FROM number_frequency
         ORDER BY frequency DESC, number ASC
         LIMIT ?`
      )
      .all(BetGenerator.STRATEGY_POOL_SIZE) as Array<{ number: number }>;

    const cold = this.db
      .prepare(
        `SELECT number FROM number_frequency
         ORDER BY frequency ASC, number DESC
         LIMIT ?`
      )
      .all(BetGenerator.STRATEGY_POOL_SIZE) as Array<{ number: number }>;

    // All numbers 1-60
    const all = Array.from({ length: MEGASENA_CONSTANTS.MAX_NUMBER }, (_, i) => i + 1);

    return {
      hot: hot.map(h => h.number),
      cold: cold.map(c => c.number),
      all,
    };
  }

  /**
   * Fisher-Yates shuffle - returns a new shuffled array
   */
  private shuffle<T>(array: T[]): T[] {
    const result = [...array];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const valueI = result[i];
      const valueJ = result[j];
      if (valueI === undefined || valueJ === undefined) {
        continue;
      }
      result[i] = valueJ;
      result[j] = valueI;
    }
    return result;
  }

  private getBetCost(numberCount: number): number {
    const cost = BET_PRICES[numberCount];
    if (cost === undefined) {
      throw new Error(`Preço da aposta (${numberCount} números) não configurado.`);
    }
    return cost;
  }

  private buildOptimizedBetSizes(budget: number): number[] {
    // A bet of n numbers costs C(n, 6) simple bets, so every price is a whole number of units.
    const unit = this.getBetCost(6);
    // Truncate, never round: 47.999999999 must not buy a R$ 48 combination.
    const budgetUnits = Math.floor(wholeCents(budget) / (unit * 100));

    // Integer keys iterate in ascending order, so the options are sorted by cost.
    const options = Object.entries(BET_PRICES).map(([numbers, price]) => ({
      numberCount: Number(numbers),
      costUnits: price / unit,
    }));

    // DP over (coverage, cost) with the bet count as the MINIMIZED value rather
    // than a third dimension. Coverage must stay in the state because capping it
    // at 60 is what forces a plan like 3333 units to use 7 bets instead of the
    // 6-bet plan that only reaches 54 numbers.
    //
    // The value stored per cell is the lexicographic pair
    // (fewest bets, then most raw numbers), which is exactly the tie-break order
    // the final selection applies, so a per-cell optimum stays globally optimal.
    // Keeping bet count out of the state matters: the earlier (betCount,
    // coverage) -> Map<cost> formulation allocated ~106 MB of plan objects at the
    // R$20.000 cap, enough for a couple of concurrent requests to OOM the
    // 384 MB production container.
    const MAX_COVERAGE = MEGASENA_CONSTANTS.MAX_NUMBER;
    const MAX_BETS = BetGenerator.MAX_BETS_PER_GENERATION;
    const UNREACHABLE = -1;

    const width = budgetUnits + 1;
    const cellCount = (MAX_COVERAGE + 1) * width;
    const index = (coverage: number, cost: number): number => coverage * width + cost;

    // minBets fits Int16 (capped at 200); totalNumbers fits Int16 (<= 200 * 20).
    const minBets = new Int16Array(cellCount).fill(UNREACHABLE);
    const maxTotalNumbers = new Int16Array(cellCount).fill(UNREACHABLE);
    // Predecessor edge: the bet size chosen to enter this cell (0 = start cell).
    const chosenSize = new Uint8Array(cellCount);

    minBets[index(0, 0)] = 0;
    maxTotalNumbers[index(0, 0)] = 0;

    // Cost strictly increases on every transition (every option costs >= 1 unit),
    // so a single ascending pass over cost visits each cell after its predecessors.
    for (let cost = 0; cost <= budgetUnits; cost++) {
      for (let coverage = 0; coverage <= MAX_COVERAGE; coverage++) {
        const from = index(coverage, cost);
        const bets = minBets[from]!;
        if (bets === UNREACHABLE || bets >= MAX_BETS) {
          continue;
        }

        const totalNumbers = maxTotalNumbers[from]!;

        for (const option of options) {
          const nextCost = cost + option.costUnits;
          if (nextCost > budgetUnits) {
            // options are sorted by ascending cost, so nothing cheaper follows.
            break;
          }

          const nextTotalNumbers = totalNumbers + option.numberCount;
          const nextCoverage = Math.min(MAX_COVERAGE, nextTotalNumbers);
          const to = index(nextCoverage, nextCost);
          const nextBets = bets + 1;
          const currentBets = minBets[to]!;

          if (
            currentBets === UNREACHABLE ||
            nextBets < currentBets ||
            (nextBets === currentBets && nextTotalNumbers > maxTotalNumbers[to]!)
          ) {
            minBets[to] = nextBets;
            maxTotalNumbers[to] = nextTotalNumbers;
            chosenSize[to] = option.numberCount;
          }
        }
      }
    }

    let bestCoverage = -1;
    let bestCost = -1;

    for (let coverage = MAX_COVERAGE; coverage >= 0; coverage--) {
      for (let cost = budgetUnits; cost >= 0; cost--) {
        if (minBets[index(coverage, cost)]! > 0) {
          bestCoverage = coverage;
          bestCost = cost;
          break;
        }
      }
      if (bestCoverage >= 0) {
        break;
      }
    }

    if (bestCoverage < 0 || bestCost < 0) {
      return [];
    }

    const sizes: number[] = [];
    let coverage = bestCoverage;
    let cost = bestCost;
    let totalNumbers = maxTotalNumbers[index(coverage, cost)]!;

    while (cost > 0 || coverage > 0) {
      const size = chosenSize[index(coverage, cost)]!;
      if (size === 0) {
        break;
      }
      sizes.push(size);
      cost -= this.getBetCost(size) / unit;
      totalNumbers -= size;
      coverage = Math.min(MAX_COVERAGE, totalNumbers);
    }

    return sizes.reverse();
  }

  /**
   * Generates optimized bets based on budget and mode
   * Minimizes budget waste by using intelligent combination of simple and multiple bets
   */
  generateOptimizedBets(
    budget: number,
    mode: BetGenerationMode = BET_GENERATION_MODE.OPTIMIZED,
    strategy: BetStrategy = 'balanced'
  ): BetGenerationResult {
    const simpleBetCost = this.getBetCost(6);
    const minimumMultipleBetCost = this.getBetCost(BetGenerator.MIN_MULTIPLE_BET_NUMBERS);

    if (budget < simpleBetCost) {
      throw new BetGenerationInputError(
        `Orçamento insuficiente. Mínimo: ${formatCurrency(simpleBetCost)}`
      );
    }

    if (mode === BET_GENERATION_MODE.MULTIPLE_ONLY && budget < minimumMultipleBetCost) {
      throw new BetGenerationInputError(
        `Orçamento insuficiente para aposta múltipla. Mínimo: ${formatCurrency(minimumMultipleBetCost)}`
      );
    }

    if (mode === BET_GENERATION_MODE.OPTIMIZED && budget > BET_GENERATION_LIMITS.OPTIMIZED_MAX_BUDGET) {
      throw new BetGenerationInputError(
        `Orçamento otimizado limitado a R$ ${BET_GENERATION_LIMITS.OPTIMIZED_MAX_BUDGET.toLocaleString(
          'pt-BR'
        )},00. Use outro modo para valores maiores.`
      );
    }

    // Pre-fetch candidate pools once for this generation session
    const pools = this.fetchCandidatePools();

    const bets = this.generateBets(this.planBetSizes(budget, mode), strategy, pools);

    const totalCost = bets.reduce((sum, bet) => sum + bet.cost, 0);
    const remainingBudget = Math.max(0, (wholeCents(budget) - Math.round(totalCost * 100)) / 100);
    const budgetUtilization = (totalCost / budget) * 100;

    // Calculate unique numbers covered
    const allNumbers = new Set<number>();
    bets.forEach(bet => bet.numbers.forEach(num => allNumbers.add(num)));

    return {
      bets,
      totalCost,
      remainingBudget,
      budgetUtilization,
      totalNumbers: allNumbers.size,
      strategy,
      mode,
      summary: {
        simpleBets: bets.filter(b => b.type === 'simple').length,
        multipleBets: bets.filter(b => b.type === 'multiple').length,
        averageCost: bets.length > 0 ? totalCost / bets.length : 0,
      },
    };
  }

  /** The size of each bet that `mode` buys with `budget`, in the order they are generated. */
  private planBetSizes(budget: number, mode: BetGenerationMode): number[] {
    switch (mode) {
      case BET_GENERATION_MODE.SIMPLE_ONLY:
        return this.simpleBetSizes(budget, BetGenerator.MAX_BETS_PER_GENERATION);
      case BET_GENERATION_MODE.MULTIPLE_ONLY:
        return this.largestMultipleWithin(budget);
      case BET_GENERATION_MODE.MIXED: {
        const multiple = this.largestMultipleWithin(budget * BET_ALLOCATION.MIXED_MULTIPLE_PERCENTAGE);
        const spent = multiple.reduce((sum, size) => sum + this.getBetCost(size), 0);
        return [
          ...multiple,
          ...this.simpleBetSizes(budget - spent, BetGenerator.MAX_BETS_PER_GENERATION - multiple.length),
        ];
      }
      case BET_GENERATION_MODE.OPTIMIZED:
      default:
        return this.buildOptimizedBetSizes(budget);
    }
  }

  private simpleBetSizes(amount: number, maxBets: number): number[] {
    return Array.from({ length: Math.min(Math.floor(amount / this.getBetCost(6)), maxBets) }, () => 6);
  }

  /** The largest multiple bet that `amount` pays for, or none. */
  private largestMultipleWithin(amount: number): number[] {
    return Object.keys(BET_PRICES)
      .map(Number)
      .filter((size) => size >= BetGenerator.MIN_MULTIPLE_BET_NUMBERS && this.getBetCost(size) <= amount)
      .slice(-1);
  }

  /** Generates one bet per size, leaving out a size for which no unseen set was found. */
  private generateBets(sizes: number[], strategy: BetStrategy, pools: CandidatePool): Bet[] {
    const bets: Bet[] = [];
    const seenSignatures = new Set<string>();
    // Shared across the plan so each bet prefers numbers the earlier ones did not
    // take, which is what turns the DP's planned coverage into real coverage.
    const usedNumbers = new Set<number>();

    for (const numberCount of sizes) {
      const bet = this.generateUniqueBet(numberCount, strategy, pools, seenSignatures, usedNumbers);
      if (!bet) {
        continue;
      }
      bets.push({
        id: this.generateBetId(),
        numbers: bet.numbers,
        cost: this.getBetCost(numberCount),
        type: numberCount > 6 ? 'multiple' : 'simple',
        numberCount,
        strategy: this.labelFor(strategy, numberCount, bet.usedFallback),
      });
    }

    return bets;
  }

  /**
   * Splits `candidates` into numbers the session has not used yet and numbers it
   * has, shuffles each group, and takes `count` preferring the unused ones.
   *
   * This is what makes the optimizer's plan real: the DP picks bet sizes so that
   * the sizes sum past 60, but bets drawn independently repeat numbers heavily,
   * so a plan "covering 61 spots" used to return around 40 distinct numbers.
   */
  private pickPreferringUnused(
    candidates: number[],
    count: number,
    usedNumbers: Set<number>
  ): number[] {
    const unused: number[] = [];
    const used: number[] = [];

    for (const candidate of candidates) {
      (usedNumbers.has(candidate) ? used : unused).push(candidate);
    }

    return [...this.shuffle(unused), ...this.shuffle(used)].slice(0, count);
  }

  /**
   * Generates a unique bet that hasn't been seen before.
   *
   * Returns the numbers plus whether the strategic pool had to be abandoned, so
   * the caller can label the bet honestly instead of presenting a purely random
   * set as "hot numbers".
   */
  private generateUniqueBet(
    count: number,
    strategy: BetStrategy,
    pools: CandidatePool,
    seenSignatures: Set<string>,
    usedNumbers: Set<number>
  ): { numbers: number[]; usedFallback: boolean } | null {
    for (let attempt = 0; attempt < BetGenerator.MAX_DEDUP_ATTEMPTS; attempt++) {
      const usedFallback = attempt >= BetGenerator.FALLBACK_THRESHOLD;
      const numbers = usedFallback
        ? this.pickPreferringUnused(pools.all, count, usedNumbers)
        : this.generateNumberSetFromPools(count, strategy, pools, usedNumbers);

      const signature = this.getBetSignature(numbers);
      if (seenSignatures.has(signature)) {
        continue;
      }
      seenSignatures.add(signature);
      numbers.forEach((number) => usedNumbers.add(number));
      return { numbers: numbers.sort((a, b) => a - b), usedFallback };
    }

    return null;
  }

  /** Appends `strategy` with the fallback marker the UI renders explicitly. */
  private labelFor(strategy: BetStrategy, numberCount: number, usedFallback: boolean): string {
    const base = numberCount > 6 ? `multiple_${strategy}` : `${strategy}`;
    return usedFallback ? `${base}_fallback` : base;
  }

  /**
   * Generates numbers from pre-fetched pools based on strategy
   * No database queries - uses cached pools
   */
  private generateNumberSetFromPools(
    count: number,
    strategy: BetStrategy,
    pools: CandidatePool,
    usedNumbers: Set<number>
  ): number[] {
    switch (strategy) {
      case 'hot_numbers':
        return this.selectFromRankedPool(count, pools.hot, pools.all, usedNumbers);
      case 'cold_numbers':
        return this.selectFromRankedPool(count, pools.cold, pools.all, usedNumbers);
      case 'balanced':
        return this.selectBalancedFromPools(count, pools, usedNumbers);
      case 'fibonacci':
        return this.generateFibonacciNumbers(count, usedNumbers);
      default:
        return this.pickPreferringUnused(pools.all, count, usedNumbers);
    }
  }

  /**
   * Selects `count` numbers from a frequency-ranked pool (hot or cold).
   *
   * The FIRST bet of a session takes the top N deterministically, which is the
   * most faithful answer to "the hottest numbers" for a single bet. Every later
   * bet samples from the same pool preferring numbers not yet used, because the
   * deterministic slice returns an identical set every time: the dedup loop then
   * burned its ten attempts and silently fell back to picking from all 60
   * numbers while the bet was still labelled hot or cold.
   */
  private selectFromRankedPool(
    count: number,
    rankedPool: number[],
    allNumbers: number[],
    usedNumbers: Set<number>
  ): number[] {
    if (usedNumbers.size === 0) {
      const selected = rankedPool.slice(0, Math.min(count, rankedPool.length));
      if (selected.length < count) {
        const chosen = new Set(selected);
        const remaining = allNumbers.filter((number) => !chosen.has(number));
        selected.push(...this.shuffle(remaining).slice(0, count - selected.length));
      }
      return selected;
    }

    const selected = this.pickPreferringUnused(rankedPool, count, usedNumbers);
    if (selected.length < count) {
      const chosen = new Set(selected);
      const remaining = allNumbers.filter((number) => !chosen.has(number));
      selected.push(
        ...this.pickPreferringUnused(remaining, count - selected.length, usedNumbers)
      );
    }

    return selected;
  }

  /**
   * Selects balanced mix of hot and cold numbers
   */
  private selectBalancedFromPools(
    count: number,
    pools: CandidatePool,
    usedNumbers: Set<number>
  ): number[] {
    const hotCount = Math.ceil(count * BET_ALLOCATION.BALANCED_HOT_PERCENTAGE);

    const selected = new Set<number>(this.pickPreferringUnused(pools.hot, hotCount, usedNumbers));

    for (const num of this.pickPreferringUnused(pools.cold, count, usedNumbers)) {
      if (selected.size >= count) break;
      selected.add(num);
    }

    // Fill remaining with numbers from anywhere, still preferring unused ones.
    if (selected.size < count) {
      const remaining = pools.all.filter((number) => !selected.has(number));
      for (const num of this.pickPreferringUnused(remaining, count - selected.size, usedNumbers)) {
        if (selected.size >= count) break;
        selected.add(num);
      }
    }

    return Array.from(selected);
  }

  private generateBetId(): string {
    return `bet_${crypto.randomUUID()}`;
  }

  private generateFibonacciNumbers(count: number, usedNumbers: Set<number> = new Set()): number[] {
    // Generate Fibonacci sequence up to 60
    const fibonacci: number[] = [1, 2];

    while (fibonacci.length >= 2) {
      const last = fibonacci[fibonacci.length - 1];
      const previous = fibonacci[fibonacci.length - 2];
      if (last === undefined || previous === undefined) {
        break;
      }
      if (last >= MEGASENA_CONSTANTS.MAX_NUMBER) {
        break;
      }
      const next = last + previous;
      if (next <= MEGASENA_CONSTANTS.MAX_NUMBER) {
        fibonacci.push(next);
      } else {
        break;
      }
    }

    // Shuffle and select from Fibonacci numbers
    const shuffled = this.shuffle(fibonacci);
    const selected = shuffled.slice(0, Math.min(count, fibonacci.length));

    // Fill remaining with numbers outside the sequence, preferring unused ones so
    // successive bets in one plan keep widening the covered set.
    if (selected.length < count) {
      const chosen = new Set(selected);
      const remaining = Array.from({ length: MEGASENA_CONSTANTS.MAX_NUMBER }, (_, i) => i + 1)
        .filter(n => !chosen.has(n));
      selected.push(
        ...this.pickPreferringUnused(remaining, count - selected.length, usedNumbers)
      );
    }

    return selected;
  }
}
