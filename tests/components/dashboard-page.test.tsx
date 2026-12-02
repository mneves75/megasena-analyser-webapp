import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { DashboardPageView } from '@/src/routes/dashboard/index';
import { fetchDashboardData } from '@/src/lib/page-loaders.server';

async function DashboardPage() {
  const savedWindow = globalThis.window;
  vi.stubGlobal('window', undefined);
  try {
    return <DashboardPageView {...(await fetchDashboardData())} />;
  } finally {
    vi.stubGlobal('window', savedWindow);
  }
}
import { pt } from '@/lib/i18n';

vi.mock('@/components/seo/page-json-ld', () => ({ PageJsonLd: () => null }));
vi.mock('@/lib/api/forwarded-client-ip', () => ({ forwardedClientIpHeaders: async () => ({}) }));
const api = vi.hoisted(() => ({ fail: false }));

vi.mock('@/lib/api/api-fetch', () => ({
  buildApiUrl: (path: string) => `http://localhost${path}`,
  fetchApi: async () => {
    if (api.fail) throw new Error('API unavailable');
    return Response.json({
      statistics: {
        totalDraws: 3006,
        lastDrawDate: '2026-05-12',
        lastContestNumber: 3006,
        mostFrequentNumbers: [
          { number: 10, frequency: 356, lastDrawnContest: 3000, lastDrawnDate: null },
          { number: 53, frequency: 356, lastDrawnContest: 2990, lastDrawnDate: null },
          { number: 5, frequency: 340, lastDrawnContest: 2980, lastDrawnDate: null },
        ],
        leastFrequentNumbers: [
          { number: 26, frequency: 250, lastDrawnContest: 2900, lastDrawnDate: null },
          { number: 21, frequency: 260, lastDrawnContest: 2800, lastDrawnDate: null },
        ],
        averagePrizeSena: 12345678.9,
        averagePrizeQuina: 0,
        accumulatedCount: 2104,
        accumulationRate: 70,
      },
      recentDraws: [
        {
          contestNumber: 3006,
          drawDate: '2026-05-12',
          numbers: [4, 15, 23, 42, 51, 60],
          prizeSena: 0,
          accumulated: true,
        },
        {
          contestNumber: 3005,
          drawDate: '2026-05-09',
          numbers: [1, 2, 3, 4, 5, 6],
          prizeSena: 50000000,
          accumulated: false,
        },
      ],
      hotNumbers: [{ number: 42, recentOccurrences: 4, trend: 'hot', streakIntensity: 2.5 }],
    });
  },
}));

