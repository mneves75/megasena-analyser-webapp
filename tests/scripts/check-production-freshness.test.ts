// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkProductionFreshness, validateHealthPayload } from '../../scripts/check-production-freshness';

const HEALTHY = {
  status: 'healthy',
  version: '1.2.3',
  database: { connected: true, totalDraws: 3007, lastContestNumber: 3007, lastDrawDate: '2026-05-24' },
};
const database = (change: Record<string, unknown>) => ({ ...HEALTHY, database: { ...HEALTHY.database, ...change } });
const validate = (payload: Parameters<typeof validateHealthPayload>[0]) =>
  validateHealthPayload(payload, '1.2.3', { minTotalDraws: 3000, maxDrawAgeDays: 21, now: new Date('2026-05-26T00:00:00Z') });

afterEach(() => vi.unstubAllGlobals());

describe('validateHealthPayload', () => {
  it('aceita produção saudável na versão esperada', () => {
    expect(validate(HEALTHY)).toMatchObject({
      observedVersion: '1.2.3', totalDraws: 3007, lastContestNumber: 3007, lastDrawDate: '2026-05-24', refreshWarning: null,
    });
  });

  it.each([
    ['um estado não saudável', { ...HEALTHY, status: 'degraded' }, 'não está saudável'],
    ['uma versão antiga', { ...HEALTHY, version: '1.2.2' }, 'Produção está desatualizada'],
    ['um banco desconectado', database({ connected: false }), 'banco'],
    ['poucos concursos', database({ totalDraws: 10 }), 'incompleto'],
    ['dados antigos', database({ lastDrawDate: '2026-04-01' }), 'stale'],
    ['uma data ilegível', database({ lastDrawDate: 'ontem' }), 'data inválida'],
  ])('recusa %s', (_name, payload, message) => {
    expect(() => validate(payload)).toThrow(message);
  });

  it('avisa que a atualização diária falhou, mesmo com o serviço saudável', () => {
    const lastRefresh = { status: 'failed', attemptedAt: '2026-05-26T06:00:00.000Z', completedAt: null };
    expect(validate({ ...HEALTHY, scheduler: { lastRefresh } }).refreshWarning).toContain('A atualização diária falhou em 2026-05-26T06:00:00.000Z');
  });
});

it('lê a origem, não uma cópia da CDN, e mostra a URL limpa', async () => {
  const fetch = vi.fn(async (_url: URL, _init?: RequestInit) =>
    Response.json(database({ lastDrawDate: new Date().toISOString().slice(0, 10) })));
  vi.stubGlobal('fetch', fetch);
  const result = await checkProductionFreshness({
    baseUrl: 'https://example.com/dashboard?x=1#hash', expectedVersion: '1.2.3', timeoutMs: 5000, minTotalDraws: 3000, maxDrawAgeDays: 21,
  });
  const [url, init] = fetch.mock.calls[0]!;
  expect(url.pathname).toBe('/api/health');
  expect(url.searchParams.get('cb')).toBeTruthy();
  expect(init?.headers).toMatchObject({ 'cache-control': 'no-cache' });
  expect(result.healthUrl).toBe('https://example.com/api/health');
});
