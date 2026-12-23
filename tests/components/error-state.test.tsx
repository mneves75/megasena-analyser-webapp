import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PageErrorFallback, PageNotFoundFallback } from '@/src/routes/__root';
import { PageTitle } from '@/src/components/archive-ui';

/** The same heading as every page title, so it lines up with the brand and footer. */
const pageTitleClass = (): string => {
  const { container, unmount } = render(<PageTitle>x</PageTitle>);
  const value = container.querySelector('h1')?.className ?? '';
  unmount();
  return value;
};

describe('error state', () => {
  it('an error page offers the same address again and the way home', () => {
    render(<PageErrorFallback error={new Error('x')} address="/resultados/2026" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Algo deu errado' }).className).toBe(pageTitleClass());
    expect(screen.getByRole('link', { name: 'Tentar novamente' })).toHaveAttribute(
      'href',
      '/resultados/2026'
    );
    expect(screen.getByRole('link', { name: 'Voltar ao início' })).toHaveAttribute('href', '/');
  });

  it('not-found renders a page title and the way home', () => {
    render(<PageNotFoundFallback />);
    const title = screen.getByRole('heading', { level: 1, name: 'Página não encontrada' });
    expect(title.className).toBe(pageTitleClass());
    expect(screen.getByRole('link', { name: 'Voltar ao início' })).toHaveAttribute('href', '/');
  });
});
