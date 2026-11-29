import { getDatabase } from '@/lib/db';
import { roundTo } from '@/lib/utils';
import { getDrawSnapshot } from '@/lib/analytics/draw-snapshot';

export interface PrizeCorrelation {
  number: number;
  frequency: number;
  averagePrizeSena: number;
  averagePrizeQuina: number;
  totalWinsSena: number;
  totalWinsQuina: number;
  correlationScore: number;
  prizeDrawCount: number;
}

export interface PrizeCorrelationSets {
  luckyNumbers: PrizeCorrelation[];
  unluckyNumbers: PrizeCorrelation[];
}

export class PrizeCorrelationEngine {
  private readonly db = getDatabase();

  getPrizeCorrelation(): PrizeCorrelation[] {
    const snap = getDrawSnapshot(this.db);
    let overallSenaSum = 0;
    let overallSenaCount = 0;

    const senaSum = new Float64Array(61);
    const senaCount = new Int32Array(61);
    const quinaSum = new Float64Array(61);
    const quinaCount = new Int32Array(61);
    const winsSena = new Int32Array(61);
    const winsQuina = new Int32Array(61);

    for (let i = 0; i < snap.count; i++) {
      const ps = snap.prizeSena[i]!;
      const pq = snap.prizeQuina[i]!;
      const hasSena = ps > 0;
      const hasQuina = pq > 0;
      const hasWinSena = snap.winnersSena[i]! > 0 ? 1 : 0;
      const hasWinQuina = snap.winnersQuina[i]! > 0 ? 1 : 0;
      if (hasSena) {
        overallSenaSum += ps;
        overallSenaCount++;
      }

      const base = i * 6;
      for (let k = 0; k < 6; k++) {
        const num = snap.numbers[base + k]!;
        if (hasSena) {
          senaSum[num] = senaSum[num]! + ps;
          senaCount[num] = senaCount[num]! + 1;
        }
        if (hasQuina) {
          quinaSum[num] = quinaSum[num]! + pq;
          quinaCount[num] = quinaCount[num]! + 1;
        }
        winsSena[num] = winsSena[num]! + hasWinSena;
        winsQuina[num] = winsQuina[num]! + hasWinQuina;
      }
    }

    const overallAvgSena = overallSenaCount > 0 ? overallSenaSum / overallSenaCount : 0;
    const results: PrizeCorrelation[] = [];
    for (let num = 1; num <= 60; num++) {
      const frequency = snap.freq[num]!;
      if (frequency === 0) continue;
      const avgSena = senaCount[num]! > 0 ? senaSum[num]! / senaCount[num]! : 0;
      const avgQuina = quinaCount[num]! > 0 ? quinaSum[num]! / quinaCount[num]! : 0;
      const correlationScore = overallAvgSena > 0 ? avgSena / overallAvgSena : 1;
      results.push({
        number: num,
        frequency,
        averagePrizeSena: roundTo(avgSena),
        averagePrizeQuina: roundTo(avgQuina),
        totalWinsSena: winsSena[num]!,
        totalWinsQuina: winsQuina[num]!,
        correlationScore: roundTo(correlationScore),
        prizeDrawCount: senaCount[num]!,
      });
    }

    return results.sort((a, b) => b.correlationScore - a.correlationScore);
  }

  getCorrelationSets(luckyLimit: number = 10, unluckyLimit: number = 10): PrizeCorrelationSets {
    const observed = this.getPrizeCorrelation().filter((c) => c.prizeDrawCount > 0);
    return {
      luckyNumbers: observed.filter((c) => c.correlationScore > 1).slice(0, luckyLimit),
      unluckyNumbers: observed
        .filter((c) => c.correlationScore < 1)
        .sort((a, b) => a.correlationScore - b.correlationScore)
        .slice(0, unluckyLimit),
    };
  }
}
