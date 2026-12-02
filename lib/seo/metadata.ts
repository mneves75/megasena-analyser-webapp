import { APP_INFO, BASE_URL } from '@/lib/constants';

export function absoluteUrl(path: string): string {
  return path === '/' ? BASE_URL : `${BASE_URL}${path}`;
}

export interface PageMetadataInput {
  /** Site-relative path; becomes the self-referencing canonical and og:url. */
  path: string;
  title: string;
  description: string;
  /**
   * Programmatic pages carry their own distinguishing data in the title, so the
   * brand suffix is dropped to keep them short.
   */
  absoluteTitle?: boolean;
  socialDescription?: string;
  /**
   * Page-specific social images (site-relative paths).
   */
  socialImages?: { openGraph: string; twitter: string; alt: string };
}

export interface RouteHeadResult {
  meta: Array<
    | { title: string }
    | { name: string; content: string }
    | { property: string; content: string }
  >;
  links: Array<{ rel: string; href: string }>;
}

/**
 * Builds TanStack Router `head()` metadata so every indexable page declares its
 * own self-referencing canonical URL, og:url, and explicit social card.
 */
export function buildPageMetadata({
  path,
  title,
  description,
  absoluteTitle = false,
  socialDescription,
  socialImages,
}: PageMetadataInput): RouteHeadResult {
  const url = absoluteUrl(path);
  const fullTitle = absoluteTitle ? title : `${title} | ${APP_INFO.NAME}`;
  const shareDescription = socialDescription ?? description;
  const openGraphImage = absoluteUrl(socialImages?.openGraph ?? '/opengraph-image');
  const twitterImage = absoluteUrl(socialImages?.twitter ?? '/twitter-image');
  const imageAlt = socialImages?.alt ?? `${APP_INFO.NAME}: resultados e estatísticas da Mega-Sena`;

  return {
    meta: [
      { title: fullTitle },
      { name: 'description', content: description },
      { property: 'og:type', content: 'website' },
      { property: 'og:locale', content: 'pt_BR' },
      { property: 'og:site_name', content: APP_INFO.NAME },
      { property: 'og:url', content: url },
      { property: 'og:title', content: fullTitle },
      { property: 'og:description', content: shareDescription },
      { property: 'og:image', content: openGraphImage },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      { property: 'og:image:alt', content: imageAlt },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: fullTitle },
      { name: 'twitter:description', content: shareDescription },
      { name: 'twitter:image', content: twitterImage },
    ],
    links: [{ rel: 'canonical', href: url }],
  };
}
