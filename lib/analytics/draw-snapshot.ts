import { getDatabase } from '@/lib/db';
import { onTransactionRollback, type DatabaseLike } from '@/lib/db-transaction';
import { MEGA_DA_VIRADA_CONTESTS } from '@/lib/analytics/mega-da-virada';
import type { ArchiveState, DrawRecord } from '@/lib/api/archive-contract';

const VIRADA_SET = new Set(MEGA_DA_VIRADA_CONTESTS);

export const FLAG_ACCUMULATED = 1;
export const FLAG_SPECIAL_DRAW = 2;
export const FLAG_MEGA_DA_VIRADA = 4;

interface RawDrawRow {
  contest_number: number;
  draw_date: string;
  number_1: number;
  number_2: number;
  number_3: number;
  number_4: number;
  number_5: number;
  number_6: number;
  prize_sena: number | null;
  winners_sena: number | null;
  prize_quina: number | null;
  winners_quina: number | null;
  prize_quadra: number | null;
  winners_quadra: number | null;
  total_collection: number | null;
  accumulated: number | boolean | null;
  accumulated_value: number | null;
  next_estimated_prize: number | null;
  special_draw: number | boolean | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface DrawSnapshot {
  readonly count: number;
  readonly contests: Int32Array;
  readonly dates: readonly string[];
  /** Sorted 6 numbers per draw: draw `i` occupies `[i*6 .. i*6+5]`. */
  readonly numbers: Uint8Array;
  readonly sums: Uint16Array;
  /** `NaN` encodes SQL `NULL` so null vs 0 stays exact. */
  readonly prizeSena: Float64Array;
  readonly prizeQuina: Float64Array;
  readonly prizeQuadra: Float64Array;
  readonly winnersSena: Float64Array;
  readonly winnersQuina: Float64Array;
  readonly winnersQuadra: Float64Array;
  readonly totalCollection: Float64Array;
  readonly accumulatedValue: Float64Array;
  readonly nextEstimatedPrize: Float64Array;
  readonly flags: Uint8Array;
  readonly touched: readonly string[];
  readonly listingModified: readonly string[];
  readonly pageModified: readonly string[];
  /** 1-indexed [1..60] total appearances across all draws. */
  readonly freq: Int32Array;
  /** 1-indexed [1..60] last draw index (`-1` if never drawn). */
  readonly lastIdx: Int32Array;
  /** 1-indexed [1..60] ascending draw indices where each number appeared. */
  readonly appearances: readonly (readonly number[])[];
  indexOfContest(contest: number): number;
  toDrawRecord(index: number): DrawRecord;
  getArchiveState(): ArchiveState;
}

interface CacheEntry {
  revision: number | null;
  snapshot: DrawSnapshot;
}

const snapshotCache = new WeakMap<DatabaseLike, CacheEntry>();

export function invalidateDrawSnapshot(database: DatabaseLike): void {
  snapshotCache.delete(database);
}

onTransactionRollback(invalidateDrawSnapshot);

function positiveOrNull(value: number): number | null {
  return Number.isFinite(value) && value > 0 ? value : null;
}

function nullableFloat(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : Number.NaN;
}

function isMegaDaViradaRow(contest: number, drawDate: string, specialDraw: boolean): boolean {
  if (VIRADA_SET.has(contest)) return true;
  if (!specialDraw || contest % 5 !== 0) return false;
  const md = drawDate.slice(5, 10);
  return md >= '12-20' || md <= '01-10';
}

/** SQLite `CURRENT_TIMESTAMP` ("YYYY-MM-DD HH:MM:SS", UTC) or a bare date -> ISO instant. */
export function toIsoInstant(value: string | null | undefined): string | null {
  const match = value ? /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}:\d{2}))?/.exec(value) : null;
  if (!match) return null;
  const instant = new Date(`${match[1]}T${match[2] ?? '00:00:00'}Z`);
  return Number.isNaN(instant.getTime()) ? null : instant.toISOString();
}

export function requireInstant(value: string | null | undefined, context: string): string {
  const instant = toIsoInstant(value);
  if (instant === null) {
    throw new Error(`Invalid archive timestamp for ${context}: ${String(value)}`);
  }
  return instant;
}

