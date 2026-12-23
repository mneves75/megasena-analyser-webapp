import { createFileRoute } from '@tanstack/react-router';
import { MAX_CONTEST_NUMBER, parseCanonicalInteger } from '@/lib/api/archive-contract';
import { CONTEST_OG_CACHE_CONTROL, renderContestOgPng } from '@/lib/og/contest-png';
import { loadDrawPage, orWait } from '@/src/lib/archive';

export const Route = createFileRoute('/concurso/$numero/opengraph-image')({
  server: {
    handlers: {
      GET: ({ params }) => orWait(async () => {
        const contest = parseCanonicalInteger(params.numero, 1, MAX_CONTEST_NUMBER);
        const page = contest === null ? null : await loadDrawPage(contest);
        if (!page) {
          return new Response('Not Found', {
            status: 404,
            headers: { 'Cache-Control': 'no-store' },
          });
        }

        const png = await renderContestOgPng({
          contestNumber: page.draw.contestNumber,
          drawDate: page.draw.drawDate,
          numbers: page.draw.numbers,
          prizeSena: page.draw.sena.prize,
          accumulated: page.draw.sena.winners === 0,
          isMegaDaVirada: page.megaDaViradaEdition !== null,
        });

        return new Response(png, {
          status: 200,
          headers: {
            'Content-Type': 'image/png',
            'Cache-Control': CONTEST_OG_CACHE_CONTROL,
          },
        });
      }),
    },
  },
});
