import { buildRobotsTxt } from '../../lib/seo/robots';

const app = {
  fetch(request: Request, _options?: unknown): Response {
    const pathname = new URL(request.url).pathname;
    if (pathname === '/robots.txt') {
      return new Response(buildRobotsTxt(), {
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
    return new Response('<!doctype html><title>Worker boundary fixture</title>', {
      status: pathname === '/missing' ? 404 : 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy': "default-src 'self'",
      },
    });
  },
};

export default app;
