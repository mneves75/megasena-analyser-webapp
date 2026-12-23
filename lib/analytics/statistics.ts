import { getDatabase } from '@/lib/db';
import { withDatabaseTransaction } from '@/lib/db-transaction';
import { MEGASENA_CONSTANTS, STATISTICS_DISPLAY } from '@/lib/constants';
import { FLAG_ACCUMULATED, getDrawSnapshot, loadFreshDrawSnapshot } from '@/lib/analytics/draw-snapshot';

export interface NumberFrequency {
  number: number;
  frequency: number;
  lastDrawnContest: number | null;
  lastDrawnDate: string | null;
}

export interface DrawStatistics {
  totalDraws: number;
  lastDrawDate: string | null;
  lastContestNumber: number | null;
  mostFrequentNumbers: NumberFrequency[];
  leastFrequentNumbers: NumberFrequency[];
  averagePrizeSena: number;
  averagePrizeQuina: number;
  accumulatedCount: number;
  accumulationRate: number;
}

export interface Pattern {
  type: string;
  description: string;
  occurrences: number;
  lastSeen: string | null;
}

export class StatisticsEngine {
  private readonly db = getDatabase();

  getNumberFrequencies(): NumberFrequency[] {
    return this.db
      .prepare(
        `SELECT
          number,
          frequency,
          last_drawn_contest as lastDrawnContest,
          last_drawn_date as lastDrawnDate
         FROM number_frequency
         ORDER BY frequency DESC`
      )
      .all() as NumberFrequency[];
  }

