import { createFileRoute } from '@tanstack/react-router';
import { BASE_URL as baseUrl } from '@/lib/constants';

export const Route = createFileRoute('/robots.txt')({
  server: {
    handlers: {
      GET: () =>
        new Response(
          [
            'User-Agent: *',
            'Allow: /',
            'Disallow: /api/',
            '',
            `Sitemap: ${baseUrl}/sitemap.xml`,
            '',
          ].join('\n'),
          {
            headers: {
              'Content-Type': 'text/plain; charset=utf-8',
              'Cache-Control': 'public, max-age=3600',
            },
          }
        ),
    },
  },
});
