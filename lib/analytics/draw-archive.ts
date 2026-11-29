import { getDatabase } from '@/lib/db';
import { megaDaViradaEdition } from '@/lib/analytics/mega-da-virada';
import {
  FLAG_MEGA_DA_VIRADA,
  getDrawSnapshot,
  requireInstant,
  type DrawSnapshot,
} from '@/lib/analytics/draw-snapshot';
import type {
  ArchiveIndex,
  DrawNumberHistory,
  DrawPage,
  DrawRecord,
  MegaDaViradaArchive,
  NumberProfile,
  NumbersIndex,
  NumberSummary,
  SitemapData,
  YearArchive,
  YearSummary,
} from '@/lib/api/archive-contract';

const APPEARANCES_SHOWN = 12;
const COMPANIONS_SHOWN = 6;
const RECENT_DRAWS_SHOWN = 10;

function binarySearchIndex(sorted: readonly number[], target: number): number {
  let lo = 0;
  let hi = sorted.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const v = sorted[mid]!;
    if (v === target) return mid;
    if (v < target) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}

function buildYearSummaries(snap: DrawSnapshot): YearSummary[] {
  const map = new Map<number, YearSummary>();
  for (let i = 0; i < snap.count; i++) {
    const date = snap.dates[i]!;
    const year = Number(date.slice(0, 4));
    const contest = snap.contests[i]!;
    const existing = map.get(year);
    if (!existing) {
      map.set(year, {
        year,
        drawCount: 1,
        firstContest: contest,
        lastContest: contest,
        firstDrawDate: date,
        lastDrawDate: date,
      });
    } else {
      existing.drawCount++;
      existing.lastContest = contest;
      if (date < existing.firstDrawDate) existing.firstDrawDate = date;
      if (date > existing.lastDrawDate) existing.lastDrawDate = date;
    }
  }
  return [...map.values()].sort((a, b) => b.year - a.year);
}

function buildNumberSummaries(snap: DrawSnapshot): NumberSummary[] {
  const freq = snap.freq;
  const summaries = new Array<NumberSummary>(60);
  for (let num = 1; num <= 60; num++) {
    const f = freq[num]!;
    let rank = 1;
    for (let other = 1; other <= 60; other++) {
      if (freq[other]! > f) rank++;
    }
    const last = snap.lastIdx[num]!;
    summaries[num - 1] = {
      number: num,
      frequency: f,
      rank,
      lastAppearance:
        last >= 0
          ? {
              contestNumber: snap.contests[last]!,
              drawDate: snap.dates[last]!,
              drawsSince: snap.count - 1 - last,
            }
          : null,
    };
  }
  return summaries;
}

function getMegaDaViradaLastModified(snap: DrawSnapshot): string | null {
  let maxTouched: string | null = null;
  for (let i = 0; i < snap.count; i++) {
    if ((snap.flags[i]! & FLAG_MEGA_DA_VIRADA) !== 0) {
      const t = snap.touched[i]!;
      if (maxTouched === null || t > maxTouched) maxTouched = t;
    }
  }
  return maxTouched === null ? null : requireInstant(maxTouched, 'Mega da Virada');
}

export class DrawArchiveEngine {
  private readonly db = getDatabase();

  getDrawPage(contest: number): DrawPage | null {
    const snap = getDrawSnapshot(this.db);
    const idx = snap.indexOfContest(contest);
    if (idx < 0) return null;

    const draw = snap.toDrawRecord(idx);
    const prevIdx = idx - 1;
    const nextIdx = idx + 1;

    const numberHistory: DrawNumberHistory[] = draw.numbers.map((number) => {
      const list = snap.appearances[number]!;
      const pos = binarySearchIndex(list, idx);
      const prevDrawIdx = pos > 0 ? list[pos - 1]! : -1;
      return {
        number,
        timesDrawn: pos >= 0 ? pos + 1 : 1,
        previous:
          prevDrawIdx >= 0
            ? {
                contestNumber: snap.contests[prevDrawIdx]!,
                drawDate: snap.dates[prevDrawIdx]!,
                drawsBetween: idx - prevDrawIdx - 1,
              }
            : null,
      };
    });

    const targetSum = snap.sums[idx]!;
    let lowerSum = 0;
    for (let i = 0; i < idx; i++) {
      if (snap.sums[i]! < targetSum) lowerSum++;
    }

    const prevBase = prevIdx * 6;
    return {
      draw,
      lastModified: requireInstant(snap.pageModified[idx], `contest ${contest}`),
      previous:
        prevIdx >= 0
          ? {
              contestNumber: snap.contests[prevIdx]!,
              numbers: [
                snap.numbers[prevBase]!,
                snap.numbers[prevBase + 1]!,
                snap.numbers[prevBase + 2]!,
                snap.numbers[prevBase + 3]!,
                snap.numbers[prevBase + 4]!,
                snap.numbers[prevBase + 5]!,
              ],
            }
          : null,
      next:
        nextIdx < snap.count
          ? { contestNumber: snap.contests[nextIdx]!, drawDate: snap.dates[nextIdx]! }
          : null,
      megaDaViradaEdition:
        (snap.flags[idx]! & FLAG_MEGA_DA_VIRADA) !== 0 ? megaDaViradaEdition(draw.drawDate) : null,
      numberHistory,
      sumContext: { earlierDraws: idx, lowerSum },
    };
  }

