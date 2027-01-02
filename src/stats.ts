/**
 * What the archive says about numbers in general, for the dashboard, the statistics page
 * and their API. It all describes past draws; none of it says anything about the next one.
 */
import { appearances, archiveState, drawSums, numberSummaries, perArchive, total, type Archive } from './archive';
import { percentage } from './format';

export const PRIMES: readonly number[] = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59];
const IS_PRIME = new Uint8Array(61);
for (const prime of PRIMES) IS_PRIME[prime] = 1;
const DECADES = [1, 11, 21, 31, 41, 51];
export const RECENT_DRAWS = 10;

const round = (value: number) => Math.round(value * 100) / 100;

/** Every number, the most drawn first; between equals, the lower number first. */
export const frequencies = perArchive((archive) => numberSummaries(archive)
  .map(({ number, frequency, lastAppearance }) => ({
    number, frequency, lastDrawnContest: lastAppearance.contestNumber, lastDrawnDate: lastAppearance.drawDate,
  }))
  .toSorted((a, b) => b.frequency - a.frequency));

export const summary = perArchive((archive) => {
  let accumulatedCount = 0;
  let senaCount = 0;
  let senaCents = 0;
  let quinaCount = 0;
  let quinaCents = 0;
  for (let i = 0; i < archive.length; i++) {
    const draw = archive[i]!;
    if (draw.accumulated) accumulatedCount++;
    if (draw.sena.winners > 0) {
      senaCount++;
      senaCents += Math.round(draw.sena.prize * 100);
    }
    if (draw.quina.winners > 0) {
      quinaCount++;
      quinaCents += Math.round(draw.quina.prize * 100);
    }
  }
  const ranked = frequencies(archive);
  return {
    ...archiveState(archive),
    mostFrequentNumbers: ranked.slice(0, 10),
    leastFrequentNumbers: ranked.slice(-10).toReversed(),
    averagePrizeSena: senaCount === 0 ? 0 : senaCents / senaCount / 100,
    averagePrizeQuina: quinaCount === 0 ? 0 : quinaCents / quinaCount / 100,
    accumulatedCount,
    accumulationRate: (accumulatedCount / archive.length) * 100,
  };
});

export const patterns = perArchive((archive) => {
  let consecutiveCount = 0;
  let consecutiveLast: string | null = null;
  let allEvenCount = 0;
  let allEvenLast: string | null = null;
  for (let i = 0; i < archive.length; i++) {
    const draw = archive[i]!;
    const n = draw.numbers;
    const n0 = n[0]!;
    const n1 = n[1]!;
    const n2 = n[2]!;
    const n3 = n[3]!;
    const n4 = n[4]!;
    const n5 = n[5]!;
    if (n1 === n0 + 1 || n2 === n1 + 1 || n3 === n2 + 1 || n4 === n3 + 1 || n5 === n4 + 1) {
      consecutiveCount++;
      consecutiveLast = draw.drawDate;
    }
    if (((n0 | n1 | n2 | n3 | n4 | n5) & 1) === 0) {
      allEvenCount++;
      allEvenLast = draw.drawDate;
    }
  }
  return [
    { type: 'consecutive', description: 'Números consecutivos no sorteio', occurrences: consecutiveCount, lastSeen: consecutiveLast },
    { type: 'all_even', description: 'Todos os números pares', occurrences: allEvenCount, lastSeen: allEvenLast },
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
  const share = percentage(totalOccurrences, archive.length * 6, 2);
  const expected = round(100 / DECADES.length);
  return {
    decade: `${String(first).padStart(2, '0')}-${first + 9}`,
    totalOccurrences,
    percentage: share,
    expectedPercentage: expected,
    deviation: round(share - expected),
    topNumbers: numbers.map(({ number, frequency }) => ({ number, frequency })).toSorted((a, b) => b.frequency - a.frequency).slice(0, 3),
  };
}));

