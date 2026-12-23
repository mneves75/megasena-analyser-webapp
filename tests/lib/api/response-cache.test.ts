import { expect, it } from 'vitest';
import { ContestResponseCache } from '@/lib/api/response-cache';

// tests/lib/api-archive-cache.test.ts covers keys, revisions and corrections through the API.
const counter = () => {
  let computations = 0;
  return () => ({ value: ++computations });
};

it('computes once per data version, and again after the TTL', () => {
  let clock = 0;
  const cache = new ContestResponseCache(32, 1000, () => clock);
  const compute = counter();
  const read = (version: number) => cache.getOrCompute('/api/dashboard', version, compute);

  expect([read(3031), read(3031), read(3032)]).toEqual(['{"value":1}', '{"value":1}', '{"value":2}']);
  clock = 999;
  expect(read(3032)).toBe('{"value":2}');
  clock = 1000;
  expect(read(3032)).toBe('{"value":3}');
});

it('evicts only the oldest entry at the configured limit', () => {
  const cache = new ContestResponseCache(2);
  const compute = counter();
  const read = (key: string) => cache.getOrCompute(key, 3031, compute);
  for (const key of ['a', 'b', 'c']) read(key);
  expect([read('b'), read('c'), read('a')]).toEqual(['{"value":2}', '{"value":3}', '{"value":4}']);
});

it('does not cache failed computations', () => {
  const cache = new ContestResponseCache();
  expect(() => cache.getOrCompute('a', 3031, () => { throw new Error('failed computation'); })).toThrow('failed computation');
  expect(cache.getOrCompute('a', 3031, () => 'ok')).toBe('"ok"');
});
