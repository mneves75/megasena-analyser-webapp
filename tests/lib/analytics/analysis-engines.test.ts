// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PairAnalysisEngine } from '@/lib/analytics/pair-analysis';
import { PrizeCorrelationEngine } from '@/lib/analytics/prize-correlation';
import { StatisticsEngine } from '@/lib/analytics/statistics';
import { StreakAnalysisEngine } from '@/lib/analytics/streak-analysis';
import { TimeSeriesEngine, type TimePeriod } from '@/lib/analytics/time-series';
import { closeDatabase, getDatabase } from '@/lib/db';
import { insertDraw } from '@/tests/fixtures/draws';

/*
 * What the property over all counts (tests/properties/past-bugs.property.test.ts)
 * leaves out: averages, rates, thresholds, order and missing prizes.
 */
beforeEach(() => closeDatabase());

describe('StatisticsEngine', () => {
  it('sums up an empty archive', () => {
    expect(new StatisticsEngine().getDrawStatistics()).toMatchObject({
      totalDraws: 0, lastContestNumber: null, lastDrawDate: null,
      averagePrizeSena: 0, averagePrizeQuina: 0, accumulatedCount: 0, accumulationRate: 0,
    });
  });

  it('averages only the prizes that were paid and rates the accumulated draws', () => {
    insertDraw(1, '2025-01-01', [1, 2, 3, 4, 5, 6], { prize_sena: 1_000_000, prize_quina: 50_000 });
    insertDraw(2, '2025-01-04', [7, 8, 9, 10, 11, 12], { prize_sena: 2_000_000, prize_quina: 60_000 });
    insertDraw(3, '2025-01-08', [13, 14, 15, 16, 17, 18], { prize_sena: 0, accumulated: 1 });
    insertDraw(4, '2025-01-11', [19, 20, 21, 22, 23, 24], { accumulated: 1 });

    const statistics = new StatisticsEngine();
    expect(statistics.getDrawStatistics()).toMatchObject({
      totalDraws: 4, lastContestNumber: 4, lastDrawDate: '2025-01-11',
      averagePrizeSena: 1_500_000, averagePrizeQuina: 55_000, accumulatedCount: 2, accumulationRate: 50,
    });
    // /api/dashboard has always sent a missing prize as null, never as zero.
    expect(statistics.getDrawHistory(2).map((draw) => draw.prizeSena)).toEqual([null, 0]);
  });

  it('counts draws with consecutive numbers and draws with only even ones', () => {
    insertDraw(1, '2025-01-01', [1, 2, 10, 20, 30, 40]);
    insertDraw(2, '2025-01-04', [2, 4, 6, 8, 10, 12]);
    insertDraw(3, '2025-01-08', [1, 10, 20, 30, 59, 60]);
    insertDraw(4, '2025-01-11', [1, 3, 5, 7, 9, 11]);

    expect(new StatisticsEngine().detectPatterns()).toMatchObject([
      { type: 'consecutive', occurrences: 2, lastSeen: '2025-01-08' },
      { type: 'all_even', occurrences: 1, lastSeen: '2025-01-04' },
    ]);
  });
});

it('reading pairs never rebuilds an empty cache', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  insertDraw(1, '2026-01-01', [1, 2, 3, 4, 5, 6]);
  expect(new PairAnalysisEngine().getNumberPairs()).toEqual([]);
  expect(getDatabase().prepare('SELECT COUNT(*) AS count FROM number_pair_frequency').get()).toMatchObject({ count: 0 });
  warn.mockRestore();
});

