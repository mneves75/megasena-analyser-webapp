/**
 * What the archive says about numbers in general, for the dashboard, the statistics page
 * and their API. It all describes past draws; none of it says anything about the next one.
 */
import { appearances, archiveState, numberSummaries, perArchive, type Archive, type Draw } from './archive';

export const PRIMES: readonly number[] = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59];
const DECADES = [1, 11, 21, 31, 41, 51];
export const RECENT_DRAWS = 10;

const round = (value: number) => Math.round(value * 100) / 100;
const percent = (part: number, whole: number) => (part / whole) * 100;
const total = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0);

/** In how many of these draws a prize was paid, and the average. Whole cents add up exactly; reais would not. */
function prizesPaid(draws: readonly Draw[], tier: 'sena' | 'quina') {
  let count = 0;
  let cents = 0;
  for (const draw of draws) {
    if (draw[tier].winners === 0) continue;
    count++;
    cents += Math.round(draw[tier].prize * 100);
  }
  return { count, average: count === 0 ? 0 : cents / count / 100 };
}

/** Every number, the most drawn first; between equals, the lower number first. */
export const frequencies = perArchive((archive) => numberSummaries(archive)
  .map(({ number, frequency, lastAppearance }) => ({
    number, frequency, lastDrawnContest: lastAppearance.contestNumber, lastDrawnDate: lastAppearance.drawDate,
  }))
  .toSorted((a, b) => b.frequency - a.frequency));

export const summary = perArchive((archive) => {
  const accumulatedCount = archive.filter((draw) => draw.accumulated).length;
  return {
    ...archiveState(archive),
    mostFrequentNumbers: frequencies(archive).slice(0, 10),
    leastFrequentNumbers: frequencies(archive).slice(-10).toReversed(),
    averagePrizeSena: prizesPaid(archive, 'sena').average,
    averagePrizeQuina: prizesPaid(archive, 'quina').average,
    accumulatedCount,
    accumulationRate: percent(accumulatedCount, archive.length),
  };
});

export const patterns = perArchive((archive) => {
  const pattern = (type: string, description: string, matches: (numbers: readonly number[]) => boolean) => {
    const found = archive.filter((draw) => matches(draw.numbers));
    return { type, description, occurrences: found.length, lastSeen: found.at(-1)?.drawDate ?? null };
  };
  return [
    pattern('consecutive', 'Números consecutivos no sorteio', (numbers) => numbers.some((number, index) => numbers[index + 1] === number + 1)),
    pattern('all_even', 'Todos os números pares', (numbers) => numbers.every((number) => number % 2 === 0)),
  ];
});

/** How long each number has been waiting, the longest wait first. */
export const delays = perArchive((archive) => numberSummaries(archive).map(({ number, frequency, lastAppearance }) => {
  const delayDraws = lastAppearance.drawsSince;
  const averageDelay = archive.length / frequency;
  const delayCategory = delayDraws <= 5 ? 'recent' as const
    : delayDraws <= averageDelay ? 'normal' as const
      : delayDraws <= averageDelay * 1.5 ? 'overdue' as const : 'critical' as const;
  return {
    number, delayDraws, lastDrawnContest: lastAppearance.contestNumber, lastDrawnDate: lastAppearance.drawDate,
    averageDelay: Math.round(averageDelay), delayCategory,
  };
}).toSorted((a, b) => b.delayDraws - a.delayDraws));

export const delayDistribution = perArchive((archive) => {
  const count = (wanted: string) => delays(archive).filter(({ delayCategory }) => delayCategory === wanted).length;
  return [
    { category: 'Recente (≤5)', count: count('recent') },
    { category: 'Normal', count: count('normal') },
    { category: 'Atrasado', count: count('overdue') },
    { category: 'Crítico', count: count('critical') },
  ];
});

export const decades = perArchive((archive) => DECADES.map((first) => {
  const numbers = numberSummaries(archive).slice(first - 1, first + 9);
  const totalOccurrences = total(numbers.map(({ frequency }) => frequency));
  const percentage = percent(totalOccurrences, archive.length * 6);
  const expected = 100 / DECADES.length;
  return {
    decade: `${String(first).padStart(2, '0')}-${first + 9}`,
    totalOccurrences,
    percentage: round(percentage),
    expectedPercentage: round(expected),
    deviation: round(percentage - expected),
    topNumbers: numbers.map(({ number, frequency }) => ({ number, frequency })).toSorted((a, b) => b.frequency - a.frequency).slice(0, 3),
  };
}));

