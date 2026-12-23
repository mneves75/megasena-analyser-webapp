import { build } from 'esbuild';
import { deepStrictEqual } from 'node:assert';
import path from 'node:path';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const bundle = await build({ entryPoints: ['tests/cloudflare/transport-entry.ts'], bundle: true,
  write: false, format: 'esm', platform: 'neutral', external: ['cloudflare:workers', 'node:*'],
  alias: { '@tanstack/react-start/server': path.resolve('tests/cloudflare/transport-entry.ts') } });
const runtime = new Miniflare(convertV4MiniflareOptions({
  modules: true, script: bundle.outputFiles[0]!.text, compatibilityDate: '2026-10-02',
  compatibilityFlags: ['nodejs_compat'], durableObjects: { DATA: { className: 'TransportData', useSQLite: true } },
}));
try {
  const response = await runtime.dispatchFetch('https://example.com/');
  const body = await response.text();
  console.log(body);
  deepStrictEqual(JSON.parse(body), {
    reads: [
      { peer: { clientIp: null, secure: true }, path: '/api/health' },
      { peer: { clientIp: '192.0.2.1', secure: true }, path: '/api/health' },
    ],
    timeout: 'Request timed out after 20ms',
  });
} finally { await runtime.dispose(); }
