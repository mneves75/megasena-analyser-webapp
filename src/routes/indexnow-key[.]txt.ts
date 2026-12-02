import { createFileRoute } from '@tanstack/react-router';
import { readIndexNowKey } from '@/lib/seo/indexnow';

export function renderIndexNowKeyResponse(): Response {
  const key = readIndexNowKey();
  if (key === null) {
    return new Response('Not Found', { status: 404 });
  }
  return new Response(key, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}

export const Route = createFileRoute('/indexnow-key.txt')({
  server: {
    handlers: {
      GET: () => renderIndexNowKeyResponse(),
    },
  },
});