/** The 50 pairs that came up together most often, against what chance alone would give. */
export const pairs = perArchive((archive) => {
  // By the lower number times 100 plus the higher: how often a pair came up, and in which draw last.
  const counts = new Uint32Array(6061);
  const latest = new Uint32Array(6061);
  archive.forEach(({ numbers }, position) => {
    for (const low of numbers) {
      for (const high of numbers) {
        if (low >= high) continue;
        counts[low * 100 + high]!++;
        latest[low * 100 + high] = position;
      }
    }
  });
  const drawn = (number: number) => appearances(archive)[number]!.length;
  return Array.from(counts.keys())
    .toSorted((a, b) => counts[b]! - counts[a]! || a - b)
    .slice(0, 50)
    .map((key) => {
      const pair = [Math.floor(key / 100), key % 100] as const;
      const frequency = counts[key]!;
      const last = archive[latest[key]!]!;
      // After the first number, 5 of the 6 places and 59 of the 60 balls are left.
      const expected = (drawn(pair[0]) * drawn(pair[1]) / archive.length) * (5 / 6) * (60 / 59);
      return {
        pair, frequency, expectedFrequency: round(expected), correlation: round(frequency / expected),
        lastSeenContest: last.contestNumber, lastSeenDate: last.drawDate,
      };
    });
});

/** How many draws had 0 to 6 numbers of a kind. */
function countPerDraw(archive: Archive, matches: (number: number) => boolean) {
  const counts = Array.from({ length: 7 }, (_, count) => ({ count, occurrences: 0 }));
  for (const draw of archive) counts[draw.numbers.filter(matches).length]!.occurrences++;
  return counts;
}

export const parity = perArchive((archive) => countPerDraw(archive, (number) => number % 2 === 0)
  .map(({ count: evenCount, occurrences }) => ({
    evenCount,
    oddCount: 6 - evenCount,
    occurrences,
    percentage: round(percent(occurrences, archive.length)),
    isBalanced: evenCount >= 2 && evenCount <= 4,
  }))
  .toSorted((a, b) => b.occurrences - a.occurrences));

export const parityStats = perArchive((archive) => ({
  mostCommon: parity(archive)[0]!,
  leastCommon: parity(archive).at(-1)!,
  balancedPercentage: round(percent(total(parity(archive).filter((row) => row.isBalanced).map((row) => row.occurrences)), archive.length)),
}));

export const primes = perArchive((archive) => {
  const distribution = countPerDraw(archive, (number) => PRIMES.includes(number))
    .map(({ count: primeCount, occurrences }) => ({ primeCount, occurrences, percentage: round(percent(occurrences, archive.length)) }))
    .toSorted((a, b) => b.occurrences - a.occurrences);
  return {
    totalPrimes: PRIMES.length,
    averagePrimesPerDraw: total(distribution.map(({ primeCount, occurrences }) => primeCount * occurrences)) / archive.length,
    distribution,
    mostCommonCount: distribution[0]!.primeCount,
    primeFrequencies: frequencies(archive).filter(({ number }) => PRIMES.includes(number)).slice(0, 10)
      .map(({ number, frequency }) => ({ number, frequency, isPrime: true })),
  };
});

export const sumStats = perArchive((archive) => {
  const counts = new Map<number, number>();
  const sums = archive.map((draw) => total(draw.numbers));
  for (const sum of sums) counts.set(sum, (counts.get(sum) ?? 0) + 1);
  const mean = total(sums) / sums.length;
  const sorted = sums.toSorted((a, b) => a - b);
  const percentile = (percentage: number) => {
    const position = (percentage / 100) * (sorted.length - 1);
    const low = sorted[Math.floor(position)]!;
    const high = sorted[Math.ceil(position)]!;
    return low + (high - low) * (position % 1);
  };
  return {
    distribution: [...counts].map(([sum, count]) => ({ sum, count })).toSorted((a, b) => a.sum - b.sum),
    mean: round(mean),
    median: percentile(50),
    mode: [...counts].reduce((most, entry) => (entry[1] > most[1] ? entry : most))[0],
    stdDev: round(Math.sqrt(total(sums.map((sum) => (sum - mean) ** 2)) / sums.length)),
    percentiles: { p5: percentile(5), p25: percentile(25), p50: percentile(50), p75: percentile(75), p95: percentile(95) },
    minSum: sorted[0]!,
    maxSum: sorted.at(-1)!,
    totalDraws: archive.length,
  };
});