/** The 50 pairs that came up together most often, against what chance alone would give. */
export const pairs = perArchive((archive) => {
  // Compact 60x60 upper triangle: `(low - 1) * 60 + (high - 1)` fits in 14.4 KB (L1 cache).
  const counts = new Uint32Array(3600);
  const latest = new Uint32Array(3600);
  for (let pos = 0; pos < archive.length; pos++) {
    const nums = archive[pos]!.numbers;
    for (let i = 0; i < 6; i++) {
      const base = (nums[i]! - 1) * 60 - 1;
      for (let j = i + 1; j < 6; j++) {
        const key = base + nums[j]!;
        counts[key]!++;
        latest[key] = pos;
      }
    }
  }
  let maxFreq = 0;
  for (let low = 0; low < 59; low++) {
    const base = low * 60;
    for (let high = low + 1; high < 60; high++) {
      const c = counts[base + high]!;
      if (c > maxFreq) maxFreq = c;
    }
  }
  // Frequency histogram finds the 50th-highest cutoff in O(1770) so only ~50 pairs are sorted.
  const hist = new Uint16Array(maxFreq + 1);
  for (let low = 0; low < 59; low++) {
    const base = low * 60;
    for (let high = low + 1; high < 60; high++) {
      const c = counts[base + high]!;
      if (c > 0) hist[c]!++;
    }
  }
  let cut = 1;
  for (let f = maxFreq, acc = 0; f >= 1; f--) {
    acc += hist[f]!;
    if (acc >= 50) {
      cut = f;
      break;
    }
  }
  const keys: number[] = [];
  for (let low = 0; low < 59; low++) {
    const base = low * 60;
    for (let high = low + 1; high < 60; high++) {
      if (counts[base + high]! >= cut) keys.push(base + high);
    }
  }
  keys.sort((a, b) => counts[b]! - counts[a]! || a - b);
  const allAppearances = appearances(archive);
  return keys.slice(0, 50).map((key) => {
    const low = Math.floor(key / 60) + 1;
    const high = (key % 60) + 1;
    const pair = [low, high] as const;
    const frequency = counts[key]!;
    const last = archive[latest[key]!]!;
    // After the first number, 5 of the 6 places and 59 of the 60 balls are left.
    const expected = (allAppearances[low]!.length * allAppearances[high]!.length / archive.length) * (5 / 6) * (60 / 59);
    return {
      pair, frequency, expectedFrequency: round(expected), correlation: round(frequency / expected),
      lastSeenContest: last.contestNumber, lastSeenDate: last.drawDate,
    };
  });
});

export const parity = perArchive((archive) => {
  const buckets = new Uint32Array(7);
  for (let i = 0; i < archive.length; i++) {
    const n = archive[i]!.numbers;
    const evens = 6 - ((n[0]! & 1) + (n[1]! & 1) + (n[2]! & 1) + (n[3]! & 1) + (n[4]! & 1) + (n[5]! & 1));
    buckets[evens]!++;
  }
  return Array.from({ length: 7 }, (_, evenCount) => {
    const occurrences = buckets[evenCount]!;
    return {
      evenCount,
      oddCount: 6 - evenCount,
      occurrences,
      percentage: percentage(occurrences, archive.length, 2),
      isBalanced: evenCount >= 2 && evenCount <= 4,
    };
  }).toSorted((a, b) => b.occurrences - a.occurrences);
});

export const parityStats = perArchive((archive) => ({
  mostCommon: parity(archive)[0]!,
  leastCommon: parity(archive).at(-1)!,
  balancedPercentage: percentage(total(parity(archive).filter((row) => row.isBalanced).map((row) => row.occurrences)), archive.length, 2),
}));

