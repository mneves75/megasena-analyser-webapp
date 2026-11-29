import { getDatabase } from '@/lib/db';
import { roundTo } from '@/lib/utils';
import { getDrawSnapshot } from '@/lib/analytics/draw-snapshot';

export interface ParityStats {
  evenCount: number;
  oddCount: number;
  occurrences: number;
  percentage: number;
  isBalanced: boolean;
}

export class ParityAnalysisEngine {
  private readonly db = getDatabase();

  getParityDistribution(): ParityStats[] {
    const snap = getDrawSnapshot(this.db);
    const totalDraws = snap.count;
    const counts = new Int32Array(7);

    for (let i = 0; i < totalDraws; i++) {
      const base = i * 6;
      let even = 0;
      for (let k = 0; k < 6; k++) {
        if ((snap.numbers[base + k]! & 1) === 0) even++;
      }
      counts[even] = counts[even]! + 1;
    }

    const results: ParityStats[] = [];
    for (let evenCount = 0; evenCount <= 6; evenCount++) {
      const occurrences = counts[evenCount]!;
      results.push({
        evenCount,
        oddCount: 6 - evenCount,
        occurrences,
        percentage: roundTo(totalDraws > 0 ? (occurrences / totalDraws) * 100 : 0),
        isBalanced: evenCount >= 2 && evenCount <= 4,
      });
    }

    return results.sort((a, b) => b.occurrences - a.occurrences);
  }

  getParityStats(): {
    mostCommon: ParityStats;
    leastCommon: ParityStats;
    balancedPercentage: number;
  } {
    const distribution = this.getParityDistribution();
    const totalDraws = distribution.reduce((sum, d) => sum + d.occurrences, 0);
    const fallback: ParityStats = { evenCount: 0, oddCount: 0, occurrences: 0, percentage: 0, isBalanced: false };
    const balancedCount = distribution.filter((d) => d.isBalanced).reduce((sum, d) => sum + d.occurrences, 0);

    return {
      mostCommon: distribution[0] ?? fallback,
      leastCommon: distribution.at(-1) ?? fallback,
      balancedPercentage: roundTo(totalDraws > 0 ? (balancedCount / totalDraws) * 100 : 0),
    };
  }
}
