/**
 * Every Mega-Sena contest, and what the archive pages say about it.
 *
 * The archive is `data/draws.csv`, bundled with the site. It only grows at the end,
 * so every page is a pure function of it and nothing is ever read from a database.
 */
import csv from '../data/draws.csv?raw';

export const FIRST_YEAR = 1996;
const NUMBERS = Array.from({ length: 60 }, (_, index) => index + 1);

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

/** One line per contest under a header line; an empty field is an amount CAIXA did not give. */
export function parseArchive(text: string): Archive {
  return text.trimEnd().split('\n').slice(1).map((line) => {
    const [contest, drawDate, numbers, ...fields] = line.split(',') as [string, string, string, ...string[]];
    const amount = (index: number) => (fields[index] ? Number(fields[index]) : null);
    const tier = (index: number): Tier => ({ winners: Number(fields[index]), prize: amount(index + 1) ?? 0 });
    const sena = tier(0);
    return {
      contestNumber: Number(contest),
      drawDate,
      numbers: numbers.split(' ').map(Number),
      sena,
      quina: tier(2),
      quadra: tier(4),
      accumulated: sena.winners === 0,
      accumulatedValue: amount(7),
      nextEstimatedPrize: amount(8),
      totalCollection: amount(6),
    };
  });
}

export const draws: Archive = parseArchive(csv);

/** Remembers the answer for the archive it saw last. The site only ever has one. */
export function perArchive<T>(compute: (archive: Archive) => T): (archive: Archive) => T {
  let last: { archive: Archive; value: T } | undefined;
  return (archive) => {
    if (last?.archive !== archive) last = { archive, value: compute(archive) };
    return last.value;
  };
}

/** For each number, the positions of the draws it came up in, oldest first. */
export const appearances = perArchive((archive) => {
  const positions = new Map(NUMBERS.map((number): [number, number[]] => [number, []]));
  archive.forEach((draw, position) => draw.numbers.forEach((number) => positions.get(number)!.push(position)));
  return positions;
});

const reference = ({ contestNumber, drawDate }: Draw) => ({ contestNumber, drawDate });

/** A page about a draw last changed when the next one arrived and became its link forward. */
const lastChange = (archive: Archive, position: number) => (archive[position + 1] ?? archive[position]!).drawDate;

export interface ArchiveState {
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
 * ending in 0 or 5 drawn on 31 December since 2009. The 2025 one slipped to 1 January.
 */
export function megaDaViradaEdition({ contestNumber, drawDate }: Pick<Draw, 'contestNumber' | 'drawDate'>): number | null {
  const year = Number(drawDate.slice(0, 4));
  const edition = { '12-31': year, '01-01': year - 1 }[drawDate.slice(5)];
  return edition !== undefined && edition >= 2009 && contestNumber % 5 === 0 ? edition : null;
}

export function megaDaVirada(archive: Archive) {
  const editions = archive.flatMap((draw) => {
    const edition = megaDaViradaEdition(draw);
    return edition === null ? [] : [{ edition, draw }];
  }).toReversed();
  return { lastModified: editions[0]?.draw.drawDate ?? null, editions };
}

const sum = (numbers: readonly number[]) => numbers.reduce((total, number) => total + number, 0);

/** One contest: how each number stood at that moment, so an old page never changes. */
export function drawPage(archive: Archive, contest: number) {
  const position = contest - 1;
  const draw = archive[position];
  if (!draw) return null;
  const previous = archive[position - 1];
  const next = archive[position + 1];
  const ownSum = sum(draw.numbers);

  return {
    draw,
    lastModified: lastChange(archive, position),
    previous: previous ? { contestNumber: previous.contestNumber, numbers: previous.numbers } : null,
    next: next ? reference(next) : null,
    megaDaViradaEdition: megaDaViradaEdition(draw),
    numberHistory: draw.numbers.map((number) => {
      const positions = appearances(archive).get(number)!;
      const turn = positions.indexOf(position);
      const before = positions[turn - 1];
      return {
        number,
        timesDrawn: turn + 1,
        previous: before === undefined ? null : { ...reference(archive[before]!), drawsBetween: position - before - 1 },
      };
    }),
    sumContext: { earlierDraws: position, lowerSum: archive.slice(0, position).filter((earlier) => sum(earlier.numbers) < ownSum).length },
  };
}

/** The years with draws, newest first. */
export const years = perArchive((archive) => {
  const byYear = Map.groupBy(archive, (draw) => Number(draw.drawDate.slice(0, 4)));
  return [...byYear].map(([year, inYear]) => ({
    year,
    drawCount: inYear.length,
    firstContest: inYear[0]!.contestNumber,
    lastContest: inYear.at(-1)!.contestNumber,
    firstDrawDate: inYear[0]!.drawDate,
    lastDrawDate: inYear.at(-1)!.drawDate,
  })).toReversed();
});

export function yearPage(archive: Archive, year: number) {
  const summary = years(archive).find((candidate) => candidate.year === year);
  if (!summary) return null;
  return {
    year,
    lastModified: lastChange(archive, summary.lastContest - 1),
    draws: archive.slice(summary.firstContest - 1, summary.lastContest).toReversed(),
    previousYear: years(archive).find((other) => other.year < year)?.year ?? null,
    nextYear: years(archive).findLast((other) => other.year > year)?.year ?? null,
  };
}

export function archiveIndex(archive: Archive) {
  return { archive: archiveState(archive), recent: archive.slice(-10).toReversed(), years: years(archive) };
}

/** Every number with its frequency, shared rank and last appearance, in number order. */
export const numberSummaries = perArchive((archive) => {
  const counts = NUMBERS.map((number) => appearances(archive).get(number)!.length);
  return NUMBERS.map((number, index) => {
    const frequency = counts[index]!;
    const last = appearances(archive).get(number)!.at(-1)!;
    return {
      number,
      frequency,
      rank: 1 + counts.filter((count) => count > frequency).length,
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
  const positions = appearances(archive).get(number)!;
  const intervals = positions.slice(1).map((position, index) => position - positions[index]!);
  const companions = new Map<number, number>();
  for (const position of positions) {
    for (const other of archive[position]!.numbers) {
      if (other !== number) companions.set(other, (companions.get(other) ?? 0) + 1);
    }
  }

  return {
    ...summary,
    archive: archiveState(archive),
    averageInterval: (positions.at(-1)! - positions[0]!) / intervals.length,
    /** The longest run of draws without it, counting the start of the archive and the current wait. */
    longestGap: Math.max(positions[0]!, summary.lastAppearance.drawsSince, ...intervals.map((interval) => interval - 1)),
    appearances: positions.slice(-12).toReversed().map((position) => reference(archive[position]!)),
    companions: [...companions].map(([other, count]) => ({ number: other, count }))
      .toSorted((a, b) => b.count - a.count || a.number - b.number).slice(0, 6),
  };
}

export function sitemap(archive: Archive) {
  return {
    archive: archiveState(archive),
    draws: archive.map((draw, position) => ({ contestNumber: draw.contestNumber, lastModified: lastChange(archive, position) })),
    years: years(archive).map(({ year, lastContest }) => ({ year, lastModified: lastChange(archive, lastContest - 1) })),
    megaDaViradaLastModified: megaDaVirada(archive).lastModified,
  };
}