  updateNumberFrequencies(): void {
    try {
      withDatabaseTransaction(this.db, () => {
        const snap = loadFreshDrawSnapshot(this.db);
        const updateStatement = this.db.prepare(
          `UPDATE number_frequency
           SET frequency = ?,
               last_drawn_contest = ?,
               last_drawn_date = ?,
               updated_at = CURRENT_TIMESTAMP
           WHERE number = ?`
        );

        for (let num = MEGASENA_CONSTANTS.MIN_NUMBER; num <= MEGASENA_CONSTANTS.MAX_NUMBER; num++) {
          const last = snap.lastIdx[num]!;
          updateStatement.run(
            snap.freq[num]!,
            last >= 0 ? snap.contests[last]! : null,
            last >= 0 ? snap.dates[last]! : null,
            num
          );
        }
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      throw new Error(`Failed to update number frequencies: ${errorMessage}`, { cause: error });
    }
  }

  /**
   * Draw count and latest draw for `/api/health`. Also touches `number_frequency`
   * so health still fails 503 when the analytics cache table is unreadable.
   */
  getDrawSummary(): Pick<DrawStatistics, 'totalDraws' | 'lastDrawDate' | 'lastContestNumber'> {
    this.db.prepare('SELECT 1 FROM number_frequency LIMIT 1').get();
    const totalDraws = (
      this.db.prepare('SELECT COUNT(*) as count FROM draws').get() as { count: number }
    ).count;
    const lastDraw = this.db
      .prepare('SELECT contest_number, draw_date FROM draws ORDER BY contest_number DESC LIMIT 1')
      .get() as { contest_number: number; draw_date: string } | undefined;

    return {
      totalDraws,
      lastDrawDate: lastDraw?.draw_date || null,
      lastContestNumber: lastDraw?.contest_number || null,
    };
  }

  getDrawStatistics(): DrawStatistics {
    const snap = getDrawSnapshot(this.db);
    const totalDraws = snap.count;
    const lastContestNumber = totalDraws > 0 ? snap.contests[totalDraws - 1]! : null;
    const lastDrawDate = totalDraws > 0 ? snap.dates[totalDraws - 1]! : null;

    const frequencies = this.getNumberFrequencies();
    const mostFrequent = frequencies.slice(0, STATISTICS_DISPLAY.DASHBOARD_TOP_COUNT);
    const leastFrequent = [...frequencies].reverse().slice(0, STATISTICS_DISPLAY.DASHBOARD_TOP_COUNT);

    // Kahan compensated summation matches SQLite's AVG() accuracy across thousands of rows.
    let senaSum = 0;
    let senaErr = 0;
    let senaCount = 0;
    let quinaSum = 0;
    let quinaErr = 0;
    let quinaCount = 0;
    let accumulated = 0;

    for (let i = 0; i < totalDraws; i++) {
      const ps = snap.prizeSena[i]!;
      if (ps > 0) {
        const y = ps - senaErr;
        const t = senaSum + y;
        senaErr = t - senaSum - y;
        senaSum = t;
        senaCount++;
      }
      const pq = snap.prizeQuina[i]!;
      if (pq > 0) {
        const y = pq - quinaErr;
        const t = quinaSum + y;
        quinaErr = t - quinaSum - y;
        quinaSum = t;
        quinaCount++;
      }
      if ((snap.flags[i]! & FLAG_ACCUMULATED) !== 0) accumulated++;
    }

    return {
      totalDraws,
      lastDrawDate,
      lastContestNumber,
      mostFrequentNumbers: mostFrequent,
      leastFrequentNumbers: leastFrequent,
      averagePrizeSena: senaCount > 0 ? senaSum / senaCount : 0,
      averagePrizeQuina: quinaCount > 0 ? quinaSum / quinaCount : 0,
      accumulatedCount: accumulated,
      accumulationRate: totalDraws > 0 ? (accumulated / totalDraws) * 100 : 0,
    };
  }

  detectPatterns(): Pattern[] {
    const snap = getDrawSnapshot(this.db);
    let consecutiveCount = 0;
    let consecutiveLast: string | null = null;
    let allEvenCount = 0;
    let allEvenLast: string | null = null;

    for (let i = 0; i < snap.count; i++) {
      const b = i * 6;
      const n1 = snap.numbers[b]!;
      const n2 = snap.numbers[b + 1]!;
      const n3 = snap.numbers[b + 2]!;
      const n4 = snap.numbers[b + 3]!;
      const n5 = snap.numbers[b + 4]!;
      const n6 = snap.numbers[b + 5]!;

      if (n2 === n1 + 1 || n3 === n2 + 1 || n4 === n3 + 1 || n5 === n4 + 1 || n6 === n5 + 1) {
        consecutiveCount++;
        consecutiveLast = snap.dates[i]!;
      }
      if (((n1 | n2 | n3 | n4 | n5 | n6) & 1) === 0) {
        allEvenCount++;
        allEvenLast = snap.dates[i]!;
      }
    }

    return [
      {
        type: 'consecutive',
        description: 'Números consecutivos no sorteio',
        occurrences: consecutiveCount,
        lastSeen: consecutiveLast,
      },
      {
        type: 'all_even',
        description: 'Todos os números pares',
        occurrences: allEvenCount,
        lastSeen: allEvenLast,
      },
    ];
  }

  getDrawHistory(limit: number = STATISTICS_DISPLAY.RECENT_DRAWS_DEFAULT): Array<{
    contestNumber: number;
    drawDate: string;
    numbers: number[];
    prizeSena: number | null;
    accumulated: boolean;
  }> {
    const snap = getDrawSnapshot(this.db);
    const take = Math.max(0, Math.min(limit, snap.count));
    const result = new Array<{
      contestNumber: number;
      drawDate: string;
      numbers: number[];
      prizeSena: number | null;
      accumulated: boolean;
    }>(take);

    for (let k = 0; k < take; k++) {
      const i = snap.count - 1 - k;
      const b = i * 6;
      const ps = snap.prizeSena[i]!;
      result[k] = {
        contestNumber: snap.contests[i]!,
        drawDate: snap.dates[i]!,
        numbers: [
          snap.numbers[b]!,
          snap.numbers[b + 1]!,
          snap.numbers[b + 2]!,
          snap.numbers[b + 3]!,
          snap.numbers[b + 4]!,
          snap.numbers[b + 5]!,
        ],
        // /api/dashboard has always sent a stored NULL as null, not 0.
        prizeSena: Number.isNaN(ps) ? null : ps,
        accumulated: (snap.flags[i]! & FLAG_ACCUMULATED) !== 0,
      };
    }

    return result;
  }
}