export const primes = perArchive((archive) => {
  const buckets = new Uint32Array(7);
  for (let i = 0; i < archive.length; i++) {
    const n = archive[i]!.numbers;
    const count = IS_PRIME[n[0]!]! + IS_PRIME[n[1]!]! + IS_PRIME[n[2]!]! + IS_PRIME[n[3]!]! + IS_PRIME[n[4]!]! + IS_PRIME[n[5]!]!;
    buckets[count]!++;
  }
  const distribution = Array.from({ length: 7 }, (_, primeCount) => ({
    primeCount,
    occurrences: buckets[primeCount]!,
    percentage: percentage(buckets[primeCount]!, archive.length, 2),
  })).toSorted((a, b) => b.occurrences - a.occurrences);
  return {
    totalPrimes: PRIMES.length,
    averagePrimesPerDraw: total(distribution.map(({ primeCount, occurrences }) => primeCount * occurrences)) / archive.length,
    distribution,
    mostCommonCount: distribution[0]!.primeCount,
    primeFrequencies: frequencies(archive).filter(({ number }) => IS_PRIME[number] === 1).slice(0, 10)
      .map(({ number, frequency }) => ({ number, frequency, isPrime: true })),
  };
});

export const sumStats = perArchive((archive) => {
  const sums = drawSums(archive);
  const len = sums.length;
  const counts = new Uint32Array(346);
  let sumTotal = 0;
  for (let i = 0; i < len; i++) {
    const sum = sums[i]!;
    counts[sum]!++;
    sumTotal += sum;
  }
  const mean = sumTotal / len;
  const i5 = Math.round(0.05 * (len - 1));
  const i25 = Math.round(0.25 * (len - 1));
  const i50 = Math.round(0.5 * (len - 1));
  const i75 = Math.round(0.75 * (len - 1));
  const i95 = Math.round(0.95 * (len - 1));
  const distribution: { sum: number; count: number }[] = [];
  let maxCount = 0;
  let minSum = 0;
  let maxSum = 0;
  let variance = 0;
  let p5 = 0;
  let p25 = 0;
  let p50 = 0;
  let p75 = 0;
  let p95 = 0;
  for (let sum = 21, seen = 0; sum <= 345; sum++) {
    const count = counts[sum]!;
    if (count === 0) continue;
    if (minSum === 0) minSum = sum;
    maxSum = sum;
    distribution.push({ sum, count });
    if (count > maxCount) maxCount = count;
    const diff = sum - mean;
    variance += count * diff * diff;
    const prevSeen = seen;
    seen += count;
    if (prevSeen <= i5 && i5 < seen) p5 = sum;
    if (prevSeen <= i25 && i25 < seen) p25 = sum;
    if (prevSeen <= i50 && i50 < seen) p50 = sum;
    if (prevSeen <= i75 && i75 < seen) p75 = sum;
    if (prevSeen <= i95 && i95 < seen) p95 = sum;
  }
  // Preserve first-seen archive order when frequencies tie.
  let mode = 0;
  for (let i = 0; i < len; i++) {
    const sum = sums[i]!;
    if (counts[sum] === maxCount) {
      mode = sum;
      break;
    }
  }
  return {
    distribution,
    mean: round(mean),
    median: p50,
    mode,
    stdDev: round(Math.sqrt(variance / len)),
    percentiles: { p5, p25, p50, p75, p95 },
    minSum,
    maxSum,
    totalDraws: len,
  };
});

/** The last ten draws against each number's own average. */
export const streaks = perArchive((archive) => {
  const windowSize = Math.min(RECENT_DRAWS, archive.length);
  const windowStart = archive.length - windowSize;
  const recent = new Uint8Array(61);
  for (let i = windowStart; i < archive.length; i++) {
    const n = archive[i]!.numbers;
    recent[n[0]!]!++;
    recent[n[1]!]!++;
    recent[n[2]!]!++;
    recent[n[3]!]!++;
    recent[n[4]!]!++;
    recent[n[5]!]!++;
  }
  const all = numberSummaries(archive).map(({ number, frequency, lastAppearance }) => {
    const recentOccurrences = recent[number]!;
    const intensity = recentOccurrences / ((frequency / archive.length) * windowSize);
    return {
      number, recentOccurrences, overallFrequency: frequency,
      trend: intensity >= 1.5 ? 'hot' as const : intensity <= 0.5 ? 'cold' as const : 'normal' as const,
      streakIntensity: round(intensity), lastDrawnContest: lastAppearance.contestNumber,
    };
  }).toSorted((a, b) => b.streakIntensity - a.streakIntensity);
  return {
    hotNumbers: all.filter(({ trend }) => trend === 'hot').slice(0, 15),
    // None of them came up in the ten draws, so there is no coldest one.
    coldNumbers: all.filter(({ trend }) => trend === 'cold'),
  };
});

