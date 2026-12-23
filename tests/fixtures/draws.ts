import { StatisticsEngine } from '@/lib/analytics/statistics';
import { getDatabase } from '@/lib/db';

// Each draw is "loaded" three days after it happened. Sitemap lastmod must
// follow these load timestamps, not the draw dates. Contest 3002 is also
// corrected later (see CORRECTED_AT), which must move the lastmod of every page
// whose content depends on it.
const CORRECTED_CONTEST = 3002;
// 01:30 UTC on 05-21 is still 22:30 on 05-20 in Brasília: pages must show the
// Brazilian date.
const CORRECTED_AT = '2026-05-21 01:30:00';

function loadedAt(drawDate: string): string {
  const date = new Date(`${drawDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 3);
  return date.toISOString().replace('T', ' ').slice(0, 19);
}

interface SeedDraw {
  contest: number;
  date: string;
  numbers: number[];
  accumulated: 0 | 1;
  special?: 0 | 1;
  sena?: { winners: number; prize: number };
}

// Mega da Virada: 2810 is a listed edition stored without the special flag
// (like every row loaded before v1.16.0); 3000 is recognised from the flag.
// 3005 is flagged too but drawn in May, like the Mega 30 Anos, so it is not an
// edition. Number 18 comes up in both editions and in 3002 and 3006, so it
// stays the single most drawn number.
const draws: SeedDraw[] = [
  {
    contest: 2810,
    date: '2024-12-31',
    numbers: [8, 13, 16, 17, 18, 20],
    accumulated: 0,
    sena: { winners: 8, prize: 79_435_770.67 },
  },
  {
    contest: 3000,
    date: '2025-12-31',
    numbers: [18, 21, 25, 29, 32, 35],
    accumulated: 0,
    special: 1,
    sena: { winners: 6, prize: 181_892_881.09 },
  },
  { contest: 3001, date: '2026-05-02', numbers: [4, 12, 23, 31, 45, 58], accumulated: 0 },
  { contest: 3002, date: '2026-05-04', numbers: [1, 9, 18, 27, 36, 54], accumulated: 1 },
  { contest: 3003, date: '2026-05-06', numbers: [6, 14, 22, 30, 38, 46], accumulated: 0 },
  { contest: 3004, date: '2026-05-08', numbers: [3, 11, 19, 28, 37, 55], accumulated: 1 },
  { contest: 3005, date: '2026-05-10', numbers: [7, 15, 24, 33, 42, 60], accumulated: 0, special: 1 },
  { contest: 3006, date: '2026-05-12', numbers: [2, 10, 18, 26, 34, 52], accumulated: 1 },
];

/** Stores one draw; `columns` sets the rest of its row by column name. */
export function insertDraw(
  contest: number, date: string, numbers: readonly number[], columns: Record<string, string | number | null> = {}
): void {
  const row = {
    contest_number: contest,
    draw_date: date,
    ...Object.fromEntries(numbers.map((number, index) => [`number_${index + 1}`, number])),
    ...columns,
  };
  const names = Object.keys(row);
  getDatabase()
    .prepare(`INSERT INTO draws (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`)
    .run(...Object.values(row));
}

/** Fills an empty, migrated database with the draws above. */
export function seedFixtureDraws(): void {
  for (const draw of draws) {
    insertDraw(draw.contest, draw.date, draw.numbers, {
      prize_sena: draw.sena?.prize ?? 2_000_000,
      winners_sena: draw.sena?.winners ?? (draw.accumulated ? 0 : 1),
      prize_quina: 45_000,
      winners_quina: 80,
      prize_quadra: 900,
      winners_quadra: 6_000,
      total_collection: 40_000_000,
      accumulated: draw.accumulated,
      accumulated_value: draw.accumulated ? 5_000_000 : 0,
      next_estimated_prize: 10_000_000,
      special_draw: draw.special ?? 0,
      created_at: loadedAt(draw.date),
      updated_at: draw.contest === CORRECTED_CONTEST ? CORRECTED_AT : loadedAt(draw.date),
    });
  }

  new StatisticsEngine().updateNumberFrequencies();
}
