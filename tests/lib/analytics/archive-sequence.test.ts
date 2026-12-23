import { expect, it } from 'vitest';
import { assertContiguousArchive } from '@/lib/analytics/archive-sequence';

it.each([
  ['a complete range over an empty archive', [1, 2, 3], 0],
  ['a range that continues the archive, its missing tail included', [101, 102, 103], 100],
  ['an empty fetch, so a no-op run stays a no-op', [], 3073],
])('accepts %s', (_name, contests, stored) => {
  expect(() => assertContiguousArchive(contests, stored)).not.toThrow();
});

it.each([
  ['an interior gap', [101, 103], 100, /buraco entre os concursos 101 e 103/],
  ['a hole at the archive boundary', [102, 103], 100, /começaria no concurso 102/],
  ['a first pull that starts past contest 1', [2, 3], 0, /começaria no concurso 2/],
])('rejects %s', (_name, contests, stored, message) => {
  expect(() => assertContiguousArchive(contests, stored)).toThrow(message);
});
