import { createServerOnlyFn } from '@tanstack/react-start';
import type { z } from 'zod';
import { fetchApi } from '@/lib/api/api-fetch';
import { forwardedClientIpHeaders } from '@/lib/api/forwarded-client-ip';
import {
  archiveIndexSchema,
  drawPageSchema,
  megaDaViradaArchiveSchema,
  numberProfileSchema,
  numbersIndexSchema,
  sitemapDataSchema,
  yearArchiveSchema,
  type ArchiveIndex,
  type DrawPage,
  type MegaDaViradaArchive,
  type NumberProfile,
  type NumbersIndex,
  type SitemapData,
  type YearArchive,
} from '@/lib/api/archive-contract';
import { logger } from '@/lib/logger';

const ARCHIVE_TIMEOUT_MS = 8000;

/**
 * Server-only helper to read one archive view from the Durable Object / API.
 * Replaced internally after Wave 1 backend integration with zero-Zod internal reads.
 */
async function loadArchiveJson<Schema extends z.ZodTypeAny>(
  path: string,
  schema: Schema
): Promise<z.infer<Schema> | null> {
  const response = await fetchApi(path, {
    headers: await forwardedClientIpHeaders(),
    cache: 'no-store',
    timeoutMs: ARCHIVE_TIMEOUT_MS,
  });

  if (response.status === 404) {
    return null;
  }
  if (response.status === 429) {
    logger.warn('archive.rate_limited', { route: path });
  }
  if (!response.ok) {
    throw new Error(`Archive request ${path} failed with status ${response.status}`);
  }

  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) {
    logger.error('archive.contract_violation', parsed.error, { route: path });
    throw new Error(`Archive request ${path} returned an unexpected payload`);
  }
  return parsed.data;
}

async function loadRequired<Schema extends z.ZodTypeAny>(
  path: string,
  schema: Schema
): Promise<z.infer<Schema>> {
  const value = await loadArchiveJson(path, schema);
  if (value === null) {
    throw new Error(`Archive request ${path} returned 404`);
  }
  return value;
}

export const loadDrawPage: (contest: number) => Promise<DrawPage | null> = createServerOnlyFn(
  (contest: number) => loadArchiveJson(`/api/draws?contest=${contest}`, drawPageSchema)
);

export const loadYearArchive: (year: number) => Promise<YearArchive | null> = createServerOnlyFn(
  (year: number) => loadArchiveJson(`/api/draws?year=${year}`, yearArchiveSchema)
);

export const loadArchiveIndex: () => Promise<ArchiveIndex> = createServerOnlyFn(() =>
  loadRequired('/api/draws', archiveIndexSchema)
);

export const loadMegaDaVirada: () => Promise<MegaDaViradaArchive> = createServerOnlyFn(() =>
  loadRequired('/api/draws?view=mega-da-virada', megaDaViradaArchiveSchema)
);

export const loadNumbersIndex: () => Promise<NumbersIndex> = createServerOnlyFn(() =>
  loadRequired('/api/numbers', numbersIndexSchema)
);

export const loadNumberProfile: (number: number) => Promise<NumberProfile> = createServerOnlyFn(
  (number: number) => loadRequired(`/api/numbers?n=${number}`, numberProfileSchema)
);

export const loadSitemapData: () => Promise<SitemapData> = createServerOnlyFn(() =>
  loadRequired('/api/sitemap', sitemapDataSchema)
);