  getArchiveIndex(): ArchiveIndex {
    const snap = getDrawSnapshot(this.db);
    const recent: DrawRecord[] = [];
    for (let i = snap.count - 1; i >= 0 && recent.length < RECENT_DRAWS_SHOWN; i--) {
      recent.push(snap.toDrawRecord(i));
    }
    return {
      archive: snap.getArchiveState(),
      recent,
      years: buildYearSummaries(snap),
    };
  }

  getYearArchive(year: number): YearArchive | null {
    const snap = getDrawSnapshot(this.db);
    const start = `${year}-01-01`;
    const end = `${year + 1}-01-01`;
    const draws: DrawRecord[] = [];
    let maxListing: string | null = null;

    for (let i = snap.count - 1; i >= 0; i--) {
      const date = snap.dates[i]!;
      if (date >= start && date < end) {
        draws.push(snap.toDrawRecord(i));
        const lm = snap.listingModified[i]!;
        if (maxListing === null || lm > maxListing) maxListing = lm;
      }
    }
    if (draws.length === 0) return null;

    const years = buildYearSummaries(snap).map((s) => s.year);
    return {
      year,
      lastModified: requireInstant(maxListing, `year ${year}`),
      draws,
      previousYear: years.find((candidate) => candidate < year) ?? null,
      nextYear: years.filter((candidate) => candidate > year).at(-1) ?? null,
    };
  }

  getMegaDaVirada(): MegaDaViradaArchive {
    const snap = getDrawSnapshot(this.db);
    const editions: MegaDaViradaArchive['editions'] = [];
    for (let i = snap.count - 1; i >= 0; i--) {
      if ((snap.flags[i]! & FLAG_MEGA_DA_VIRADA) !== 0) {
        editions.push({
          edition: megaDaViradaEdition(snap.dates[i]!),
          draw: snap.toDrawRecord(i),
        });
      }
    }
    return { lastModified: getMegaDaViradaLastModified(snap), editions };
  }

  getNumbersIndex(): NumbersIndex {
    const snap = getDrawSnapshot(this.db);
    return { archive: snap.getArchiveState(), numbers: buildNumberSummaries(snap) };
  }

  getNumberProfile(number: number): NumberProfile {
    if (!Number.isInteger(number) || number < 1 || number > 60) {
      throw new RangeError(`Number out of range: ${number}`);
    }
    const snap = getDrawSnapshot(this.db);
    const summary = buildNumberSummaries(snap)[number - 1]!;
    const idxs = snap.appearances[number]!;

    let averageInterval: number | null = null;
    let longestGap: number | null = null;
    if (idxs.length > 0) {
      let maxGap = Math.max(idxs[0]!, snap.count - 1 - idxs[idxs.length - 1]!);
      let intervalSum = 0;
      for (let k = 1; k < idxs.length; k++) {
        const interval = idxs[k]! - idxs[k - 1]!;
        intervalSum += interval;
        if (interval - 1 > maxGap) maxGap = interval - 1;
      }
      averageInterval = idxs.length > 1 ? intervalSum / (idxs.length - 1) : null;
      longestGap = maxGap;
    }

    const companionCounts = new Int32Array(61);
    for (let k = 0; k < idxs.length; k++) {
      const base = idxs[k]! * 6;
      for (let slot = 0; slot < 6; slot++) {
        const candidate = snap.numbers[base + slot]!;
        if (candidate !== number) companionCounts[candidate] = companionCounts[candidate]! + 1;
      }
    }

    const companions: Array<{ number: number; count: number }> = [];
    for (let candidate = 1; candidate <= 60; candidate++) {
      const count = companionCounts[candidate]!;
      if (count > 0) companions.push({ number: candidate, count });
    }
    companions.sort((a, b) => b.count - a.count || a.number - b.number);

    const appearances: Array<{ contestNumber: number; drawDate: string }> = [];
    for (let k = idxs.length - 1; k >= 0 && appearances.length < APPEARANCES_SHOWN; k--) {
      const drawIdx = idxs[k]!;
      appearances.push({ contestNumber: snap.contests[drawIdx]!, drawDate: snap.dates[drawIdx]! });
    }

    return {
      ...summary,
      archive: snap.getArchiveState(),
      averageInterval,
      longestGap,
      appearances,
      companions: companions.slice(0, COMPANIONS_SHOWN),
    };
  }

  getSitemapData(): SitemapData {
    const snap = getDrawSnapshot(this.db);
    const draws = new Array<{ contestNumber: number; lastModified: string }>(snap.count);
    const yearLastMod = new Map<number, string>();

    for (let i = 0; i < snap.count; i++) {
      const contest = snap.contests[i]!;
      draws[i] = {
        contestNumber: contest,
        lastModified: requireInstant(snap.pageModified[i], `contest ${contest}`),
      };
      const year = Number(snap.dates[i]!.slice(0, 4));
      const lm = snap.listingModified[i]!;
      const prev = yearLastMod.get(year);
      if (prev === undefined || lm > prev) yearLastMod.set(year, lm);
    }

    const years = [...yearLastMod.entries()]
      .sort(([a], [b]) => b - a)
      .map(([year, lm]) => ({ year, lastModified: requireInstant(lm, `year ${year}`) }));

    return {
      archive: snap.getArchiveState(),
      draws,
      years,
      megaDaViradaLastModified: getMegaDaViradaLastModified(snap),
    };
  }
}
