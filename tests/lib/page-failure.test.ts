import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { getRouter } from '@/src/router';

vi.mock('@/src/lib/page-loaders.server', () => ({
  fetchDashboardData: async () => {
    throw new Error('no such column: number_1');
  },
}));

it('a page whose data cannot be read shows the site\'s own error, in Portuguese', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const router = getRouter();
  router.update({ ...router.options, history: createMemoryHistory({ initialEntries: ['/dashboard'] }) });
  await router.load();
  const html = renderToStaticMarkup(createElement(RouterProvider, { router }));
  expect(html).toContain('Algo deu errado');
  expect(html).toMatch(/<a href="\/dashboard"[^>]*>Tentar novamente/);
  expect(html).not.toContain('Something went wrong');
});
