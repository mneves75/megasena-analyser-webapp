import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PageErrorFallback, PageNotFoundFallback } from '@/src/routes/__root';
import { LoadingState } from '@/components/loading-state';
import { PageTitle } from '@/src/components/archive-ui';

/*
 * One left-aligned error state for every error and not-found file: the page
 * title, one sentence, the actions. Same heading as every page title, no
 * full-screen centring, so the title lines up with the brand and footer.
 */
const read = (file: string): string => readFileSync(path.join(process.cwd(), file), 'utf8');
const files = [
  'src/routes/__root.tsx',
];

const pageTitleClass = (): string => {
  const { container, unmount } = render(<PageTitle>x</PageTitle>);
  const value = container.querySelector('h1')?.className ?? '';
  unmount();
  return value;
};

describe('error state', () => {
  it.each(files)('%s uses the shared ErrorState, left-aligned and not full-screen', (file) => {
    const source = read(file);
    const fallbacks = source.slice(
      source.indexOf('export function PageErrorFallback'),
      source.indexOf('function RootErrorComponent')
    );
    expect(fallbacks).toContain('<ErrorState');
    expect(fallbacks).not.toMatch(/text-center|min-h-screen|mx-auto|<h1/);
  });

  it('root shell loads the stylesheet and primary font preload', () => {
    const source = read('src/routes/__root.tsx');
    expect(source).toContain('globals.css?url');
    expect(source).toContain('/fonts/archivo-latin.woff2');
  });

  it.each([
    ['src/routes/__root#PageErrorFallback', PageErrorFallback],
  ])('%s renders a page title, one sentence and a retry', (_, Component) => {
    const reset = vi.fn();
    render(<Component error={new Error('x')} reset={reset} />);
    expect(screen.getByRole('heading', { level: 1 }).className).toBe(pageTitleClass());
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument();
  });

  it('not-found renders a page title and the way home', () => {
    render(<PageNotFoundFallback />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Página não encontrada');
    expect(screen.getByRole('heading', { level: 1 }).className).toBe(pageTitleClass());
    expect(screen.getByRole('link', { name: 'Voltar ao início' })).toHaveAttribute('href', '/');
  });
});

describe('loading state', () => {
  it('draws a title, the field-of-sixty block and ruled rows, like the pages it stands for', () => {
    const { container } = render(<LoadingState title="Carregando dashboard" />);
    expect(screen.getByRole('status')).toHaveTextContent('Carregando dashboard');
    expect(screen.queryByRole('heading')).toBeNull();
    const field = container.querySelector('[data-loading="field"]');
    expect(field?.children).toHaveLength(60);
    expect(container.querySelectorAll('[data-loading="row"]').length).toBeGreaterThan(0);
  });
});
