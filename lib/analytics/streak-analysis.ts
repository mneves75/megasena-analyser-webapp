import { getDatabase } from '@/lib/db';
import { CHART_CONFIG } from '@/lib/constants';
import { roundTo } from '@/lib/utils';
import { getDrawSnapshot } from '@/lib/analytics/draw-snapshot';

export interface StreakStats {
  number: number;
  recentOccurrences: number;
  overallFrequency: number;
  trend: 'hot' | 'normal' | 'cold';
  streakIntensity: number;
  lastDrawnContest: number | null;
}

export interface StreakSets {
  hotNumbers: StreakStats[];
  coldNumbers: StreakStats[];
}

export class StreakAnalysisEngine {
  private readonly db = getDatabase();
  private readonly windowSize: number;

  constructor(windowSize: number = CHART_CONFIG.DEFAULT_STREAK_WINDOW) {
    this.windowSize = windowSize;
  }

  getHotStreaks(): StreakStats[] {
    const snap = getDrawSnapshot(this.db);
    const totalDraws = snap.count;
    if (totalDraws === 0) return [];

    const windowLen = Math.min(this.windowSize, totalDraws);
    const recentCount = new Int32Array(61);
    for (let i = totalDraws - windowLen; i < totalDraws; i++) {
      const base = i * 6;
      for (let k = 0; k < 6; k++) {
        const num = snap.numbers[base + k]!;
        recentCount[num] = recentCount[num]! + 1;
      }
    }

    const results: StreakStats[] = [];
    for (let num = 1; num <= 60; num++) {
      const recentOccurrences = recentCount[num]!;
      const overallFrequency = snap.freq[num]!;
      const last = snap.lastIdx[num]!;
      const expectedRecent = (overallFrequency / totalDraws) * windowLen;
      const streakIntensity = expectedRecent > 0 ? recentOccurrences / expectedRecent : 0;
      const trend: StreakStats['trend'] =
        streakIntensity >= 1.5 ? 'hot' : streakIntensity <= 0.5 ? 'cold' : 'normal';

      results.push({
        number: num,
        recentOccurrences,
        overallFrequency,
        trend,
        streakIntensity: roundTo(streakIntensity),
        lastDrawnContest: last >= 0 ? snap.contests[last]! : null,
      });
    }

    return results.sort((a, b) => b.streakIntensity - a.streakIntensity);
  }

  getStreakSets(hotLimit: number = 10, coldLimit: number = 10): StreakSets {
    const streaks = this.getHotStreaks();
    return {
      hotNumbers: streaks.filter((s) => s.trend === 'hot').slice(0, hotLimit),
      coldNumbers: streaks
        .filter((s) => s.trend === 'cold')
        .sort((a, b) => a.streakIntensity - b.streakIntensity || a.number - b.number)
        .slice(0, coldLimit),
    };
  }

  getHotNumbers(limit: number = 10): StreakStats[] {
    return this.getStreakSets(limit, 0).hotNumbers;
  }
}
