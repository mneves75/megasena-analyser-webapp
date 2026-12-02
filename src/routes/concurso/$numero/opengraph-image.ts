import { createFileRoute } from '@tanstack/react-router';
import { MAX_CONTEST_NUMBER, parseCanonicalInteger } from '@/lib/api/archive-contract';
import { loadDrawPage } from '@/src/lib/archive';

// Temporary stub PNG until Track 1-BE merges lib/og/contest-png.ts in Step 4 integration.
export const Route = createFileRoute('/concurso/$numero/opengraph-image')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const contest = parseCanonicalInteger(params.numero, 1, MAX_CONTEST_NUMBER);
        const page = contest === null ? null : await loadDrawPage(contest);
        if (!page) {
          return new Response('Not Found', { status: 404 });
        }
        return Response.json(
          { contestNumber: page.draw.contestNumber, pendingOgPng: true },
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'no-store',
            },
          }
        );
      },
    },
  },
});