/** The last ten draws against each number's own average. */
export const streaks = perArchive((archive) => {
  const windowStart = archive.length - Math.min(RECENT_DRAWS, archive.length);
  const all = numberSummaries(archive).map(({ number, frequency, lastAppearance }) => {
    const recentOccurrences = appearances(archive)[number]!.filter((position) => position >= windowStart).length;
    const intensity = recentOccurrences / ((frequency / archive.length) * (archive.length - windowStart));
    return {
      number, recentOccurrences, overallFrequency: frequency,
      trend: intensity >= 1.5 ? 'hot' as const : intensity <= 0.5 ? 'cold' as const : 'normal' as const,
      streakIntensity: round(intensity), lastDrawnContest: lastAppearance.contestNumber,
    };
  }).toSorted((a, b) => b.streakIntensity - a.streakIntensity);
  return {
    hotNumbers: all.filter(({ trend }) => trend === 'hot').slice(0, 15),
    coldNumbers: all.filter(({ trend }) => trend === 'cold').toSorted((a, b) => a.streakIntensity - b.streakIntensity || a.number - b.number).slice(0, 15),
  };
});

/** The average prize of the draws each number was in, against the average of all draws. */
export const prizes = perArchive((archive) => {
  const overall = prizesPaid(archive, 'sena').average;
  const all = numberSummaries(archive).map(({ number, frequency }) => {
    const withNumber = appearances(archive)[number]!.map((position) => archive[position]!);
    const sena = prizesPaid(withNumber, 'sena');
    const quina = prizesPaid(withNumber, 'quina');
    return {
      number, frequency,
      averagePrizeSena: round(sena.average),
      averagePrizeQuina: round(quina.average),
      totalWinsSena: sena.count,
      totalWinsQuina: quina.count,
      correlationScore: round(sena.average / overall),
      prizeDrawCount: sena.count,
    };
  }).toSorted((a, b) => b.correlationScore - a.correlationScore);
  return {
    luckyNumbers: all.filter(({ correlationScore }) => correlationScore > 1).slice(0, 15),
    unluckyNumbers: all.filter(({ correlationScore }) => correlationScore < 1).toSorted((a, b) => a.correlationScore - b.correlationScore).slice(0, 15),
  };
});

/** The parts of `/api/statistics`, each sent when its parameter is `true`. */
export const sections = {
  delays: (archive: Archive) => ({ delays: delays(archive), delayDistribution: delayDistribution(archive) }),
  decades: (archive: Archive) => ({ decades: decades(archive) }),
  pairs: (archive: Archive) => ({ pairs: pairs(archive) }),
  parity: (archive: Archive) => ({ parity: parity(archive), parityStats: parityStats(archive) }),
  primes: (archive: Archive) => ({ primes: primes(archive) }),
  sum: (archive: Archive) => ({ sumStats: sumStats(archive) }),
  streaks,
  prize: prizes,
};

export function dashboard(archive: Archive) {
  return {
    statistics: summary(archive),
    recentDraws: archive.slice(-5).toReversed().map(({ contestNumber, drawDate, numbers, sena, accumulated }) => (
      { contestNumber, drawDate, numbers, prizeSena: sena.prize, accumulated })),
    hotNumbers: streaks(archive).hotNumbers.slice(0, 10),
  };
}

const periods = {
  yearly: (date: string) => date.slice(0, 4),
  quarterly: (date: string) => `${date.slice(0, 4)}-Q${Math.ceil(Number(date.slice(5, 7)) / 3)}`,
  monthly: (date: string) => date.slice(0, 7),
};
export type Period = keyof typeof periods;
export const isPeriod = (value: string): value is Period => Object.hasOwn(periods, value);

/** How many times each of `numbers` came up in each year, quarter or month. */
export function trends(archive: Archive, numbers: readonly number[], period: Period) {
  return [...Map.groupBy(archive, (draw) => periods[period](draw.drawDate))].map(([name, draws]) => ({
    period: name,
    ...Object.fromEntries(numbers.map((number) => [`num_${number}`, draws.filter((draw) => draw.numbers.includes(number)).length])),
  }));
}
