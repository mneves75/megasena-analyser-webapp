import { beforeAll, expect, it, vi } from 'vitest';
import { BetGenerator, wholeCents } from '@/lib/analytics/bet-generator';
import { BET_GENERATION_MODE, BET_PRICES } from '@/lib/constants';
import { runMigrations } from '@/lib/db';
import { checkProperty, integer, pick, seededRandom } from './check-property';

beforeAll(() => runMigrations());

it('funds only unique valid bets and exactly reconciles fractional budgets in cents', () =>
  checkProperty({
    seed: 0xbe72026,
    generate: random => ({ cents: integer(random, 4_200, 64_000), mills: integer(random, 0, 9),
      mode: pick(random, Object.values(BET_GENERATION_MODE)), rngSeed: integer(random, 0, 1_000_000) }),
    shrink: value => [{ ...value, rngSeed: 0 }, { ...value, mills: 0 },
      { ...value, cents: Math.max(4_200, Math.floor(value.cents / 2)) }],
    check: ({ cents, mills, mode, rngSeed }) => {
      const budget = Number(((cents * 10 + mills) / 1_000).toFixed(3));
      expect(wholeCents(budget)).toBe(cents);
      const random = vi.spyOn(Math, 'random').mockImplementation(seededRandom(rngSeed));
      try {
        const result = new BetGenerator().generateOptimizedBets(budget, mode, 'random');
        const signatures = new Set<string>();
        const covered = new Set<number>();
        let spent = 0;
        for (const { numbers, cost } of result.bets) {
          expect(cost).toBe(BET_PRICES[numbers.length]);
          expect(numbers.every((number, index) =>
            Number.isInteger(number) && number >= 1 && number <= 60 && (index === 0 || number > numbers[index - 1]!)
          )).toBe(true);
          signatures.add(numbers.join());
          for (const number of numbers) covered.add(number);
          spent += Math.round(cost * 100);
        }
        expect(signatures.size).toBe(result.bets.length);
        expect(result.totalNumbers).toBe(covered.size);
        expect(spent).toBe(Math.round(result.totalCost * 100));
        expect(spent).toBeLessThanOrEqual(cents);
        expect(spent + Math.round(result.remainingBudget * 100)).toBe(cents);
      } finally {
        random.mockRestore();
      }
    },
  }));
