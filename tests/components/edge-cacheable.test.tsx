import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EdgeCacheable } from '@/src/components/edge-cacheable';
import { EDGE_CACHE_MARKER } from '@/lib/cloudflare/edge-cache';
import { PageErrorFallback, PageNotFoundFallback } from '@/src/routes/__root';
import { LoadingState } from '@/components/loading-state';

vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

const MARKER_SELECTOR = '[data-edge-cache="complete"]';

describe('EdgeCacheable completeness marker', () => {
  it('serializes to the exact string the edge cache looks for: hidden, empty, no style', () => {
    const html = renderToStaticMarkup(<EdgeCacheable />);
    expect(html).toBe('<div hidden="" data-edge-cache="complete"></div>');
    expect(html.split(EDGE_CACHE_MARKER)).toHaveLength(2);
    expect(html).not.toContain('style=');
  });

  it.each([
    ['src/routes/__root.tsx (error)', () => <PageErrorFallback error={new Error('x')} reset={() => {}} info={{ componentStack: '' }} />],
    ['src/routes/__root.tsx (notFound)', () => <PageNotFoundFallback />],
    ['components/loading-state.tsx', () => <LoadingState title="Carregando" />],
  ])('%s never emits the marker', (_name, element) => {
    const { container } = render(element());
    expect(container.querySelector(MARKER_SELECTOR)).toBeNull();
  });

  // Pages whose marker is unconditional: their loaders throw instead of degrading,
  // so a rendered page always came from data fetched in this request.
  it.each([
    'src/routes/resultados/index.tsx',
    'src/routes/numeros/index.tsx',
    'src/routes/mega-da-virada.tsx',
    'src/routes/concurso/$numero/index.tsx',
    'src/routes/numeros/$numero.tsx',
    'src/routes/resultados/$ano.tsx',
  ])('%s renders the marker once', (file) => {
    expect(readFileSync(file, 'utf8').match(/<EdgeCacheable \/>/g)).toHaveLength(1);
  });

  // Static pages read no data, so the build alone determines their HTML; they must
  // stay fetch-free or the unconditional marker would store a degraded copy.
  it.each([
    'src/routes/about.tsx',
    'src/routes/privacy/index.tsx',
    'src/routes/privacy/direitos.tsx',
    'src/routes/terms.tsx',
  ])('%s renders the marker once and fetches no data', (file) => {
    const source = readFileSync(file, 'utf8');
    expect(source.match(/<EdgeCacheable \/>/g)).toHaveLength(1);
    expect(source).not.toMatch(/fetchApi|fetch\(|await /);
  });

  it('src/routes/dashboard/generator.tsx stays outside the edge cache and renders no marker', () => {
    expect(readFileSync('src/routes/dashboard/generator.tsx', 'utf8')).not.toContain('EdgeCacheable');
  });
});
