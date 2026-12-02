import { expect, it } from 'vitest';
import { parseDrawsQuery, parseNumbersQuery } from '@/lib/api/archive-contract';
import { checkProperty, integer, pick } from './check-property';

it('parses canonical archive numbers, rejects aliases and mixed draw selectors', () =>
  checkProperty({
    seed: 0xa7c41,
    generate: random => ({ contest: integer(random, 1, 999_999),
      year: integer(random, 1996, 2100), number: integer(random, 1, 60),
      alias: pick(random, ['zero', 'sign', 'space', 'decimal', 'exponent', 'suffix'] as const) }),
    shrink: value => [{ ...value, contest: 1, year: 1996, number: 1 }],
    check: ({ contest, year, number, alias }) => {
      const altered = { zero: `0${contest}`, sign: `+${contest}`, space: ` ${contest}`,
        decimal: `${contest}.0`, exponent: `${contest}e0`, suffix: `${contest}x` }[alias];
      const yearQuery = new URLSearchParams({ year: String(year) });
      expect(parseDrawsQuery(yearQuery)).toEqual({ kind: 'year', year });
      expect(parseDrawsQuery(new URLSearchParams({ contest: String(contest) }))).toEqual({ kind: 'contest', contest });
      expect(parseDrawsQuery(new URLSearchParams({ contest: altered }))).toBeNull();
      yearQuery.set('contest', String(contest));
      expect(parseDrawsQuery(yearQuery)).toBeNull();
      expect(parseNumbersQuery(new URLSearchParams({ n: String(number) }))).toEqual({ kind: 'number', number });
      expect(parseNumbersQuery(new URLSearchParams({ n: String(number + 60) }))).toBeNull();
    },
  }));
