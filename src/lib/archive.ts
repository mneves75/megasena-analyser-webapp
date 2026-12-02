import { createServerOnlyFn } from '@tanstack/react-start';
import type {
  ArchiveIndex,
  DrawPage,
  MegaDaViradaArchive,
  NumberProfile,
  NumbersIndex,
  SitemapData,
  YearArchive,
} from '@/lib/api/archive-contract';
import {
  fetchContestDetail,
  fetchDrawsArchivePage,
  fetchMegaDaViradaSummary,
  fetchNumberDetail,
  fetchNumbersIndex,
  fetchSitemapData,
} from '@/lib/api/archive-loader';
import { forwardedClientIpHeaders } from '@/lib/api/forwarded-client-ip';

/**
 * Server-only helper to read archive views from the internal Durable Object / API
 * without redundant Zod parsing on internal boundaries.
 */
export const loadDrawPage: (contest: number) => Promise<DrawPage | null> = createServerOnlyFn(
  async (contest: number) => fetchContestDetail(contest, await forwardedClientIpHeaders())
);

export const loadYearArchive: (year: number) => Promise<YearArchive | null> = createServerOnlyFn(
  async (year: number) => fetchDrawsArchivePage(year, await forwardedClientIpHeaders())
);

export const loadArchiveIndex: () => Promise<ArchiveIndex> = createServerOnlyFn(async () =>
  fetchDrawsArchivePage(undefined, await forwardedClientIpHeaders())
);

export const loadMegaDaVirada: () => Promise<MegaDaViradaArchive> = createServerOnlyFn(async () =>
  fetchMegaDaViradaSummary(await forwardedClientIpHeaders())
);

export const loadNumbersIndex: () => Promise<NumbersIndex> = createServerOnlyFn(async () =>
  fetchNumbersIndex(await forwardedClientIpHeaders())
);

export const loadNumberProfile: (number: number) => Promise<NumberProfile> = createServerOnlyFn(
  async (number: number) => fetchNumberDetail(number, await forwardedClientIpHeaders())
);

export const loadSitemapData: () => Promise<SitemapData> = createServerOnlyFn(async () =>
  fetchSitemapData(await forwardedClientIpHeaders())
);
