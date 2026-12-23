// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CAIXA_DEFAULT_MAX_RETRY_DELAY_MS, CAIXA_MAX_BODY_BYTES, CaixaAPIClient } from '@/lib/api/caixa-client';

/*
 * The request side of the client. tests/lib/draw-ingestion.test.ts pins what each
 * payload shape stores, and tests/properties/past-bugs.property.test.ts that a
 * malformed field is refused.
 */
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const PAYLOAD = { numero: 7, dataApuracao: '01/10/2026', listaDezenas: ['01', '02', '03', '04', '05', '06'] };

/** Answers each request in turn; the last answer repeats. */
function answer(...responses: Array<() => Response>) {
  const fetch = vi.fn(async (_url: string, _options?: RequestInit) => responses[Math.min(fetch.mock.calls.length, responses.length) - 1]!());
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

/** A client that does not wait between attempts, and the waits it asked for. */
function impatient(options?: ConstructorParameters<typeof CaixaAPIClient>[0]) {
  const client = new CaixaAPIClient(options);
  const delay = vi.spyOn(client as unknown as { delay: (ms: number) => Promise<void> }, 'delay').mockResolvedValue();
  return { client, delay };
}

it('fetches official results from the endpoint published by the CAIXA portal', async () => {
  const fetch = answer(() => Response.json(PAYLOAD));
  await expect(new CaixaAPIClient().fetchDraw(7)).resolves.toMatchObject({ contest: 7 });
  expect(fetch.mock.calls.map(([url]) => url)).toEqual(['https://servicebus3.caixa.gov.br/portaldeloterias/api/megasena/7']);
});

it('refuses redirects so the request cannot be steered to another host', async () => {
  const fetch = answer(() => new Response(null, { status: 302, headers: { Location: 'https://attacker.example/megasena/7' } }));
  await expect(new CaixaAPIClient().fetchDraw(7)).rejects.toThrow('HTTP 302');
  // workerd rejects `redirect: 'error'`; `manual` returns the 3xx without following it.
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0]?.[1]).toMatchObject({ redirect: 'manual' });
});

it.each([
  ['a declared Content-Length', () => new Response('{}', { headers: { 'Content-Length': String(CAIXA_MAX_BODY_BYTES + 1) } })],
  ['a streamed body without length', () => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(CAIXA_MAX_BODY_BYTES));
      controller.enqueue(new Uint8Array(1));
      controller.close();
    },
  }))],
])('rejects a body over the byte cap from %s', async (_label, response) => {
  answer(response);
  await expect(new CaixaAPIClient({ maxRetries: 1 }).fetchDraw(7)).rejects.toThrow(`Response body exceeds ${CAIXA_MAX_BODY_BYTES} bytes`);
});

it('keeps the request deadline active while a response body is stalled', async () => {
  vi.stubGlobal('fetch', async (_url: string, { signal }: RequestInit) => new Response(new ReadableStream({
    start(controller) {
      signal?.addEventListener('abort', () => controller.error(new DOMException('Aborted', 'AbortError')), { once: true });
    },
  })));
  await expect(new CaixaAPIClient({ timeoutMs: 25, maxRetries: 1 }).fetchDraw(1)).rejects.toThrow('Request timeout after 25ms');
}, 1000);

it('preserves the normalized special draw through an ETag 304 response', async () => {
  const fetch = answer(
    () => Response.json({ ...PAYLOAD, indicadorConcursoEspecial: 2 }, { headers: { ETag: 'special-draw' } }),
    () => new Response(null, { status: 304 }),
  );
  const client = new CaixaAPIClient();
  const first = await client.fetchDraw(7);
  expect(first.specialDraw).toBe(true);
  expect(await client.fetchDraw(7)).toEqual(first);
  expect(fetch.mock.calls[1]?.[1]?.headers).toMatchObject({ 'If-None-Match': 'special-draw' });
});

describe('retries', () => {
  it.each([
    ['a server error, with a backoff', { status: 500 }, expect.any(Number)],
    ['an overload, after the wait it asks for', { status: 503, headers: { 'Retry-After': '2' } }, 2000],
    // Past 2^31-1 ms setTimeout would fire at once.
    ['an enormous wait, cut to the ceiling', { status: 503, headers: { 'Retry-After': '99999999' } }, CAIXA_DEFAULT_MAX_RETRY_DELAY_MS],
  ])('%s', async (_name, failure, wait) => {
    const fetch = answer(() => new Response(null, failure), () => Response.json(PAYLOAD));
    const { client, delay } = impatient();
    await expect(client.fetchDraw(7)).resolves.toMatchObject({ contest: 7 });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(delay.mock.calls).toEqual([[wait]]);
  });

  it.each([
    ['a missing contest', () => new Response(null, { status: 404 }), /HTTP 404/],
    ['another contest', () => Response.json({ ...PAYLOAD, numero: 1 }), /solicitado.*7.*recebido.*1/i],
    ['a malformed draw', () => Response.json({ ...PAYLOAD, listaDezenas: ['01'] }), /listaDezenas/],
  ])('never %s, which would answer the same again', async (_name, response, message) => {
    const fetch = answer(response);
    const { client, delay } = impatient();
    await expect(client.fetchDraw(7)).rejects.toThrow(message);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(delay).not.toHaveBeenCalled();
  });
});

it('fails full-range ingestion when any contest cannot be fetched', async () => {
  answer(() => Response.json({ ...PAYLOAD, numero: 1 }), () => new Response(null, { status: 404 }));
  await expect(impatient().client.fetchAllDraws(1, 2)).rejects.toThrow(/complete draw range/);
});
