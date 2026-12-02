import { describe, expect, it } from 'vitest';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { BASE_URL } from '@/lib/constants';

/**
 * The archive and programmatic pages are the app's acquisition surface, and a
 * page that canonicalizes or shares to the wrong URL loses the ranking of every
 * URL below it. These assertions used to live only in the Playwright suite,
 * which no PR job runs.
 */
type HeadMetaEntry = {
  title?: string;
  name?: string;
  property?: string;
  content?: string;
};

type HeadOutput = {
  meta: HeadMetaEntry[];
  links: Array<{ rel: string; href: string }>;
};

const findCanonical = (head: HeadOutput) =>
  head.links.find((link) => link.rel === 'canonical')?.href;

const findMeta = (head: HeadOutput, key: string) =>
  head.meta.find((entry) => entry.property === key || entry.name === key)?.content;

const findTitle = (head: HeadOutput) =>
  head.meta.find((entry) => typeof entry.title === 'string')?.title;

describe('buildPageMetadata', () => {
  it('points the canonical and og:url at the page itself', () => {
    const head = buildPageMetadata({
      path: '/concurso/3006',
      title: 'Resultado do concurso 3006',
      description: 'Dezenas sorteadas no concurso 3006.',
    }) as HeadOutput;

    expect(findCanonical(head)).toBe(`${BASE_URL}/concurso/3006`);
    expect(findMeta(head, 'og:url')).toBe(`${BASE_URL}/concurso/3006`);
  });

  it('canonicalizes the home page without a trailing slash', () => {
    const head = buildPageMetadata({
      path: '/',
      title: 'Mega-Sena Analyzer',
      description: 'Estatísticas da Mega-Sena.',
    }) as HeadOutput;

    expect(findCanonical(head)).toBe(BASE_URL);
    expect(findMeta(head, 'og:url')).toBe(BASE_URL);
  });

  it('always declares an explicit social image instead of inheriting a generic one', () => {
    const head = buildPageMetadata({
      path: '/numeros/7',
      title: 'Número 7',
      description: 'Frequência e atraso do número 7.',
    }) as HeadOutput;

    expect(findMeta(head, 'og:image')).toBe(`${BASE_URL}/opengraph-image`);
    expect(findMeta(head, 'og:image:width')).toBe('1200');
    expect(findMeta(head, 'og:image:height')).toBe('630');
    expect(findMeta(head, 'twitter:image')).toBe(`${BASE_URL}/twitter-image`);
  });

  it('keeps a page-specific social card and its alt text', () => {
    const head = buildPageMetadata({
      path: '/concurso/3006',
      title: 'Resultado do concurso 3006',
      description: 'Dezenas sorteadas no concurso 3006.',
      socialImages: {
        openGraph: '/concurso/3006/opengraph-image',
        twitter: '/concurso/3006/twitter-image',
        alt: 'Concurso 3006',
      },
    }) as HeadOutput;

    expect(findMeta(head, 'og:image')).toBe(`${BASE_URL}/concurso/3006/opengraph-image`);
    expect(findMeta(head, 'og:image:alt')).toBe('Concurso 3006');
    expect(findMeta(head, 'twitter:image')).toBe(`${BASE_URL}/concurso/3006/twitter-image`);
  });

  it('drops the brand suffix only when the page title already carries its data', () => {
    const templated = buildPageMetadata({
      path: '/about',
      title: 'Sobre',
      description: 'Sobre o projeto.',
    }) as HeadOutput;
    const absolute = buildPageMetadata({
      path: '/concurso/3006',
      title: 'Resultado do concurso 3006',
      description: 'Dezenas sorteadas no concurso 3006.',
      absoluteTitle: true,
    }) as HeadOutput;

    expect(findTitle(templated)).toMatch(/^Sobre \| /);
    expect(findMeta(templated, 'og:title')).toMatch(/ \| /);
    expect(findTitle(absolute)).toBe('Resultado do concurso 3006');
    expect(findMeta(absolute, 'og:title')).toBe('Resultado do concurso 3006');
  });
});
