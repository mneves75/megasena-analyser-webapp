import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fetchApi } from '@/lib/cloudflare/api-transport';

const visitor = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock('@tanstack/react-start/server', () => ({ getRequestHeader: (name: string) => visitor.headers.get(name) ?? undefined }));

const handle = vi.fn();
beforeEach(() => {
  handle.mockReset().mockResolvedValue(new Response('ok'));
  visitor.headers = new Headers();
  Object.assign(env, { DATA: { idFromName: (name: string) => name, get: () => ({ handle }) } });
});
afterEach(() => { vi.useRealTimers(); });

it('charges the read to the address Cloudflare saw, and to no address the visitor claims', async () => {
  visitor.headers = new Headers({ 'x-real-ip': '198.51.100.8', 'x-forwarded-for': '198.51.100.9', cookie: 'session=secret' });
  await fetchApi('/api/numbers', 1000);
  expect(handle.mock.lastCall?.[1]).toEqual({ clientIp: null, secure: true });

  visitor.headers.set('cf-connecting-ip', '203.0.113.7');
  await fetchApi('/api/numbers?n=7', 1000);
  const [request, peer] = handle.mock.lastCall as [Request, unknown];
  expect(peer).toEqual({ clientIp: '203.0.113.7', secure: true });
  expect(new URL(request.url).pathname + new URL(request.url).search).toBe('/api/numbers?n=7');
  expect([...request.headers]).toEqual([]);
});

it('gives up on an API that does not answer in time', async () => {
  vi.useFakeTimers();
  handle.mockReturnValue(new Promise(() => {}));
  const read = expect(fetchApi('/api/dashboard', 8000)).rejects.toThrow('timed out after 8000ms');
  await vi.advanceTimersByTimeAsync(8000);
  await read;
});
