import { getDatabase } from '@/lib/db';
import { DECADES } from '@/lib/constants';
import { roundTo } from '@/lib/utils';
import { getDrawSnapshot } from '@/lib/analytics/draw-snapshot';

export interface DecadeStats {
  decade: string;
  totalOccurrences: number;
  percentage: number;
  expectedPercentage: number;
  deviation: number;
  topNumbers: Array<{ number: number; frequency: number }>;
}

export class DecadeAnalysisEngine {
  private readonly db = getDatabase();

  getDecadeDistribution(): DecadeStats[] {
    const snap = getDrawSnapshot(this.db);
    const totalNumbersDrawn = snap.count * 6;
    const expectedPercentage = 100 / DECADES.length;

    return DECADES.map((decade) => {
      const [min, max] = decade.range;
      const topNumbers = Array.from({ length: max - min + 1 }, (_, index) => {
        const number = min + index;
        return { number, frequency: snap.freq[number] ?? 0 };
      });
      const totalOccurrences = topNumbers.reduce((sum, row) => sum + row.frequency, 0);
      const percentage = totalNumbersDrawn > 0 ? (totalOccurrences / totalNumbersDrawn) * 100 : 0;
      topNumbers.sort((a, b) => b.frequency - a.frequency);

      return {
        decade: decade.label,
        totalOccurrences,
        percentage: roundTo(percentage),
        expectedPercentage: roundTo(expectedPercentage),
        deviation: roundTo(percentage - expectedPercentage),
        topNumbers: topNumbers.slice(0, 3),
      };
    });
  }
}
