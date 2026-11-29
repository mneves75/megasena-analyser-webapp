import { getDatabase } from '@/lib/db';
import { PRIME_NUMBERS } from '@/lib/constants';
import { roundTo } from '@/lib/utils';
import { getDrawSnapshot } from '@/lib/analytics/draw-snapshot';

export interface PrimeStats {
  totalPrimes: number;
  averagePrimesPerDraw: number;
  distribution: Array<{ primeCount: number; occurrences: number; percentage: number }>;
  mostCommonCount: number;
  primeFrequencies: Array<{ number: number; frequency: number; isPrime: boolean }>;
}

const PRIME_TABLE = new Uint8Array(61);
for (const p of PRIME_NUMBERS) PRIME_TABLE[p] = 1;

export class PrimeAnalysisEngine {
  private readonly db = getDatabase();

  isPrime(num: number): boolean {
    return num >= 1 && num <= 60 && PRIME_TABLE[num] === 1;
  }

  getPrimeDistribution(): PrimeStats {
    const snap = getDrawSnapshot(this.db);
    const totalDraws = snap.count;
    const counts = new Int32Array(7);
    let totalPrimeCount = 0;

    for (let i = 0; i < totalDraws; i++) {
      const base = i * 6;
      let primeCount = 0;
      for (let k = 0; k < 6; k++) {
        primeCount += PRIME_TABLE[snap.numbers[base + k]!] ?? 0;
      }
      totalPrimeCount += primeCount;
      counts[primeCount] = counts[primeCount]! + 1;
    }

    const distribution = Array.from({ length: 7 }, (_, primeCount) => ({
      primeCount,
      occurrences: counts[primeCount]!,
      percentage: roundTo(totalDraws > 0 ? (counts[primeCount]! / totalDraws) * 100 : 0),
    }));
    const mostCommon = distribution.reduce((prev, curr) => (curr.occurrences > prev.occurrences ? curr : prev));

    const primeFrequencies = PRIME_NUMBERS.map((number) => ({
      number,
      frequency: snap.freq[number] ?? 0,
      isPrime: true,
    })).sort((a, b) => b.frequency - a.frequency);

    return {
      totalPrimes: PRIME_NUMBERS.length,
      averagePrimesPerDraw: totalDraws > 0 ? totalPrimeCount / totalDraws : 0,
      distribution: distribution.sort((a, b) => b.occurrences - a.occurrences),
      mostCommonCount: mostCommon.primeCount,
      primeFrequencies: primeFrequencies.slice(0, 10),
    };
  }
}
