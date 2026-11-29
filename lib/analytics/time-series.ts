import { getDatabase } from '@/lib/db';
import { getDrawSnapshot } from '@/lib/analytics/draw-snapshot';

export interface TimeSeriesData {
  period: string;
  [key: string]: string | number;
}

export type TimePeriod = 'yearly' | 'quarterly' | 'monthly';

function extractPeriod(drawDate: string, period: TimePeriod): string | null {
  if (!/^\d{4}-\d{2}-\d{2}/.test(drawDate)) return null;
  if (period === 'monthly') return drawDate.slice(0, 7);
  if (period === 'quarterly') {
    const month = Number(drawDate.slice(5, 7));
    if (month < 1 || month > 12) return null;
    return `${drawDate.slice(0, 4)}-Q${Math.floor((month - 1) / 3) + 1}`;
  }
  return drawDate.slice(0, 4);
}

export class TimeSeriesEngine {
  private readonly db = getDatabase();

  getFrequencyTimeSeries(numbers: number[], period: TimePeriod = 'yearly'): TimeSeriesData[] {
    const snap = getDrawSnapshot(this.db);
    const wanted = new Uint8Array(61);
    for (const num of numbers) {
      if (num >= 1 && num <= 60) wanted[num] = 1;
    }

    const byPeriod = new Map<string, TimeSeriesData>();
    for (let i = 0; i < snap.count; i++) {
      const bucket = extractPeriod(snap.dates[i]!, period);
      if (bucket === null) continue;
      let point = byPeriod.get(bucket);
      if (!point) {
        point = { period: bucket };
        for (const num of numbers) point[`num_${num}`] = 0;
        byPeriod.set(bucket, point);
      }
      if (numbers.length === 0) continue;
      const base = i * 6;
      for (let k = 0; k < 6; k++) {
        const num = snap.numbers[base + k]!;
        if (wanted[num]) {
          point[`num_${num}`] = (point[`num_${num}`] as number) + 1;
        }
      }
    }

    return [...byPeriod.values()].sort((a, b) => a.period.localeCompare(b.period));
  }

  getAvailablePeriods(period: TimePeriod = 'yearly'): string[] {
    const snap = getDrawSnapshot(this.db);
    const periods = new Set<string>();
    for (let i = 0; i < snap.count; i++) {
      const bucket = extractPeriod(snap.dates[i]!, period);
      if (bucket !== null) periods.add(bucket);
    }
    return [...periods].sort();
  }
}
