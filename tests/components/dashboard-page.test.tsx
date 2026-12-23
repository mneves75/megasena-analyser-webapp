import { expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { pt } from '@/lib/i18n';
import { DashboardPageView } from '@/src/routes/dashboard/index';
import { fetchDashboardData } from '@/src/lib/page-loaders.server';

const DashboardPage = async () => <DashboardPageView {...(await fetchDashboardData())} />;

vi.mock('@/components/seo/page-json-ld', () => ({ PageJsonLd: () => null }));
const api = vi.hoisted(() => ({ fail: false }));

vi.mock('@/lib/cloudflare/api-transport', () => ({
  fetchApi: async () => {
    if (api.fail) throw new Error('API unavailable');
    const ranked = (number: number, frequency: number) => ({ number, frequency, lastDrawnContest: 3000, lastDrawnDate: null });
    return Response.json({
      statistics: {
        totalDraws: 3006,
        lastDrawDate: '2026-05-12',
        lastContestNumber: 3006,
        mostFrequentNumbers: [ranked(10, 356), ranked(53, 356), ranked(5, 340)],
        leastFrequentNumbers: [ranked(26, 250), ranked(21, 260)],
        averagePrizeSena: 12345678.9,
        averagePrizeQuina: 0,
        accumulatedCount: 2104,
        accumulationRate: 70,
      },
      recentDraws: [
        { contestNumber: 3006, drawDate: '2026-05-12', numbers: [4, 15, 23, 42, 51, 60], prizeSena: 0, accumulated: true },
        { contestNumber: 3005, drawDate: '2026-05-09', numbers: [1, 2, 3, 4, 5, 6], prizeSena: 50000000, accumulated: false },
      ],
      hotNumbers: [{ number: 42, recentOccurrences: 4, trend: 'hot', streakIntensity: 2.5 }],
    });
  },
}));

it('marks only a render from data fetched in this request as complete for the edge cache', async () => {
  const fresh = render(await DashboardPage());
  expect(fresh.container.querySelectorAll('[data-edge-cache="complete"]')).toHaveLength(1);
  fresh.unmount();

  // The module-level copy keeps the page available, but it is not this request's data.
  api.fail = true;
  try {
    const stale = render(await DashboardPage());
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(stale.container.querySelector('[data-edge-cache]')).toBeNull();
  } finally {
    api.fail = false;
  }
});

it('shows the latest draw with its six numbers, prize state and contest link', async () => {
  render(await DashboardPage());
  const field = screen.getByRole('list', { name: 'Dezenas sorteadas no concurso 3006' });
  expect(within(field).getAllByRole('link').map((link) => link.getAttribute('href')))
    .toEqual([4, 15, 23, 42, 51, 60].map((number) => `/numeros/${number}`));
  expect(screen.getAllByText('Acumulou').length).toBeGreaterThanOrEqual(1);
  expect(screen.getByRole('link', { name: 'Ganhadores e rateio do concurso 3006' })).toHaveAttribute('href', '/concurso/3006');
});

it.each([
  [pt.dashboard.totalDraws, '3.006'],
  [pt.dashboard.accumulationRate, '2.104 concursos'],
  [pt.dashboard.averagePrizeSena, 'R$ 12.345.678,90'],
])('states the archive fact %s', async (term, value) => {
  render(await DashboardPage());
  expect(screen.getByText(term).parentElement).toHaveTextContent(value);
});

it('ranks ties with a shared position, and the least drawn from the fewest', async () => {
  render(await DashboardPage());
  const rows = (name: string) => within(screen.getByRole('list', { name })).getAllByRole('listitem').map((row) => row.textContent);
  expect(rows(pt.dashboard.mostFrequent)).toEqual(['1º10356 vezes', '1º53356 vezes', '3º05340 vezes']);
  expect(rows(pt.dashboard.leastFrequent)).toEqual(['1º26250 vezes', '2º21260 vezes']);
});

it('lists the recent draws and the hot numbers, with nothing lost on a phone', async () => {
  render(await DashboardPage());
  const recent = within(screen.getByRole('table', { name: pt.dashboard.recentDraws }));
  expect(recent.getByRole('link', { name: '3005' })).toHaveAttribute('href', '/concurso/3005');
  // The lines a phone shows in place of the columns it hides.
  expect(recent.getAllByRole('row').slice(1).map((row) =>
    [...row.querySelectorAll('[class~="sm:hidden"]')].map((line) => line.textContent?.replace(/\s+/g, ' '))
  )).toEqual([['12/05/2026', 'Acumulou'], ['09/05/2026', 'R$ 50.000.000,00']]);

  const hot = within(screen.getByRole('table', { name: pt.dashboard.hotNumbersCaption }));
  expect(hot.getByRole('link', { name: '42' })).toHaveAttribute('href', '/numeros/42');
  expect(hot.getByText('2,5×')).toBeInTheDocument();
});
