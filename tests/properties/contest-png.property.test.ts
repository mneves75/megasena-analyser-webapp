// @vitest-environment node
import { expect, it } from 'vitest';
import { renderContestOgPng } from '@/lib/og/contest-png';
import { inspectPng } from '../lib/png-inspection';
import { checkProperty, integer, lotteryNumbers } from './check-property';

it('encodes valid palette chunks and renders the same draw identically', () =>
  checkProperty({
    seed: 0x90c6,
    cases: 64, // Each one draws two images of 1200 by 630.
    generate: random => ({ contestNumber: integer(random, 1, 999_999), drawDate: '2000-02-29',
      numbers: lotteryNumbers(random), prizeSena: integer(random, 0, 50_000_000) / 100,
      accumulated: random() < 0.5, isMegaDaVirada: random() < 0.5 }),
    shrink: value => [{ ...value, contestNumber: 1 }, { ...value, prizeSena: 0 },
      { ...value, numbers: [1, 2, 3, 4, 5, 6] }],
    check: async draw => {
      const png = await renderContestOgPng(draw);
      const repeat = await renderContestOgPng(draw);
      const { width, height } = inspectPng(png);
      expect([width, height]).toEqual([1200, 630]);
      expect(repeat.length === png.length && repeat.every((byte, index) => png[index] === byte)).toBe(true);
    },
  }));
