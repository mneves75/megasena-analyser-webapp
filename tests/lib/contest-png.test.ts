// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { renderBrandIconPng, renderContestOgPng, renderDefaultOgPng } from '@/lib/og/contest-png';
import { decodePng, inspectPng } from './png-inspection';

const draw = { contestNumber: 25, drawDate: '2000-02-29', numbers: [1, 4, 17, 32, 58, 60],
  prizeSena: 1_456_895.12, accumulated: false };

describe('PNG social cards', () => {
  it('renders deterministic, decodable RGBA with six badge centers', async () => {
    const png = await renderContestOgPng(draw);
    expect(png).toEqual(await renderContestOgPng(draw));
    const decoded = await decodePng(png);
    expect([decoded.width, decoded.height]).toEqual([1200, 630]);
    expect(decoded.pixel(0, 0)).toEqual([4, 77, 60, 255]);
    expect(decoded.pixel(0, 190)).toEqual([0, 168, 107, 255]);
    expect(decoded.pixel(0, 400)).toEqual([255, 255, 255, 255]);
    for (const x of [140, 324, 508, 692, 876, 1060]) {
      expect(decoded.pixel(x, 251)).toEqual([0, 168, 107, 255]);
      expect(decoded.pixel(x, 257)).toEqual([4, 77, 60, 255]);
    }
    expect(png).not.toEqual(await renderContestOgPng({ ...draw, prizeSena: null, accumulated: true, isMegaDaVirada: true }));
    png[50] = png[50]! ^ 1;
    expect(() => inspectPng(png)).toThrow('IDAT');
  });

  it.each([
    { numbers: [1, 2, 3, 4, 5, 5] }, { numbers: [1, 2, 3, 4, 5, 61] }, { numbers: [] },
    { numbers: Object.assign(new Array<number>(6), [1, 2, 3, 4, 5]) },
    { contestNumber: 0 }, { prizeSena: Infinity }, { prizeSena: -5 }, { drawDate: '2026-02-29' },
  ])('rejects invalid draw data %j', async patch => {
    await expect(renderContestOgPng({ ...draw, ...patch })).rejects.toThrow();
  });

  it.each([
    ['og-default.png', 1200, 630, renderDefaultOgPng],
    ['icon.png', 32, 32, () => renderBrandIconPng(32)],
    ['apple-icon.png', 180, 180, () => renderBrandIconPng(180)],
  ] as const)('decodes the generated %s and reproduces its pixels', async (name, width, height, render) => {
    const checkedIn = Uint8Array.from(await readFile(new URL(`../../public/${name}`, import.meta.url)));
    const png = await decodePng(checkedIn);
    expect([png.width, png.height]).toEqual([width, height]);
    // The native deflater can vary across Bun, Node and workerd.
    const regenerated = await decodePng(await render());
    expect(png.pixel(Math.floor(width / 2), Math.floor(height / 2)))
      .toEqual(regenerated.pixel(Math.floor(width / 2), Math.floor(height / 2)));
  });
});
