import { expect, it } from 'vitest';
import { isScannerProbePath } from '@/lib/security/scanner-guard';
import { checkProperty, integer, pick } from './check-property';

const probes = [
  '/wp-login.php', '/wp-admin', '/wp-content', '/wp-includes', '/xmlrpc.php',
  '/.env', '/.git', '/phpmyadmin', '/cgi-bin', '/config.php', '/vendor/phpunit',
];

const applicationRoots = [
  '/dashboard', '/resultados', '/concurso', '/numeros', '/mega-da-virada', '/about',
  '/privacy', '/terms', '/api', '/_serverFn', '/assets', '/fonts', '/.well-known',
];

it('separates root scanner probes from public routes and opaque framework paths', () =>
  checkProperty({
    seed: 0x5ca22,
    generate: random => ({ probe: pick(random, probes), app: pick(random, applicationRoots),
      id: integer(random, 0, 9_999), uppercase: random() < 0.5, encoded: random() < 0.5 }),
    shrink: value => [{ ...value, id: 0 }, { ...value, encoded: false }, { ...value, uppercase: false }],
    check: ({ probe, app, id, uppercase, encoded }) => {
      const fullPath = `${uppercase ? probe.toUpperCase() : probe}/${id}`;
      const path = encoded ? fullPath.replace(/[a-z.]/i, char => `%${char.charCodeAt(0).toString(16)}`) : fullPath;
      expect(isScannerProbePath(path)).toBe(true);
      expect(isScannerProbePath(`${app}/${id}${path}`)).toBe(false);
      expect(isScannerProbePath(`/unlisted-${id}/config.php`)).toBe(true);
      expect(isScannerProbePath(`/unlisted-${id}/config.php-note`)).toBe(false);
    },
  }));

it.each([
  '/', '/dashboard/statistics', '/resultados/2026', '/concurso/1/opengraph-image', '/numeros/60',
  '/mega-da-virada', '/about', '/privacy/direitos', '/terms', '/api/health',
  '/_serverFn/abc', '/assets/main.js', '/fonts/type.woff2', '/robots.txt', '/sitemap.xml', '/llms.txt',
  '/indexnow-key.txt', '/manifest.json', '/.well-known/security.txt', '/opengraph-image',
  '/twitter-image', '/icon', '/icon.png', '/icon-192.png', '/apple-icon.png', '/wp-not-a-probe',
])('allows legitimate and unrelated paths %s', path => {
  expect(isScannerProbePath(path)).toBe(false);
});

it('handles malformed escapes without throwing or hiding obvious prefixes', () => {
  expect(isScannerProbePath('/.git/%ZZ')).toBe(true);
  expect(isScannerProbePath('/api/%ZZ')).toBe(false);
});
