import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { HomePageView } from '@/src/routes/index';
import { fetchHomeSnapshot } from '@/src/lib/page-loaders.server';

const HomePage = async () => <HomePageView {...(await fetchHomeSnapshot())} />;

vi.mock('@/components/seo/page-json-ld', () => ({ PageJsonLd: () => null }));
const fetchApi = vi.fn();
vi.mock('@/lib/cloudflare/api-transport', () => ({ fetchApi: (...args: unknown[]) => fetchApi(...args) }));

const TITLE = 'Resultados e estatísticas da Mega-Sena desde\u00a01996';

beforeEach(() => {
  fetchApi.mockReset();
  fetchApi.mockResolvedValue(Response.json({
    statistics: { lastContestNumber: 3006 },
    recentDraws: [{ contestNumber: 3006, drawDate: '2026-05-12', numbers: [4, 15, 23, 42, 51, 60], prizeSena: 0, accumulated: true }],
  }));
});

it('opens on the latest draw: title, facts, field of sixty and actions, read in that order', async () => {
  const { container } = render(await HomePage());
  const hero = within(container.querySelector('header')!);
  const order = [
    hero.getByRole('heading', { level: 1, name: TITLE }),
    hero.getByText('Concurso 3006, sorteado em 12/05/2026'),
    hero.getByRole('list', { name: 'Dezenas sorteadas no concurso 3006' }),
    hero.getByRole('link', { name: 'Acessar Dashboard' }),
  ];
  for (const [index, element] of order.slice(1).entries()) {
    expect(order[index]!.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
  expect(hero.getByText('Acumulou')).toBeInTheDocument();
  expect(hero.getByRole('link', { name: /concurso 3006/ })).toHaveAttribute('href', '/concurso/3006');
  expect(hero.getByRole('link', { name: 'Acessar Dashboard' })).toHaveAttribute('href', '/dashboard');
  expect(hero.getByRole('link', { name: 'Gerar apostas' })).toHaveAttribute('href', '/dashboard/generator');
});

it.each([
  ['the API is unreachable', () => fetchApi.mockRejectedValue(new Error('offline'))],
  ['the API answers an error', () => fetchApi.mockResolvedValue(new Response('down', { status: 503 }))],
  ['the API answers without a draw', () => fetchApi.mockResolvedValue(Response.json({ statistics: {}, recentDraws: [] }))],
])('keeps the title and the actions when %s, and the edge must not store that page', async (_case, fail) => {
  fail();
  const { container } = render(await HomePage());
  expect(screen.getByRole('heading', { level: 1, name: TITLE })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Acessar Dashboard' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Resultados' })).toHaveAttribute('href', '/resultados');
  expect(container.querySelector('[data-edge-cache]')).toBeNull();
});
