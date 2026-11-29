import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDrawsVersionIsolateCache, withDrawsEdgeCache, type EdgeCache } from '@/lib/cloudflare/edge-cache';
import { APP_INFO } from '@/lib/constants';

// Requirement (AGENTS.md): stored HTML is keyed by the draws revision the page was
// rendered from. A MISS must store under the version the Durable Object reports
// *now*, never under a cached high-water mark the DO no longer reports.

const UA = 'Mozilla/5.0 Chrome/140.0';
const NONCE = 'c3RhdGljLW5vbmNlLTE2Yg==';
const HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'Content-Security-Policy': `script-src 'nonce-${NONCE}'`,
};

class MemoryCache implements EdgeCache {
  readonly entries = new Map<string, Response>();
  async match(request: Request) { return this.entries.get(request.url)?.clone(); }
  async put(request: Request, response: Response) { this.entries.set(request.url, response); }
}

describe('MISS key equals the authoritative drawsVersion', () => {
  beforeEach(() => resetDrawsVersionIsolateCache());

  it('stores under the DO revision after it moves backwards (restore of the DO)', async () => {
    let clock = 10_000_000;
    const cache = new MemoryCache();
    const pending: Promise<unknown>[] = [];
    const state = { version: '1.23.0:10', body: 'rev10' };
    const deps = {
      cache,
      buildVersion: APP_INFO.VERSION,
      drawsVersion: vi.fn(async () => state.version),
      waitUntil: (p: Promise<unknown>) => { pending.push(p); },
      drawsVersionCache: { freshTtlMs: 30_000, maxStaleMs: 120_000, now: () => clock },
    };
    const flush = () => Promise.all(pending.splice(0));
    const render = vi.fn(async () => new Response(
      `<html><script nonce="${NONCE}"></script><p>${state.body}</p><span data-edge-cache="complete"></span></html>`,
      { headers: HEADERS },
    ));
    const req = (p: string) => new Request(`https://example.com${p}`, { headers: { 'User-Agent': UA } });

    await withDrawsEdgeCache(req('/concurso/3000'), render, deps);
    await flush();

    // Point-in-time restore: the DO now reports a lower revision with different data.
    state.version = '1.23.0:7';
    state.body = 'rev7';
    clock += 200_000; // past maxStaleMs: pointer expired, authoritative RPC required

    await withDrawsEdgeCache(req('/concurso/3001'), render, deps);
    await flush();

    const keys = [...cache.entries.keys()].filter(k => k.includes('/concurso/3001'));
    expect(keys).toHaveLength(1);
    expect(keys[0]).toContain('1.23.0%3A7');
  });

  it('does not stay pinned to an expired high-water mark (one DO RPC per request forever)', async () => {
    let clock = 20_000_000;
    const cache = new MemoryCache();
    const pending: Promise<unknown>[] = [];
    const state = { version: '1.23.0:10' };
    const deps = {
      cache,
      buildVersion: APP_INFO.VERSION,
      drawsVersion: vi.fn(async () => state.version),
      waitUntil: (p: Promise<unknown>) => { pending.push(p); },
      drawsVersionCache: { freshTtlMs: 30_000, maxStaleMs: 120_000, now: () => clock },
    };
    const flush = () => Promise.all(pending.splice(0));
    const render = vi.fn(async () => new Response(
      `<html><script nonce="${NONCE}"></script><span data-edge-cache="complete"></span></html>`,
      { headers: HEADERS },
    ));
    const req = () => new Request('https://example.com/concurso/3000', { headers: { 'User-Agent': UA } });

    await withDrawsEdgeCache(req(), render, deps);
    await flush();
    state.version = '1.23.0:7';
    clock += 200_000;
    await withDrawsEdgeCache(req(), render, deps);
    await flush();
    const callsAfterRestore = deps.drawsVersion.mock.calls.length;

    // Within the fresh window after a fresh authoritative read, no further RPC is expected.
    clock += 1_000;
    await withDrawsEdgeCache(req(), render, deps);
    await flush();
    expect(deps.drawsVersion.mock.calls.length).toBe(callsAfterRestore);
  });
});
