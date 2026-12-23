import { expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MegaDaViradaPageView } from '@/src/routes/mega-da-virada';
import { DrawResultPageView } from '@/src/routes/concurso/$numero/index';

vi.mock('@/components/seo/page-json-ld', () => ({ PageJsonLd: () => null }));

const record = (contestNumber: number, drawDate: string, winners: number, prize: number, numbers = [2, 10, 18, 26, 34, 52]) => ({
  contestNumber,
  drawDate,
  numbers,
  sena: { winners, prize },
  quina: { winners: 3, prize: 50_000 },
  quadra: { winners: 0, prize: 0 },
  accumulated: winners === 0,
  accumulatedValue: null,
  nextEstimatedPrize: null,
  totalCollection: null,
});

const megaDaVirada = () => (
  <MegaDaViradaPageView
    lastModified="2026-01-01T00:00:00.000Z"
    editions={[
      { edition: 2025, draw: record(2955, '2025-12-31', 6, 181_887_550.23) },
      { edition: 2024, draw: record(2810, '2024-12-31', 1, 600_000_000, [1, 3, 10, 18, 21, 22]) },
      { edition: 2009, draw: record(1140, '2009-12-31', 0, 0, [18, 40, 41, 43, 44, 45]) },
    ]}
  />
);

const contest = () => (
  <DrawResultPageView
    page={{
      draw: record(3005, '2026-05-09', 0, 0),
      lastModified: '2026-05-10T00:00:00.000Z',
      previous: null,
      next: null,
      megaDaViradaEdition: null,
      numberHistory: [2, 10, 18, 26, 34, 52].map((number, index) => ({
        number,
        timesDrawn: 300,
        previous: index === 0 ? null : { contestNumber: 3000, drawDate: '2026-04-25', drawsBetween: 4 },
      })),
      sumContext: { earlierDraws: 3004, lowerSum: 1500 },
    }}
  />
);

/*
 * A table that hides a column below `sm` stacks that value in a cell that
 * stays, as a line shown only on phones, so a phone loses nothing.
 */
it.each([
  ['Resultados de todas as edições da Mega da Virada', megaDaVirada, [
    ['31/12/2025', '6 apostas ganhadoras: R$ 181.887.550,23 cada'],
    ['31/12/2024', '1 aposta ganhadora: R$ 600.000.000,00'],
    ['31/12/2009', 'Nenhuma aposta ganhadora'],
  ]],
  ['Premiação do concurso 3005', contest, [['6 acertos'], ['5 acertos'], ['4 acertos']]],
  ['Histórico das dezenas até o concurso 3005', contest, [[], ...Array.from({ length: 5 }, () => ['25/04/2026'])]],
])('%s: a phone reads the values of the hidden columns', (name, page, lines) => {
  render(page());
  const rows = within(screen.getByRole('table', { name })).getAllByRole('row').slice(1);
  expect(rows.map((row) =>
    [...row.querySelectorAll('[class~="sm:hidden"]')].map((line) => (line.textContent ?? '').replace(/\s+/g, ' ').trim())
  )).toEqual(lines);
});

it('the Mega da Virada page names its two most repeated counts, most drawn first', () => {
  const { container } = render(megaDaVirada());
  expect(container).toHaveTextContent('A dezena 18 saiu 3 vezes; a dezena 10 saiu 2 vezes.');
});
