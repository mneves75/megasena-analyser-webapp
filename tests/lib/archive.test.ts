import { beforeEach, expect, it, vi } from 'vitest';
import { loadDashboard, loadDrawPage, loadNumbersIndex, loadYearArchive } from '@/src/lib/archive';

// tests/routes/site.test.ts reads every view through the real API; these are the failures.
const fetchApi = vi.hoisted(() => vi.fn());
vi.mock('@/lib/cloudflare/api-transport', () => ({ fetchApi }));
beforeEach(() => { fetchApi.mockReset(); });

const answer = (status: number, headers = {}) => fetchApi.mockResolvedValueOnce(new Response('text', { status, headers }));

it('answers null for a contest or year the archive does not have', async () => {
  answer(404);
  await expect(loadDrawPage(99)).resolves.toBeNull();
  answer(404);
  await expect(loadYearArchive(2030)).resolves.toBeNull();
});

it('reports every other refusal with its status and wait', async () => {
  answer(404);
  await expect(loadNumbersIndex()).rejects.toMatchObject({ status: 404 });
  answer(302);
  await expect(loadDashboard()).rejects.toMatchObject({ status: 302 });
  answer(503);
  await expect(loadDrawPage(1)).rejects.toMatchObject({ status: 503, retryAfter: null });
  answer(429, { 'Retry-After': '42' });
  await expect(loadDrawPage(1)).rejects.toMatchObject({ status: 429, retryAfter: '42' });
});
