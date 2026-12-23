// @vitest-environment node
// This suite also runs under Bun (`bun run test:sqlite`). It touches only the database, and
// jsdom 31 cannot start under Bun 1.4.2, the project's minimum, so it must not ask for a DOM.
import { beforeEach, describe, expect, it } from 'vitest';
import { DelayAnalysisEngine } from '@/lib/analytics/delay-analysis';
import { getDatabase, runMigrations } from '@/lib/db';
import { insertDraw } from '@/tests/fixtures/draws';

describe('DelayAnalysisEngine', () => {
  beforeEach(() => {
    runMigrations();
    getDatabase().prepare('DELETE FROM draws').run();
  });

  it('has no delays without draws, and the database refuses a draw with repeated numbers', () => {
    expect(() => insertDraw(1, '2025-01-01', [5, 5, 5, 5, 5, 5])).toThrow('draw numbers must be unique');
    expect(new DelayAnalysisEngine().getNumberDelays()).toEqual([]);
  });

  it('measures each delay in stored draws and grades it against the average of its number', () => {
    // Twenty draws of an archive that starts at contest 2900: delays count draws, not contest numbers.
    const drawnAt: Record<number, number[]> = { 1: [0, 1], 2: [1, 5], 3: [0, 11], 4: [17, 18] };
    for (let index = 0; index < 20; index++) {
      const chosen = Object.keys(drawnAt).map(Number).filter((number) => drawnAt[number]!.includes(index));
      const others = [10, 11, 12, 13, 14, 15].slice(chosen.length);
      insertDraw(2900 + index, `2025-01-${String(index + 1).padStart(2, '0')}`, [...chosen, ...others]);
    }

    const delays = new DelayAnalysisEngine().getNumberDelays();
    expect(delays).toHaveLength(60);
    const row = (number: number) => {
      const found = delays.find((delay) => delay.number === number)!;
      return [found.delayDraws, found.averageDelay, found.lastDrawnContest, found.delayCategory];
    };
    expect(row(1)).toEqual([18, 10, 2901, 'critical']);
    expect(row(2)).toEqual([14, 10, 2905, 'overdue']);
    expect(row(3)).toEqual([8, 10, 2911, 'normal']);
    expect(row(4)).toEqual([1, 10, 2918, 'recent']);
    // Never drawn: it has waited for the whole archive.
    expect(row(60)).toEqual([20, 20, null, 'normal']);
    const order = delays.map((delay) => delay.delayDraws);
    expect(order).toEqual([...order].sort((a, b) => b - a));
  });
});
