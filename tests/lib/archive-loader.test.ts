// @vitest-environment node
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApiHandler } from '@/lib/api/handler';
import { getDatabase, runMigrations } from '@/lib/db';
import {
  fetchContestDetail,
  fetchDashboardSummary,
  fetchDrawsArchivePage,
  fetchMegaDaViradaSummary,
  fetchNumberDetail,
  fetchNumbersIndex,
  fetchSitemapData,
  fetchStatisticsSummary,
  fetchTrendsSummary,
} from '@/lib/api/archive-loader';

beforeAll(() => {
  runMigrations();
  getDatabase().exec(`INSERT INTO draws
    (contest_number, draw_date, number_1, number_2, number_3, number_4, number_5, number_6)
    VALUES (1, '2025-01-01', 1, 3, 5, 7, 9, 11)`);
});
afterEach(() => vi.restoreAllMocks());

describe('trusted SSR archive reads', () => {
  it('uses the metered transport contract and reads all public response shapes', async () => {
    const api = createApiHandler({ environment: 'development', appVersion: 'test', audit: () => {} });
    const transport = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const request = new Request(input, init);
      return api.fetch(request, { clientIp: request.headers.get('cf-connecting-ip'), secure: true });
    });
    const headers = { 'cf-connecting-ip': '203.0.113.1' };

    expect(await fetchDashboardSummary(headers)).toMatchObject({
      statistics: { totalDraws: 1 }, recentDraws: [{ contestNumber: 1 }], hotNumbers: expect.any(Array),
    });
    expect(await fetchStatisticsSummary(headers)).toMatchObject({
      summary: { totalDraws: 1 }, frequencies: expect.any(Array), patterns: expect.any(Array),
      delays: expect.any(Array), delayDistribution: expect.any(Array), decades: expect.any(Array),
      pairs: expect.any(Array), parity: expect.any(Array), parityStats: expect.any(Object),
      primes: expect.any(Object), sumStats: expect.any(Object), hotNumbers: expect.any(Array),
      coldNumbers: expect.any(Array), luckyNumbers: expect.any(Array), unluckyNumbers: expect.any(Array),
    });
    expect((await fetchDrawsArchivePage(undefined, headers)).archive.totalDraws).toBe(1);
    expect((await fetchDrawsArchivePage(2025, headers))?.draws[0]?.contestNumber).toBe(1);
    expect((await fetchContestDetail(1, headers))?.draw.numbers).toEqual([1, 3, 5, 7, 9, 11]);
    expect((await fetchNumbersIndex(headers)).numbers).toHaveLength(60);
    expect((await fetchNumberDetail(1, headers)).number).toBe(1);
    expect((await fetchMegaDaViradaSummary(headers)).editions).toEqual([]);
    expect(await fetchTrendsSummary([9, 1, 7], 'monthly', headers)).toMatchObject({
      numbers: [9, 1, 7], period: 'monthly', data: [{ period: '2025-01', num_9: 1, num_1: 1, num_7: 1 }],
    });
    expect((await fetchSitemapData(headers)).draws[0]?.contestNumber).toBe(1);
    for (const [url, options] of transport.mock.calls) {
      expect(new URL(String(url)).pathname).toMatch(/^\/api\//);
      expect(new Headers(options?.headers).get('cf-connecting-ip')).toBe('203.0.113.1');
      expect(options?.cache).toBe('no-store');
      expect(options?.redirect).toBe('manual');
    }
  });

  it('maps expected missing views to null and propagates all other HTTP and redirect failures', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('missing', { status: 404 }))
      .mockResolvedValueOnce(new Response('missing', { status: 404 }))
      .mockResolvedValueOnce(new Response('missing', { status: 404 }))
      .mockResolvedValueOnce(new Response('redirect', { status: 302 }))
      .mockResolvedValueOnce(new Response('slow down', { status: 429 }))
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }));
    await expect(fetchContestDetail(99)).resolves.toBeNull();
    await expect(fetchDrawsArchivePage(2030)).resolves.toBeNull();
    await expect(fetchNumbersIndex()).rejects.toMatchObject({ status: 404 });
    await expect(fetchDashboardSummary()).rejects.toMatchObject({ status: 302 });
    await expect(fetchContestDetail(1)).rejects.toMatchObject({ status: 429 });
    await expect(fetchDashboardSummary()).rejects.toMatchObject({ status: 503 });
  });

  it('cannot fetch trusted responses from a browser', async () => {
    vi.stubGlobal('window', {});
    try {
      const transport = vi.spyOn(globalThis, 'fetch');
      await expect(fetchDashboardSummary()).rejects.toThrow('servidor');
      expect(transport).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
