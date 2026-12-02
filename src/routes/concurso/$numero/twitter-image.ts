import { createFileRoute } from '@tanstack/react-router';
import { MAX_CONTEST_NUMBER, parseCanonicalInteger } from '@/lib/api/archive-contract';

export const Route = createFileRoute('/concurso/$numero/twitter-image')({
  server: {
    handlers: {
      GET: ({ params, request }) => {
        const contest = parseCanonicalInteger(params.numero, 1, MAX_CONTEST_NUMBER);
        if (contest === null) {
          return new Response('Not Found', { status: 404 });
        }
        const target = new URL(`/concurso/${contest}/opengraph-image`, request.url);
        return Response.redirect(target.href, 301);
      },
    },
  },
});
