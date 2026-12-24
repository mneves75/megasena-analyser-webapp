/** Figures are written as `Intl` writes them, which the site does without because it is slow to start. */
import { expect, test } from 'bun:test';
import * as fc from 'fast-check';
import { fixed, money, number } from '../src/format';

const brazilian = (options: Intl.NumberFormatOptions) => new Intl.NumberFormat('pt-BR', options);
const reais = brazilian({ style: 'currency', currency: 'BRL' });
const upToTwo = brazilian({ maximumFractionDigits: 2 });
const whole = brazilian({ maximumFractionDigits: 0 });

test('amounts and counts of every size look Brazilian', async () => {
  const sizes = fc.oneof(...[1_000, 1_000_000, 1_000_000_000_000].map((max) => fc.integer({ min: 0, max })));
  await fc.assert(fc.property(sizes, (cents) => {
    expect(money(cents / 100)).toBe(reais.format(cents / 100));
    expect(number(cents / 100)).toBe(upToTwo.format(cents / 100));
    expect(fixed(cents, 0)).toBe(whole.format(cents));
  }), { numRuns: 500 });
});