function readDrawsRevision(database: DatabaseLike): number | null {
  try {
    const row = database
      .prepare("SELECT revision FROM cache_revisions WHERE name = 'draws'")
      .get() as { revision: number } | undefined;
    return row ? row.revision : null;
  } catch {
    return null;
  }
}

function buildSnapshot(rows: RawDrawRow[]): DrawSnapshot {
  const count = rows.length;
  const contests = new Int32Array(count);
  const dates = new Array<string>(count);
  const numbers = new Uint8Array(count * 6);
  const sums = new Uint16Array(count);
  const prizeSena = new Float64Array(count);
  const prizeQuina = new Float64Array(count);
  const prizeQuadra = new Float64Array(count);
  // Winner counts are not range-checked at ingestion; Float64Array keeps every stored integer exact.
  const winnersSena = new Float64Array(count);
  const winnersQuina = new Float64Array(count);
  const winnersQuadra = new Float64Array(count);
  const totalCollection = new Float64Array(count);
  const accumulatedValue = new Float64Array(count);
  const nextEstimatedPrize = new Float64Array(count);
  const flags = new Uint8Array(count);
  const createdOrDate = new Array<string>(count);
  const touched = new Array<string>(count);
  const listingModified = new Array<string>(count);
  const pageModified = new Array<string>(count);

  const freq = new Int32Array(61);
  const lastIdx = new Int32Array(61).fill(-1);
  const appearances: number[][] = Array.from({ length: 61 }, () => []);

  const scratch = [0, 0, 0, 0, 0, 0];

  for (let i = 0; i < count; i++) {
    const row = rows[i]!;
    contests[i] = row.contest_number;
    dates[i] = row.draw_date;

    scratch[0] = row.number_1;
    scratch[1] = row.number_2;
    scratch[2] = row.number_3;
    scratch[3] = row.number_4;
    scratch[4] = row.number_5;
    scratch[5] = row.number_6;
    // Insertion sort 6 elements in-place (zero allocation, faster than Array.sort).
    for (let a = 1; a < 6; a++) {
      const v = scratch[a]!;
      let b = a - 1;
      while (b >= 0 && scratch[b]! > v) {
        scratch[b + 1] = scratch[b]!;
        b--;
      }
      scratch[b + 1] = v;
    }

    const base = i * 6;
    let sum = 0;
    for (let k = 0; k < 6; k++) {
      const num = scratch[k]!;
      numbers[base + k] = num;
      sum += num;
      if (num >= 1 && num <= 60) {
        freq[num] = (freq[num] ?? 0) + 1;
        lastIdx[num] = i;
        appearances[num]!.push(i);
      }
    }
    sums[i] = sum;

    prizeSena[i] = nullableFloat(row.prize_sena);
    prizeQuina[i] = nullableFloat(row.prize_quina);
    prizeQuadra[i] = nullableFloat(row.prize_quadra);
    winnersSena[i] = row.winners_sena ?? 0;
    winnersQuina[i] = row.winners_quina ?? 0;
    winnersQuadra[i] = row.winners_quadra ?? 0;
    totalCollection[i] = nullableFloat(row.total_collection);
    accumulatedValue[i] = nullableFloat(row.accumulated_value);
    nextEstimatedPrize[i] = nullableFloat(row.next_estimated_prize);

    const acc = Boolean(row.accumulated);
    const special = Boolean(row.special_draw);
    const virada = isMegaDaViradaRow(row.contest_number, row.draw_date, special);
    flags[i] =
      (acc ? FLAG_ACCUMULATED : 0) |
      (special ? FLAG_SPECIAL_DRAW : 0) |
      (virada ? FLAG_MEGA_DA_VIRADA : 0);

    const c = row.created_at ?? row.draw_date;
    const u = row.updated_at ?? row.draw_date;
    createdOrDate[i] = c;
    touched[i] = u >= c ? u : c;
  }

  let prefixMaxTouched = '';
  let maxDrawDate: string | null = null;
  let maxPageModified: string | null = null;
  for (let i = 0; i < count; i++) {
    const t = touched[i]!;
    if (i === 0 || t > prefixMaxTouched) prefixMaxTouched = t;
    const nextLoaded = i + 1 < count ? createdOrDate[i + 1]! : '';
    const lm = t >= nextLoaded ? t : nextLoaded;
    const pm = prefixMaxTouched >= nextLoaded ? prefixMaxTouched : nextLoaded;
    listingModified[i] = lm;
    pageModified[i] = pm;
    const d = dates[i]!;
    if (maxDrawDate === null || d > maxDrawDate) maxDrawDate = d;
    if (maxPageModified === null || pm > maxPageModified) maxPageModified = pm;
  }

  const archiveState: ArchiveState = {
    totalDraws: count,
    lastContestNumber: count > 0 ? contests[count - 1]! : null,
    lastDrawDate: maxDrawDate,
    lastModified: toIsoInstant(maxPageModified),
  };

  return {
    count,
    contests,
    dates,
    numbers,
    sums,
    prizeSena,
    prizeQuina,
    prizeQuadra,
    winnersSena,
    winnersQuina,
    winnersQuadra,
    totalCollection,
    accumulatedValue,
    nextEstimatedPrize,
    flags,
    touched,
    listingModified,
    pageModified,
    freq,
    lastIdx,
    appearances,

    indexOfContest(contest: number): number {
      if (contest >= 1 && contest <= count && contests[contest - 1] === contest) {
        return contest - 1;
      }
      let lo = 0;
      let hi = count - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >>> 1;
        const c = contests[mid]!;
        if (c === contest) return mid;
        if (c < contest) lo = mid + 1;
        else hi = mid - 1;
      }
      return -1;
    },

    toDrawRecord(index: number): DrawRecord {
      const base = index * 6;
      const ps = prizeSena[index]!;
      const pq = prizeQuina[index]!;
      const p4 = prizeQuadra[index]!;
      return {
        contestNumber: contests[index]!,
        drawDate: dates[index]!,
        numbers: [
          numbers[base]!,
          numbers[base + 1]!,
          numbers[base + 2]!,
          numbers[base + 3]!,
          numbers[base + 4]!,
          numbers[base + 5]!,
        ],
        sena: { winners: winnersSena[index]!, prize: Number.isNaN(ps) ? 0 : ps },
        quina: { winners: winnersQuina[index]!, prize: Number.isNaN(pq) ? 0 : pq },
        quadra: { winners: winnersQuadra[index]!, prize: Number.isNaN(p4) ? 0 : p4 },
        accumulated: (flags[index]! & FLAG_ACCUMULATED) !== 0,
        accumulatedValue: positiveOrNull(accumulatedValue[index]!),
        nextEstimatedPrize: positiveOrNull(nextEstimatedPrize[index]!),
        totalCollection: positiveOrNull(totalCollection[index]!),
      };
    },

    getArchiveState(): ArchiveState {
      return archiveState;
    },
  };
}

export function loadFreshDrawSnapshot(database: DatabaseLike = getDatabase()): DrawSnapshot {
  const rows = database
    .prepare(
      `SELECT contest_number, draw_date,
              number_1, number_2, number_3, number_4, number_5, number_6,
              prize_sena, winners_sena, prize_quina, winners_quina, prize_quadra, winners_quadra,
              total_collection, accumulated, accumulated_value, next_estimated_prize, special_draw,
              created_at, updated_at
       FROM draws
       ORDER BY contest_number ASC`
    )
    .all() as RawDrawRow[];
  return buildSnapshot(rows);
}

export function getDrawSnapshot(database: DatabaseLike = getDatabase()): DrawSnapshot {
  const revision = readDrawsRevision(database);
  if (revision !== null) {
    const cached = snapshotCache.get(database);
    if (cached && cached.revision === revision) {
      return cached.snapshot;
    }
  }

  const snapshot = loadFreshDrawSnapshot(database);
  if (revision !== null) {
    snapshotCache.set(database, { revision, snapshot });
  }
  return snapshot;
}
