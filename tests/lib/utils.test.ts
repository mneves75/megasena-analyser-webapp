import { expect, it } from 'vitest';
import { toIsoDate } from '@/lib/utils';

// tests/properties/past-bugs.property.test.ts covers both notations and impossible dates.
it.each(['14-07-2026', '2026/07/14', '14/07/2026 ', '2026-07-14T00:00:00Z', ''])('refuses another date notation: %j', (value) => {
  expect(() => toIsoDate(value)).toThrow('Invalid draw date');
});
