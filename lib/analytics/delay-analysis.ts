import { getDatabase } from '@/lib/db';
import { MEGASENA_CONSTANTS } from '@/lib/constants';
import { getDrawSnapshot } from '@/lib/analytics/draw-snapshot';

export interface DelayStats {
  number: number;
  delayDraws: number;
  lastDrawnContest: number | null;
  lastDrawnDate: string | null;
  averageDelay: number;
  delayCategory: 'recent' | 'normal' | 'overdue' | 'critical';
}

export class DelayAnalysisEngine {
  private readonly db = getDatabase();

  getNumberDelays(): DelayStats[] {
    const snap = getDrawSnapshot(this.db);
    const totalDraws = snap.count;
    if (totalDraws === 0) return [];

    const results: DelayStats[] = [];
    for (let num = MEGASENA_CONSTANTS.MIN_NUMBER; num <= MEGASENA_CONSTANTS.MAX_NUMBER; num++) {
      const totalOccurrences = snap.freq[num] ?? 0;
      const last = snap.lastIdx[num] ?? -1;
      const lastDrawnContest = last >= 0 ? snap.contests[last]! : null;
      const lastDrawnDate = last >= 0 ? snap.dates[last]! : null;
      const delayDraws = last >= 0 ? totalDraws - 1 - last : totalDraws;
      const averageDelay = totalOccurrences > 0 ? totalDraws / totalOccurrences : totalDraws;

      let delayCategory: DelayStats['delayCategory'];
      if (delayDraws <= 5) delayCategory = 'recent';
      else if (delayDraws <= averageDelay) delayCategory = 'normal';
      else if (delayDraws <= averageDelay * 1.5) delayCategory = 'overdue';
      else delayCategory = 'critical';

      results.push({
        number: num,
        delayDraws,
        lastDrawnContest,
        lastDrawnDate,
        averageDelay: Math.round(averageDelay),
        delayCategory,
      });
    }

    return results.sort((a, b) => b.delayDraws - a.delayDraws);
  }

  getDelayDistribution(
    delays: DelayStats[] = this.getNumberDelays()
  ): Array<{ category: string; count: number }> {
    const counts = { recent: 0, normal: 0, overdue: 0, critical: 0 };
    for (const d of delays) counts[d.delayCategory]++;
    return [
      { category: 'Recente (≤5)', count: counts.recent },
      { category: 'Normal', count: counts.normal },
      { category: 'Atrasado', count: counts.overdue },
      { category: 'Crítico', count: counts.critical },
    ];
  }
}
