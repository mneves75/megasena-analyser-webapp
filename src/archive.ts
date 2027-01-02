/**
 * Every Mega-Sena contest, and what the archive pages say about it.
 *
 * The archive is `data/draws.txt`, bundled with the site: one `Draw` to a line, and new ones only
 * at the end. Every page is a pure function of it, and nothing is ever read from a database.
 */
import lines from '../data/draws.txt';
import { NUMBERS } from './format';

export const FIRST_YEAR = 1996;

/** How many bets won a prize tier, and what each one received in reais. */
export interface Tier {
  winners: number;
  prize: number;
}

/** One contest as CAIXA published it. `null` is an amount CAIXA did not give. */
export interface Draw {
  contestNumber: number;
  /** `YYYY-MM-DD`, as are all dates here. */
  drawDate: string;
  /** The six numbers, ascending. */
  numbers: readonly number[];
  sena: Tier;
  quina: Tier;
  quadra: Tier;
  /** Nobody got the six numbers, so the prize rolled over. */
  accumulated: boolean;
  accumulatedValue: number | null;
  nextEstimatedPrize: number | null;
  totalCollection: number | null;
}

/** Oldest first and without gaps, so contest N is at position N - 1. Every number has come up. */
export type Archive = readonly Draw[];

/** The engine's own parser reads it in one go, because a Worker does this every time it starts. */
export const draws: Archive = JSON.parse(`[${lines.trimEnd().replaceAll('\n', ',')}]`);

/** Remembers the answer for the archive it saw last. The site only ever has one. */
export function perArchive<T>(compute: (archive: Archive) => T): (archive: Archive) => T {
  let last: { archive: Archive; value: T } | undefined;
  return (archive) => {
    if (last?.archive !== archive) last = { archive, value: compute(archive) };
    return last.value;
  };
}

/** Sum of the six numbers for each draw, indexed by draw position. */
export const drawSums = perArchive((archive) => {
  const sums = new Uint16Array(archive.length);
  for (let i = 0; i < archive.length; i++) {
    const n = archive[i]!.numbers;
    sums[i] = n[0]! + n[1]! + n[2]! + n[3]! + n[4]! + n[5]!;
  }
  return sums;
});

/** At each number, the positions of the draws it came up in, oldest first. */
export const appearances = perArchive((archive) => {
  const positions: number[][] = Array.from({ length: NUMBERS.length + 1 }, () => []);
  for (let pos = 0; pos < archive.length; pos++) {
    const nums = archive[pos]!.numbers;
    positions[nums[0]!]!.push(pos);
    positions[nums[1]!]!.push(pos);
    positions[nums[2]!]!.push(pos);
    positions[nums[3]!]!.push(pos);
    positions[nums[4]!]!.push(pos);
    positions[nums[5]!]!.push(pos);
  }
  return positions;
});

const reference = ({ contestNumber, drawDate }: Draw) => ({ contestNumber, drawDate });

/** A page about a draw last changed when the next one arrived and became its link forward. */
const lastChange = (archive: Archive, position: number) => (archive[position + 1] ?? archive[position]!).drawDate;

/** Parses `YYYY` from the start of an ISO date without allocating a substring. */
const yearOf = (iso: string) =>
  (iso.charCodeAt(0) - 48) * 1000
  + (iso.charCodeAt(1) - 48) * 100
  + (iso.charCodeAt(2) - 48) * 10
  + (iso.charCodeAt(3) - 48);

/** Binary search for `target` in a strictly ascending array of draw positions. */
function findPosition(positions: readonly number[], target: number): number {
  let lo = 0;
  let hi = positions.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const value = positions[mid]!;
    if (value === target) return mid;
    if (value < target) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}

interface ArchiveState {
  totalDraws: number;
  lastContestNumber: number;
  lastDrawDate: string;
}

export function archiveState(archive: Archive): ArchiveState {
  const last = archive.at(-1)!;
  return { totalDraws: archive.length, lastContestNumber: last.contestNumber, lastDrawDate: last.drawDate };
}

/**
 * The edition of the Mega da Virada a draw was: CAIXA's year-end special, the contest
 * ending in 0 or 5 drawn on 31 December since 2009. The 2025 and 2026 editions slipped to 1 January.
 */
export function megaDaViradaEdition({ contestNumber, drawDate }: Pick<Draw, 'contestNumber' | 'drawDate'>): number | null {
  if (contestNumber % 5 !== 0) return null;
  const c5 = drawDate.charCodeAt(5);
  const c6 = drawDate.charCodeAt(6);
  const c8 = drawDate.charCodeAt(8);
  const c9 = drawDate.charCodeAt(9);
  let edition: number;
  if (c5 === 49 && c6 === 50 && c8 === 51 && c9 === 49) edition = yearOf(drawDate); // 12-31
  else if (c5 === 48 && c6 === 49 && c8 === 48 && c9 === 49) edition = yearOf(drawDate) - 1; // 01-01
  else return null;
  return edition >= 2009 ? edition : null;
}

export const megaDaVirada = perArchive((archive) => {
  const editions: { edition: number; draw: Draw }[] = [];
  for (let i = archive.length - 1; i >= 0; i--) {
    const draw = archive[i]!;
    const edition = megaDaViradaEdition(draw);
    if (edition !== null) editions.push({ edition, draw });
  }
  return { lastModified: editions[0]?.draw.drawDate ?? null, editions };
});

export const total = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0);

