// @vitest-environment node
import { expect, it } from 'vitest';
import { DrawArchiveEngine } from '@/lib/analytics/draw-archive';
import { MEGA_DA_VIRADA_CONTESTS } from '@/lib/analytics/mega-da-virada';
import { closeDatabase } from '@/lib/db';
import { insertDraw } from '@/tests/fixtures/draws';

it('lists one contest per edition from 2009 to 2025, in order and ending in 0 or 5', () => {
  expect(MEGA_DA_VIRADA_CONTESTS).toHaveLength(2025 - 2009 + 1);
  expect([...MEGA_DA_VIRADA_CONTESTS].sort((a, b) => a - b)).toEqual(MEGA_DA_VIRADA_CONTESTS);
  expect(MEGA_DA_VIRADA_CONTESTS.filter((contest) => contest % 5 !== 0)).toEqual([]);
});

it('recognises listed and newly flagged year-end editions only, with their own lastmod', () => {
  closeDatabase();
  const store = (contest: number, date: string, special_draw: number, updated_at: string) =>
    insertDraw(contest, date, [1, 17, 19, 29, 50, 57], { special_draw, created_at: updated_at, updated_at });
  // Listed, and stored without the flag, like every row loaded before v1.16.0.
  store(2810, '2024-12-31', 0, '2025-01-03 12:00:00');
  store(3000, '2025-12-31', 1, '2026-02-01 10:00:00');
  // Special, but drawn in May, like the Mega 30 Anos.
  store(3010, '2026-05-24', 1, '2026-05-25 09:00:00');
  // Special and at year-end, but not ending in 0 or 5.
  store(3021, '2026-12-31', 1, '2027-01-03 09:00:00');
  // At year-end and ending in 5, but not special. Corrected last, which must not move the lastmod.
  store(3025, '2027-01-01', 0, '2027-03-01 00:00:00');
  // Postponed into January: it closes the previous year.
  store(3030, '2027-01-02', 1, '2027-01-05 08:00:00');

  const engine = new DrawArchiveEngine();
  const hub = engine.getMegaDaVirada();
  expect(hub.editions.map((item) => [item.edition, item.draw.contestNumber])).toEqual([[2026, 3030], [2025, 3000], [2024, 2810]]);
  expect(hub.lastModified).toBe('2027-01-05T08:00:00.000Z');
  expect(engine.getSitemapData().megaDaViradaLastModified).toBe('2027-01-05T08:00:00.000Z');
  expect([2810, 3000, 3010, 3021, 3025, 3030].map((contest) => engine.getDrawPage(contest)?.megaDaViradaEdition))
    .toEqual([2024, 2025, null, null, null, 2026]);
});
