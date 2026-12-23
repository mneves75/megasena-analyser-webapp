import { getDatabase } from '@/lib/db';
import { withDatabaseTransaction } from '@/lib/db-transaction';
import { MEGASENA_CONSTANTS } from '@/lib/constants';
import { logger } from '@/lib/logger';
import { roundTo } from '@/lib/utils';
import { getDrawSnapshot } from '@/lib/analytics/draw-snapshot';

export interface PairStats {
  pair: [number, number];
  frequency: number;
  expectedFrequency: number;
  correlation: number;
  lastSeenContest: number | null;
  lastSeenDate: string | null;
}

/**
 * Expected number of draws in which two specific numbers co-occur without
 * replacement from 60 balls: reduces under uniform history to `N * (6/60) * (5/59)`.
 */
export function expectedPairFrequency(
  freq1: number,
  freq2: number,
  totalDraws: number
): number {
  if (totalDraws <= 0) return 0;
  const perDraw1 = freq1 / totalDraws;
  const perDraw2 = freq2 / totalDraws;
  const slotsAfterFirst =
    (MEGASENA_CONSTANTS.NUMBERS_PER_BET - 1) / MEGASENA_CONSTANTS.NUMBERS_PER_BET;
  const ballsAfterFirst = MEGASENA_CONSTANTS.MAX_NUMBER / (MEGASENA_CONSTANTS.MAX_NUMBER - 1);
  return totalDraws * perDraw1 * perDraw2 * slotsAfterFirst * ballsAfterFirst;
}

export class PairAnalysisEngine {
  private readonly db = getDatabase();

  updatePairFrequencies(): void {
    try {
      withDatabaseTransaction(this.db, () => {
        this.db.prepare('DELETE FROM number_pair_frequency').run();
        const snap = getDrawSnapshot(this.db);
        const totalDraws = snap.count;
        if (totalDraws === 0) return;

        // Flat upper-triangular 61x61 tables avoid ~1,770 string keys & map allocations.
        const pairFreq = new Int32Array(61 * 61);
        const pairLastIdx = new Int32Array(61 * 61).fill(-1);

        for (let i = 0; i < totalDraws; i++) {
          const base = i * 6;
          for (let a = 0; a < 6; a++) {
            const n1 = snap.numbers[base + a]!;
            for (let b = a + 1; b < 6; b++) {
              const n2 = snap.numbers[base + b]!;
              const slot = n1 * 61 + n2;
              pairFreq[slot] = pairFreq[slot]! + 1;
              pairLastIdx[slot] = i; // Ascending contest_number order -> latest wins.
            }
          }
        }

        const insertStmt = this.db.prepare(
          `INSERT INTO number_pair_frequency
           (number_1, number_2, frequency, correlation, last_occurred_contest, last_occurred_date)
           VALUES (?, ?, ?, ?, ?, ?)`
        );

        for (let n1 = 1; n1 <= 60; n1++) {
          const f1 = snap.freq[n1]!;
          if (f1 === 0) continue;
          for (let n2 = n1 + 1; n2 <= 60; n2++) {
            const slot = n1 * 61 + n2;
            const count = pairFreq[slot]!;
            if (count === 0) continue;
            const expected = expectedPairFrequency(f1, snap.freq[n2]!, totalDraws);
            const correlation = expected > 0 ? count / expected : 0;
            const last = pairLastIdx[slot]!;
            insertStmt.run(n1, n2, count, correlation, snap.contests[last]!, snap.dates[last]!);
          }
        }
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      throw new Error(`Failed to update pair frequencies: ${errorMessage}`, { cause: error });
    }
  }

  getNumberPairs(minOccurrences: number = 1): PairStats[] {
    const hasAny = this.db.prepare('SELECT 1 FROM number_pair_frequency LIMIT 1').get();
    if (!hasAny) {
      logger.warn('analytics.pair_cache_empty', {
        action: 'run_pair_frequency_ingestion',
      });
      return [];
    }

    const snap = getDrawSnapshot(this.db);
    const totalDraws = snap.count;
    const pairs = this.db
      .prepare(
        `SELECT number_1, number_2, frequency, last_occurred_contest, last_occurred_date
         FROM number_pair_frequency
         WHERE frequency >= ?
         ORDER BY frequency DESC
         LIMIT 50`
      )
      .all(minOccurrences) as Array<{
      number_1: number;
      number_2: number;
      frequency: number;
      last_occurred_contest: number | null;
      last_occurred_date: string | null;
    }>;

    return pairs.map((pair) => {
      const expectedFrequency = expectedPairFrequency(
        snap.freq[pair.number_1] ?? 0,
        snap.freq[pair.number_2] ?? 0,
        totalDraws
      );
      const correlation = expectedFrequency > 0 ? pair.frequency / expectedFrequency : 0;
      return {
        pair: [pair.number_1, pair.number_2],
        frequency: pair.frequency,
        expectedFrequency: roundTo(expectedFrequency),
        correlation: roundTo(correlation),
        lastSeenContest: pair.last_occurred_contest,
        lastSeenDate: pair.last_occurred_date,
      };
    });
  }
}