describe('StreakAnalysisEngine', () => {
  // The cold list once came back in the order of the hot one, so a limit kept its least cold numbers.
  it('orders hot numbers from the hottest and cold numbers from the coldest', () => {
    let contest = 0;
    const draw = (times: number, numbers: number[]) => {
      for (let i = 0; i < times; i++) insertDraw(++contest, '2026-01-01', numbers);
    };
    draw(8, [7, 8, 9, 10, 11, 12]);
    draw(2, [13, 14, 15, 16, 17, 18]);
    // The window: 7 came up once, far below its usual share, and 8 to 60 not at all.
    draw(3, [1, 2, 3, 4, 5, 6]);
    draw(1, [1, 2, 3, 4, 5, 7]);

    const { hotNumbers, coldNumbers } = new StreakAnalysisEngine(4).getStreakSets(60, 60);
    expect(hotNumbers.map((entry) => entry.number)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(coldNumbers).toHaveLength(54);
    expect(coldNumbers[0]).toMatchObject({ number: 8, streakIntensity: 0 });
    expect(coldNumbers.at(-1)).toMatchObject({ number: 7, streakIntensity: 0.39 });
    expect(coldNumbers.find((entry) => entry.number === 13)?.lastDrawnContest).toBe(10);
  });

  it('shrinks the window to the draws that exist', () => {
    expect(new StreakAnalysisEngine(10).getHotStreaks()).toEqual([]);
    insertDraw(1, '2026-01-01', [1, 2, 3, 4, 5, 6]);
    expect(new StreakAnalysisEngine(10).getHotStreaks()[0]).toMatchObject({ number: 1, trend: 'normal', streakIntensity: 1 });
  });
});

it.each<[TimePeriod, Array<[string, number, number, number]>]>([
  ['yearly', [['2025', 1, 0, 0], ['2026', 3, 3, 0]]],
  ['quarterly', [['2025-Q4', 1, 0, 0], ['2026-Q1', 1, 0, 0], ['2026-Q2', 1, 1, 0], ['2026-Q3', 0, 1, 0], ['2026-Q4', 1, 1, 0]]],
  ['monthly', [['2025-12', 1, 0, 0], ['2026-01', 1, 0, 0], ['2026-04', 1, 1, 0], ['2026-08', 0, 1, 0], ['2026-11', 1, 1, 0]]],
])('time series count each number per period, zeros included: %s', (period, expected) => {
  insertDraw(1, '2025-12-31', [1, 2, 3, 4, 5, 6]);
  insertDraw(2, '2026-01-07', [1, 7, 8, 9, 10, 11]);
  insertDraw(3, '2026-04-19', [1, 12, 13, 14, 15, 16]);
  insertDraw(4, '2026-08-02', [12, 13, 14, 15, 16, 17]);
  insertDraw(5, '2026-11-25', [1, 12, 18, 19, 20, 21]);
  const series = new TimeSeriesEngine().getFrequencyTimeSeries([1, 12, 60], period);
  expect(series.map((point) => [point.period, point['num_1'], point['num_12'], point['num_60']])).toEqual(expected);
});

// "R$ 0,00M / 0x" rows: a number that was never in a paid draw has no average, and was ranked as the worst one.
it('ranks by average prize only the numbers seen in a draw that paid', () => {
  insertDraw(1, '2026-01-01', [13, 14, 15, 16, 17, 18], { prize_sena: 0 });
  expect(new PrizeCorrelationEngine().getCorrelationSets()).toEqual({ luckyNumbers: [], unluckyNumbers: [] });

  insertDraw(2, '2026-01-02', [1, 2, 3, 4, 5, 6], { prize_sena: 100_000 });
  insertDraw(3, '2026-01-03', [7, 8, 9, 10, 11, 12], { prize_sena: 10_000 });
  const { luckyNumbers, unluckyNumbers } = new PrizeCorrelationEngine().getCorrelationSets();
  expect(luckyNumbers.map((entry) => [entry.number, entry.averagePrizeSena])).toEqual([1, 2, 3, 4, 5, 6].map((n) => [n, 100_000]));
  expect(unluckyNumbers.map((entry) => [entry.number, entry.averagePrizeSena])).toEqual([7, 8, 9, 10, 11, 12].map((n) => [n, 10_000]));
});
