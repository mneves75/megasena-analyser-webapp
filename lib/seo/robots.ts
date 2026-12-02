import { BASE_URL } from '@/lib/constants';

export function buildRobotsTxt(): string {
  return [
    'User-Agent: *',
    'Allow: /',
    'Disallow: /api/',
    '',
    `Sitemap: ${BASE_URL}/sitemap.xml`,
    '',
  ].join('\n');
}
