/**
 * Contract of the public results archive: what the API answers, and the query
 * parameters it accepts. The archive pages (/resultados, /concurso, /numeros,
 * /mega-da-virada) render these shapes.
 */

export const FIRST_DRAW_YEAR = 1996;
// Upper bound for year parameters. Keeps the key space finite even if a client
// probes arbitrary years; real draws never exceed the current year.
export const LAST_ACCEPTED_YEAR = 2100;
export const MAX_CONTEST_NUMBER = 999_999;

interface PrizeTier {
  winners: number;
  prize: number;
}

/** Dates are `YYYY-MM-DD`. */
export interface DrawRecord {
  contestNumber: number;
  drawDate: string;
  numbers: number[];
  sena: PrizeTier;
  quina: PrizeTier;
  quadra: PrizeTier;
  accumulated: boolean;
  accumulatedValue: number | null;
  nextEstimatedPrize: number | null;
  totalCollection: number | null;
}

/** State of the whole archive, shown as "Dados até o concurso N" on its pages. */
export interface ArchiveState {
  totalDraws: number;
  lastContestNumber: number | null;
  lastDrawDate: string | null;
  lastModified: string | null;
}

/**
 * How each drawn number stood in the archive at the moment of this draw.
 * Everything is computed from contests up to this one, so the page for an old
 * draw never changes when newer draws arrive.
 */
export interface DrawNumberHistory {
  number: number;
  timesDrawn: number;
  previous: { contestNumber: number; drawDate: string; drawsBetween: number } | null;
}

/** `lastModified` is the instant the archive last changed this page's content or links (sitemap lastmod). */
export interface DrawPage {
  draw: DrawRecord;
  lastModified: string;
  previous: { contestNumber: number; numbers: number[] } | null;
  next: { contestNumber: number; drawDate: string } | null;
  /** Year of the Mega da Virada this contest was, or null for any other contest. */
  megaDaViradaEdition: number | null;
  numberHistory: DrawNumberHistory[];
  sumContext: { earlierDraws: number; lowerSum: number };
}

export interface YearSummary {
  year: number;
  drawCount: number;
  firstContest: number;
  lastContest: number;
  firstDrawDate: string;
  lastDrawDate: string;
}

export interface ArchiveIndex {
  archive: ArchiveState;
  recent: DrawRecord[];
  years: YearSummary[];
}

export interface YearArchive {
  year: number;
  lastModified: string;
  draws: DrawRecord[];
  previousYear: number | null;
  nextYear: number | null;
}

export interface MegaDaViradaArchive {
  /** Last change to an edition's row; newer regular draws do not change this page. */
  lastModified: string | null;
  /** Newest first. */
  editions: { edition: number; draw: DrawRecord }[];
}

export interface NumberSummary {
  number: number;
  frequency: number;
  rank: number;
  /** Null only for a number that was never drawn. */
  lastAppearance: { contestNumber: number; drawDate: string; drawsSince: number } | null;
}

export interface NumbersIndex {
  archive: ArchiveState;
  numbers: NumberSummary[];
}

export interface NumberProfile extends NumberSummary {
  archive: ArchiveState;
  averageInterval: number | null;
  longestGap: number | null;
  appearances: { contestNumber: number; drawDate: string }[];
  companions: { number: number; count: number }[];
}

export interface SitemapData {
  archive: ArchiveState;
  draws: { contestNumber: number; lastModified: string }[];
  years: { year: number; lastModified: string }[];
  megaDaViradaLastModified: string | null;
}

/**
 * Canonical integer route/query parameter: digits only, no sign, no leading
 * zero. Returns null for anything else so callers can 400/404 or redirect.
 */
export function parseCanonicalInteger(value: string, min: number, max: number): number | null {
  if (value.length > String(max).length || !/^[1-9]\d*$/.test(value)) return null;
  const parsed = Number(value);
  return parsed >= min && parsed <= max ? parsed : null;
}

export type DrawsQuery =
  | { kind: 'index' }
  | { kind: 'megaDaVirada' }
  | { kind: 'year'; year: number }
  | { kind: 'contest'; contest: number };

export function parseDrawsQuery(searchParams: URLSearchParams): DrawsQuery | null {
  const year = searchParams.get('year');
  const contest = searchParams.get('contest');
  const view = searchParams.get('view');
  if ([year, contest, view].filter((value) => value !== null).length > 1) {
    return null;
  }
  if (view !== null) {
    return view === 'mega-da-virada' ? { kind: 'megaDaVirada' } : null;
  }
  if (year !== null) {
    const parsed = parseCanonicalInteger(year, FIRST_DRAW_YEAR, LAST_ACCEPTED_YEAR);
    return parsed === null ? null : { kind: 'year', year: parsed };
  }
  if (contest !== null) {
    const parsed = parseCanonicalInteger(contest, 1, MAX_CONTEST_NUMBER);
    return parsed === null ? null : { kind: 'contest', contest: parsed };
  }
  return { kind: 'index' };
}

export type NumbersQuery = { kind: 'index' } | { kind: 'number'; number: number };

export function parseNumbersQuery(searchParams: URLSearchParams): NumbersQuery | null {
  const value = searchParams.get('n');
  if (value === null) {
    return { kind: 'index' };
  }
  const parsed = parseCanonicalInteger(value, 1, 60);
  return parsed === null ? null : { kind: 'number', number: parsed };
}