/** One contest: how each number stood at that moment, so an old page never changes. */
export function drawPage(archive: Archive, contest: number) {
  const position = contest - 1;
  const draw = archive[position];
  if (!draw) return null;
  const previous = archive[position - 1];
  const next = archive[position + 1];
  const ownSum = total(draw.numbers);
  const sums = drawSums(archive);
  let lowerSum = 0;
  for (let i = 0; i < position; i++) if (sums[i]! < ownSum) lowerSum++;

  const allAppearances = appearances(archive);
  return {
    draw,
    lastModified: lastChange(archive, position),
    previous: previous ? { contestNumber: previous.contestNumber, numbers: previous.numbers } : null,
    next: next ? reference(next) : null,
    megaDaViradaEdition: megaDaViradaEdition(draw),
    numberHistory: draw.numbers.map((number) => {
      const positions = allAppearances[number]!;
      const turn = findPosition(positions, position);
      const before = positions[turn - 1];
      return {
        number,
        timesDrawn: turn + 1,
        previous: before === undefined ? null : { ...reference(archive[before]!), drawsBetween: position - before - 1 },
      };
    }),
    sumContext: { earlierDraws: position, lowerSum },
  };
}

/** The years with draws, newest first. */
export const years = perArchive((archive) => {
  const len = archive.length;
  if (len === 0) return [];
  const list: {
    year: number;
    drawCount: number;
    firstContest: number;
    lastContest: number;
    firstDrawDate: string;
    lastDrawDate: string;
  }[] = [];
  let start = 0;
  let curYear = yearOf(archive[0]!.drawDate);
  for (let i = 1; i <= len; i++) {
    const nextYear = i < len ? yearOf(archive[i]!.drawDate) : -1;
    if (nextYear !== curYear) {
      const first = archive[start]!;
      const last = archive[i - 1]!;
      list.push({
        year: curYear,
        drawCount: i - start,
        firstContest: first.contestNumber,
        lastContest: last.contestNumber,
        firstDrawDate: first.drawDate,
        lastDrawDate: last.drawDate,
      });
      start = i;
      curYear = nextYear;
    }
  }
  return list.toReversed();
});

export function yearPage(archive: Archive, year: number) {
  const allYears = years(archive);
  const summary = allYears.find((candidate) => candidate.year === year);
  if (!summary) return null;
  return {
    year,
    lastModified: lastChange(archive, summary.lastContest - 1),
    draws: archive.slice(summary.firstContest - 1, summary.lastContest).toReversed(),
    previousYear: allYears.find((other) => other.year < year)?.year ?? null,
    nextYear: allYears.findLast((other) => other.year > year)?.year ?? null,
  };
}

export function archiveIndex(archive: Archive) {
  return { archive: archiveState(archive), recent: archive.slice(-10).toReversed(), years: years(archive) };
}

/** Every number with its frequency, shared rank and last appearance, in number order. */
export const numberSummaries = perArchive((archive) => {
  const allAppearances = appearances(archive);
  const counts = new Uint32Array(61);
  for (let n = 1; n <= 60; n++) counts[n] = allAppearances[n]!.length;
  return NUMBERS.map((number) => {
    const frequency = counts[number]!;
    let rank = 1;
    for (let other = 1; other <= 60; other++) if (counts[other]! > frequency) rank++;
    const last = allAppearances[number]!.at(-1)!;
    return {
      number,
      frequency,
      rank,
      lastAppearance: { ...reference(archive[last]!), drawsSince: archive.length - 1 - last },
    };
  });
});

export function numbersIndex(archive: Archive) {
  return { archive: archiveState(archive), numbers: numberSummaries(archive) };
}

export function numberPage(archive: Archive, number: number) {
  const summary = numberSummaries(archive)[number - 1];
  if (!summary) return null;
  const positions = appearances(archive)[number]!;
  const posLen = positions.length;
  let longestGap = Math.max(positions[0]!, summary.lastAppearance.drawsSince);
  const companionCounts = new Uint32Array(61);

  for (let i = 0; i < posLen; i++) {
    const pos = positions[i]!;
    if (i > 0) {
      const gap = pos - positions[i - 1]! - 1;
      if (gap > longestGap) longestGap = gap;
    }
    const nums = archive[pos]!.numbers;
    for (let j = 0; j < 6; j++) {
      const other = nums[j]!;
      if (other !== number) companionCounts[other]!++;
    }
  }

  const companions: { number: number; count: number }[] = [];
  for (let other = 1; other <= 60; other++) {
    const count = companionCounts[other]!;
    if (count > 0) companions.push({ number: other, count });
  }
  companions.sort((a, b) => b.count - a.count || a.number - b.number);

  return {
    ...summary,
    archive: archiveState(archive),
    averageInterval: (positions[posLen - 1]! - positions[0]!) / (posLen - 1),
    /** The longest run of draws without it, counting the start of the archive and the current wait. */
    longestGap,
    appearances: positions.slice(-12).toReversed().map((position) => reference(archive[position]!)),
    companions: companions.slice(0, 6),
  };
}

export function sitemap(archive: Archive) {
  const len = archive.length;
  const drawItems: { contestNumber: number; lastModified: string }[] = [];
  for (let i = 0; i < len; i++) {
    drawItems.push({ contestNumber: archive[i]!.contestNumber, lastModified: lastChange(archive, i) });
  }
  return {
    archive: archiveState(archive),
    draws: drawItems,
    years: years(archive).map(({ year, lastContest }) => ({ year, lastModified: lastChange(archive, lastContest - 1) })),
    megaDaViradaLastModified: megaDaVirada(archive).lastModified,
  };
}
