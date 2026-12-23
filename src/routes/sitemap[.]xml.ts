import { createFileRoute } from '@tanstack/react-router';
import { ARCHIVE_DRIVEN_PATHS, EDITORIAL_PATHS } from '@/lib/seo/archive-paths';
import { absoluteUrl } from '@/lib/seo/metadata';
import { loadSitemapData, orWait } from '@/src/lib/archive';
import { MEGASENA_CONSTANTS } from '@/lib/constants';

const escapeXml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export async function renderSitemapResponse(): Promise<Response> {
  const { archive, draws, years, megaDaViradaLastModified } = await loadSitemapData();
  const entries: Array<[path: string, lastModified: string | null]> = [
    ...ARCHIVE_DRIVEN_PATHS.map((path): [string, string | null] => [path, archive.lastModified]),
    ...EDITORIAL_PATHS.map((path): [string, string | null] => [path, null]),
    ['/mega-da-virada', megaDaViradaLastModified],
    ...years.map((year): [string, string | null] => [
      `/resultados/${year.year}`,
      year.lastModified,
    ]),
    ...Array.from(
      { length: MEGASENA_CONSTANTS.MAX_NUMBER },
      (_, index): [string, string | null] => [`/numeros/${index + 1}`, archive.lastModified]
    ),
    ...draws.map((draw): [string, string | null] => [
      `/concurso/${draw.contestNumber}`,
      draw.lastModified,
    ]),
  ];

  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries.map(
      ([path, lastModified]) =>
        `<url><loc>${escapeXml(absoluteUrl(path))}</loc>${
          lastModified ? `<lastmod>${lastModified}</lastmod>` : ''
        }</url>`
    ),
    '</urlset>',
    '',
  ].join('\n');

  return new Response(body, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=600',
      'Cloudflare-CDN-Cache-Control': 'max-age=600',
    },
  });
}

export const Route = createFileRoute('/sitemap.xml')({
  server: {
    handlers: {
      GET: () => orWait(renderSitemapResponse),
    },
  },
});
