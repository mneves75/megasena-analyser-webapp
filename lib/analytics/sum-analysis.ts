import { getDatabase } from '@/lib/db';
import { roundTo } from '@/lib/utils';
import { getDrawSnapshot } from '@/lib/analytics/draw-snapshot';

export interface SumStats {
  distribution: Array<{ sum: number; count: number }>;
  mean: number;
  median: number;
  mode: number;
  stdDev: number;
  percentiles: { p5: number; p25: number; p50: number; p75: number; p95: number };
  minSum: number;
  maxSum: number;
  totalDraws: number;
}

function percentile(sorted: Int32Array, p: number): number {
  const index = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(index);
  const hi = Math.ceil(index);
  const loVal = sorted[lo]!;
  return lo === hi ? loVal : loVal * (1 - (index - lo)) + sorted[hi]! * (index - lo);
}

export class SumAnalysisEngine {
  private readonly db = getDatabase();

  getSumDistribution(): SumStats {
    const snap = getDrawSnapshot(this.db);
    const totalDraws = snap.count;
    if (totalDraws === 0) {
      return {
        distribution: [],
        mean: 0,
        median: 0,
        mode: 0,
        stdDev: 0,
        percentiles: { p5: 0, p25: 0, p50: 0, p75: 0, p95: 0 },
        minSum: 0,
        maxSum: 0,
        totalDraws: 0,
      };
    }

    const sorted = new Int32Array(totalDraws);
    const sumCounts = new Map<number, number>();
    let total = 0;

    for (let i = 0; i < totalDraws; i++) {
      const sum = snap.sums[i]!;
      sorted[i] = sum;
      total += sum;
      sumCounts.set(sum, (sumCounts.get(sum) ?? 0) + 1);
    }

    sorted.sort();
    const mean = total / totalDraws;
    const mid = Math.floor(totalDraws / 2);
    const median = totalDraws % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;

    let mode = 0;
    let maxCount = 0;
    for (const [sum, count] of sumCounts) {
      if (count > maxCount) {
        maxCount = count;
        mode = sum;
      }
    }

    let varianceSum = 0;
    for (let i = 0; i < totalDraws; i++) {
      const diff = sorted[i]! - mean;
      varianceSum += diff * diff;
    }

    const distribution = Array.from(sumCounts.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([sum, count]) => ({ sum, count }));

    return {
      distribution,
      mean: roundTo(mean),
      median,
      mode,
      stdDev: roundTo(Math.sqrt(varianceSum / totalDraws)),
      percentiles: {
        p5: percentile(sorted, 5),
        p25: percentile(sorted, 25),
        p50: percentile(sorted, 50),
        p75: percentile(sorted, 75),
        p95: percentile(sorted, 95),
      },
      minSum: sorted[0]!,
      maxSum: sorted[totalDraws - 1]!,
      totalDraws,
    };
  }
}
