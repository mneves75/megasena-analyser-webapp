import { renderToReadableStream } from 'react-dom/server';
import { getSsrStatus } from '@tanstack/react-router/ssr/server';
import { StartServer, createStartHandler, defineHandlerCallback } from '@tanstack/react-start/server';

/**
 * Renders a page as finished HTML. The router never runs in the browser
 * (`src/client.ts`), so unlike the default handler this one leaves out the
 * hydration scripts and the serialized loader data that would repeat the page.
 */
const renderPage = defineHandlerCallback(async ({ request, router, responseHeaders }) => {
  try {
    const stream = await renderToReadableStream(<StartServer router={router} />, {
      signal: request.signal,
      // One piece: React must not split a long page and move it into place with a script.
      progressiveChunkSize: Number.POSITIVE_INFINITY,
    });
    await stream.allReady;
    return new Response(stream, { status: getSsrStatus(router), headers: responseHeaders });
  } finally {
    router.serverSsr?.cleanup();
  }
});

export default { fetch: createStartHandler(renderPage) };
