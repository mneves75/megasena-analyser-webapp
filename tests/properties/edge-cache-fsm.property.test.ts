import { expect, it } from 'vitest';
import { classifyCacheRequest, mergeDrawsVersion } from '@/lib/state-machines/edge-cache-fsm';
import { checkProperty, integer, pick } from './check-property';

it('retains the first last-started pointer and always bypasses framework requests', () =>
  checkProperty({
    seed: 0xec403,
    generate: random => ({
      path: pick(random, ['/', '/about', '/sitemap.xml', '/numeros/60', '/concurso/1/opengraph-image', '/_serverFn/ab']),
      framework: pick(random, ['x-tsr-router', 'X-TSR-ServerFn', 'RSC', 'Next-Router-State-Tree']),
      records: Array.from({ length: integer(random, 2, 9) }, () =>
        ({ version: `build:${integer(random, 1, 9)}`, fetchedAt: integer(random, 0, 12) })),
    }),
    shrink: value => [{ ...value, records: value.records.slice(0, 2) }, { ...value, path: '/' }],
    check: ({ path, framework, records }) => {
      const latest = Math.max(...records.map(record => record.fetchedAt));
      expect(records.slice(1).reduce(mergeDrawsVersion, records[0]!)).toBe(
        records.find(record => record.fetchedAt === latest)
      );
      const request = {
        method: 'GET', pathname: path, search: '', hasRscParam: false,
        hasAuthorization: false, hasCookie: false, hasUserAgent: true,
      };
      expect(classifyCacheRequest({ ...request, headerNames: [framework] }).action).toBe('bypass');
      expect(classifyCacheRequest({ ...request, headerNames: [] }).action === 'bypass').toBe(path.startsWith('/_serverFn/'));
    },
  }));
