import { beforeAll, expect, it } from 'vitest';
import { getDatabase, runMigrations } from '@/lib/db';
import { withDatabaseTransaction } from '@/lib/db-transaction';
import { appendDraws, parseSeedDraws, type Draw } from '@/lib/draw-ingestion';
import { checkProperty, integer, lotteryNumbers, pick } from './check-property';

beforeAll(() => runMigrations());

function draw(contest: number, date: string, numbers: number[]): Draw {
  return { contest, date, numbers, prizeSena: null, winnersSena: 0, prizeQuina: null, winnersQuina: 0,
    prizeQuadra: null, winnersQuadra: 0, totalCollection: null, accumulated: false,
    accumulatedValue: null, nextEstimatedPrize: null, specialDraw: false };
}

it('canonicalizes seed rows and rolls back a gap, conflicting draw or nonincreasing date', () =>
  checkProperty({
    seed: 0xd2a1,
    generate: random => ({ day: integer(random, 1, 27), numbers: lotteryNumbers(random),
      rejection: pick(random, ['gap', 'conflict', 'date'] as const) }),
    shrink: value => [{ ...value, day: 1 }, { ...value, numbers: [1, 2, 3, 4, 5, 6] }],
    check: ({ day, numbers, rejection }) => {
      const isoDate = (offset: number) => `2000-02-${String(day + offset).padStart(2, '0')}`;
      const [first, next] = parseSeedDraws([draw(1, isoDate(0), numbers), draw(2, isoDate(1), numbers)]);
      expect(first?.numbers).toEqual([...numbers].sort((a, b) => a - b));
      expect(() => parseSeedDraws([first, first])).toThrow();
      expect(() => parseSeedDraws([draw(1, '2001-02-29', numbers)])).toThrow();
      const db = getDatabase();
      const count = () => db.prepare('SELECT COUNT(*) AS count FROM draws').get();
      const before = count();
      const rollback = new Error('isolate property case');
      try {
        withDatabaseTransaction(db, () => {
          expect(appendDraws([first!])).toBe(1);
          expect(appendDraws([first!])).toBe(0);
          const invalid = {
            gap: { ...next!, contest: 3 },
            conflict: { ...first!, date: isoDate(1) },
            date: { ...next!, date: isoDate(0) },
          }[rejection];
          expect(() => appendDraws([invalid])).toThrow();
          expect(appendDraws([next!])).toBe(1);
          throw rollback;
        });
      } catch (error) {
        if (error !== rollback) throw error;
      }
      expect(count()).toEqual(before);
    },
  }));