describe('DashboardPage', () => {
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
      stale.unmount();
    } finally {
      api.fail = false;
    }
  });

  it('keeps a strict heading outline: one h1, then h2 sections, no level skipped', async () => {
    render(await DashboardPage());
    const levels = screen.getAllByRole('heading').map((h) => Number(h.tagName.slice(1)));
    expect(levels.filter((l) => l === 1)).toHaveLength(1);
    expect(levels[0]).toBe(1);
    for (let i = 1; i < levels.length; i += 1) {
      expect(levels[i]! - levels[i - 1]!, `jump before heading #${i}`).toBeLessThanOrEqual(1);
    }
  });

  it('shows the latest draw with its six numbers, prize state and contest link', async () => {
    render(await DashboardPage());
    const field = screen.getByRole('list', { name: 'Dezenas sorteadas no concurso 3006' });
    expect(
      within(field)
        .getAllByRole('link')
        .map((a) => a.getAttribute('href'))
    ).toEqual([
      '/numeros/4',
      '/numeros/15',
      '/numeros/23',
      '/numeros/42',
      '/numeros/51',
      '/numeros/60',
    ]);
    expect(screen.getAllByText('Acumulou').length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByRole('link', { name: 'Ganhadores e rateio do concurso 3006' })
    ).toHaveAttribute('href', '/concurso/3006');
  });

  it('keeps the archive facts: total draws, accumulation rate with count, average prize', async () => {
    render(await DashboardPage());
    expect(screen.getByText(pt.dashboard.totalDraws).parentElement).toHaveTextContent('3.006');
    expect(screen.getByText(pt.dashboard.accumulationRate).parentElement).toHaveTextContent(
      /2\.104 concursos/
    );
    expect(screen.getByText(pt.dashboard.averagePrizeSena).parentElement).toHaveTextContent(
      'R$ 12.345.678,90'
    );
  });

  it('ranks ties with a shared position and links each number', async () => {
    render(await DashboardPage());
    const most = screen.getByRole('list', { name: pt.dashboard.mostFrequent });
    const rows = within(most).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent(/^1º10356 vezes$/);
    expect(rows[1]).toHaveTextContent(/^1º53356 vezes$/);
    expect(rows[2]).toHaveTextContent(/^3º05340 vezes$/);
    expect(within(rows[0]!).getByRole('link')).toHaveAttribute('href', '/numeros/10');

    const least = screen.getByRole('list', { name: pt.dashboard.leastFrequent });
    expect(within(least).getAllByRole('listitem')[0]).toHaveTextContent(/^1º26250 vezes$/);
  });

  it('renders the recent draws table with a paid prize and the hot numbers table', async () => {
    render(await DashboardPage());
    const recent = screen.getByRole('table', { name: pt.dashboard.recentDraws });
    expect(within(recent).getByRole('link', { name: '3005' })).toHaveAttribute(
      'href',
      '/concurso/3005'
    );
    expect(within(recent).getAllByText('R$ 50.000.000,00')[0]).toBeInTheDocument();

    const hot = screen.getByRole('table', { name: pt.dashboard.hotNumbersCaption });
    expect(within(hot).getByRole('link', { name: '42' })).toHaveAttribute('href', '/numeros/42');
    expect(within(hot).getByText('2,5×')).toBeInTheDocument();
  });

  it('stacks each recent draw date and prize in the row on phones, where their columns are hidden', async () => {
    render(await DashboardPage());
    const recent = screen.getByRole('table', { name: pt.dashboard.recentDraws });
    const rows = within(recent).getAllByRole('row').slice(1);
    const lines = rows.map((row) =>
      Array.from(row.querySelectorAll<HTMLElement>('[class~="sm:hidden"]'))
    );
    expect(lines.map((row) => row.map((line) => line.textContent?.replace(/\s+/g, ' ')))).toEqual([
      ['12/05/2026', 'Acumulou'],
      ['09/05/2026', 'R$ 50.000.000,00'],
    ]);
    for (const line of lines.flat()) {
      expect(line.className).toMatch(/\bblock\b/);
      expect(line.className).toContain('text-muted-foreground');
    }
    expect(lines[0]?.[0]?.closest('th')).not.toBeNull();
  });

  it('does not repeat the navigation: the header and footer carry the tool links', async () => {
    render(await DashboardPage());
    expect(screen.queryByRole('heading', { name: 'Ferramentas' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Estatísticas' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Gerador de apostas' })).toBeNull();
  });
});

describe('DashboardPage latest draw', () => {
  it('sets "Concurso N" as a section heading, not at page-title size', async () => {
    render(await DashboardPage());
    const heading = screen.getByRole('heading', { level: 2, name: 'Concurso 3006' });
    const section = screen.getByRole('heading', { level: 2, name: pt.dashboard.archiveTitle });
    expect(heading.className).toBe(section.className);
  });
});

describe('DashboardPage opening', () => {
  it('keeps the latest draw next to the header, inside one opening block', async () => {
    const { container } = render(await DashboardPage());
    const header = container.querySelector('header') as HTMLElement;
    expect(header.parentElement?.className).toBe('space-y-8');
    expect(header.nextElementSibling).toContainElement(
      screen.getByRole('heading', { level: 2, name: 'Concurso 3006' })
    );
  });
});

describe('DashboardPage source', () => {
  it('states the source once, in the page header', async () => {
    const { container } = render(await DashboardPage());
    expect(container.textContent?.match(/Fonte: CAIXA/g)).toHaveLength(1);
    expect(container.querySelector('header')).toHaveTextContent(/Fonte: CAIXA/);
  });
});

describe('DashboardPage rankings', () => {
  it('draws each ranked row against the most drawn number, the least drawn by frequency', async () => {
    render(await DashboardPage());
    const widths = (name: string): (string | null | undefined)[] =>
      Array.from(screen.getByRole('list', { name }).querySelectorAll('svg')).map((svg) =>
        svg.querySelectorAll('rect')[1]?.getAttribute('width')
      );
    expect(widths(pt.dashboard.mostFrequent)).toEqual(['100', '100', String((340 / 356) * 100)]);
    expect(widths(pt.dashboard.leastFrequent)).toEqual([
      String((250 / 356) * 100),
      String((260 / 356) * 100),
    ]);
  });

  it('right-aligns the hot numbers measures', async () => {
    render(await DashboardPage());
    const hot = screen.getByRole('table', { name: pt.dashboard.hotNumbersCaption });
    const cells = within(within(hot).getAllByRole('row')[1]!).getAllByRole('cell');
    expect(cells.every((cell) => cell.className.includes('text-right'))).toBe(true);
  });
});