/** The average prize of the draws each number was in, against the average of all draws. */
export const prizes = perArchive((archive) => {
  let overallCount = 0;
  let overallCents = 0;
  const senaCount = new Uint32Array(61);
  const quinaCount = new Uint32Array(61);
  const senaCents = new Float64Array(61);
  const quinaCents = new Float64Array(61);
  for (let i = 0; i < archive.length; i++) {
    const draw = archive[i]!;
    const hasSena = draw.sena.winners > 0;
    const hasQuina = draw.quina.winners > 0;
    if (!hasSena && !hasQuina) continue;
    const sc = hasSena ? Math.round(draw.sena.prize * 100) : 0;
    const qc = hasQuina ? Math.round(draw.quina.prize * 100) : 0;
    if (hasSena) {
      overallCount++;
      overallCents += sc;
    }
    const nums = draw.numbers;
    for (let j = 0; j < 6; j++) {
      const n = nums[j]!;
      if (hasSena) {
        senaCount[n]!++;
        senaCents[n]! += sc;
      }
      if (hasQuina) {
        quinaCount[n]!++;
        quinaCents[n]! += qc;
      }
    }
  }
  const overall = overallCount === 0 ? 0 : overallCents / overallCount / 100;
  const all = numberSummaries(archive).map(({ number, frequency }) => {
    const sc = senaCount[number]!;
    const qc = quinaCount[number]!;
    const senaAverage = sc === 0 ? 0 : senaCents[number]! / sc / 100;
    const quinaAverage = qc === 0 ? 0 : quinaCents[number]! / qc / 100;
    return {
      number, frequency,
      averagePrizeSena: round(senaAverage),
      averagePrizeQuina: round(quinaAverage),
      totalWinsSena: sc,
      totalWinsQuina: qc,
      correlationScore: round(senaAverage / overall),
      prizeDrawCount: sc,
    };
  }).toSorted((a, b) => b.averagePrizeSena - a.averagePrizeSena);
  return {
    luckyNumbers: all.filter(({ correlationScore }) => correlationScore > 1).slice(0, 15),
    unluckyNumbers: all.filter(({ correlationScore }) => correlationScore < 1).slice(-15).toReversed(),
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
  quarterly: (date: string) => `${date.slice(0, 4)}-Q${(((date.charCodeAt(5) - 48) * 10 + (date.charCodeAt(6) - 48) - 1) / 3 | 0) + 1}`,
  monthly: (date: string) => date.slice(0, 7),
};
type Period = keyof typeof periods;
export const isPeriod = (value: string): value is Period => Object.hasOwn(periods, value);

/** How many times each of `numbers` came up in each year, quarter or month. */
export function trends(archive: Archive, numbers: readonly number[], period: Period) {
  const len = archive.length;
  if (len === 0) return [];
  const kLen = numbers.length;
  const keys = numbers.map((number) => `num_${number}`);
  const counts = new Uint32Array(61);
  const label = periods[period];
  const out: Record<string, string | number>[] = [];

  let current = label(archive[0]!.drawDate);
  const flush = () => {
    const row: Record<string, string | number> = { period: current };
    for (let j = 0; j < kLen; j++) row[keys[j]!] = counts[numbers[j]!]!;
    out.push(row);
    counts.fill(0);
  };

  for (let i = 0; i < len; i++) {
    const draw = archive[i]!;
    const name = label(draw.drawDate);
    if (name !== current) {
      flush();
      current = name;
    }
    const nums = draw.numbers;
    counts[nums[0]!]!++;
    counts[nums[1]!]!++;
    counts[nums[2]!]!++;
    counts[nums[3]!]!++;
    counts[nums[4]!]!++;
    counts[nums[5]!]!++;
  }
  flush();
  return out;
}
