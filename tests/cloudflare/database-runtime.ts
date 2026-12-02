import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { Database } from 'bun:sqlite';
import { withDatabaseTransaction } from '../../lib/db-transaction';

const localDatabase = new Database(':memory:');
try {
  localDatabase.exec('CREATE TABLE test_transactions (id INTEGER PRIMARY KEY)');
  withDatabaseTransaction(localDatabase, () => localDatabase.prepare('INSERT INTO test_transactions VALUES (1)').run());
  if ((localDatabase.prepare('SELECT COUNT(*) AS count FROM test_transactions').get() as { count: number }).count !== 1) throw new Error('Native Bun transaction callback did not execute.');
  try {
    withDatabaseTransaction(localDatabase, () => {
      withDatabaseTransaction(localDatabase, () => localDatabase.prepare('INSERT INTO test_transactions VALUES (2)').run());
      throw new Error('outer failure');
    });
  } catch { /* Expected outer failure. */ }
  if ((localDatabase.prepare('SELECT COUNT(*) AS count FROM test_transactions').get() as { count: number }).count !== 1) throw new Error('Native Bun nested transaction rollback failed.');
} finally { localDatabase.close(); }

const directory = path.resolve('.scratch/cloudflare-database');
await mkdir(directory, { recursive: true });
const bundle = await build({
  entryPoints: ['tests/cloudflare/database-runtime-entry.ts'],
  bundle: true, write: false, format: 'esm', platform: 'neutral',
  external: ['cloudflare:workers', 'node:*'],
  alias: { '@/lib/db': path.resolve('lib/cloudflare/database.ts') },
  plugins: [{
    name: 'seed-import-probe',
    setup(builder) {
      builder.onResolve({ filter: /db\/seed\/draws\.json$/ }, args => {
        if (args.importer === path.resolve('cloudflare/data-object.ts')) {
          return { path: path.resolve(args.resolveDir, args.path), namespace: 'seed-import-probe' };
        }
        return undefined;
      });
      builder.onLoad({ filter: /.*/, namespace: 'seed-import-probe' }, args => ({
        contents: `Reflect.set(globalThis, Symbol.for('megasena.seed-import-test'), true);
          export { default } from ${JSON.stringify(args.path)};`,
        resolveDir: path.dirname(args.path),
      }));
    },
  }, {
    name: 'sql-migrations',
    setup(builder) {
      builder.onResolve({ filter: /(?:^|\/)db(?:\.ts)?$/ }, args => {
        const resolved = args.path.startsWith('@/') ? path.resolve(args.path.slice(2)) : path.resolve(args.resolveDir, args.path);
        if (resolved.replace(/\.ts$/, '') === path.resolve('lib/db')) return { path: path.resolve('lib/cloudflare/database.ts') };
        return undefined;
      });
      builder.onResolve({ filter: /\.sql\?raw$/ }, args => ({ path: path.resolve(args.resolveDir, args.path.replace('?raw', '')), namespace: 'sql' }));
      builder.onLoad({ filter: /.*/, namespace: 'sql' }, async args => ({ contents: await (await import('node:fs/promises')).readFile(args.path, 'utf8'), loader: 'text' }));
    },
  }],
});
const runtime = new Miniflare(convertV4MiniflareOptions({
  workers: [{
    name: 'database-test', modules: true, script: bundle.outputFiles[0]!.text,
    compatibilityDate: '2026-10-02', compatibilityFlags: ['nodejs_compat'],
    durableObjects: { DATA: { className: 'TestData', useSQLite: true }, SEEDED: { className: 'TestSeededData', useSQLite: true }, PRELOADED: { className: 'TestPreloadedData', useSQLite: true }, VERSIONED: { className: 'TestVersionedData', useSQLite: true }, RETRY: { className: 'TestRetryData', useSQLite: true }, RETENTION: { className: 'TestConfiguredRetention', useSQLite: true }, RETENTION_INDEX: { className: 'TestRetentionIndex', useSQLite: true }, DISABLED_RETENTION: { className: 'TestDisabledRetention', useSQLite: true } },
    bindings: { ENVIRONMENT: 'development', BOOTSTRAP_PUBLIC_SEED: '1' },
    outboundService: async () => new Response('CAIXA failure control', { status: 400 }),
  }],
}));
try {
  // The local workerd clock advances during compute. Time only the renderer
  // so Miniflare dispatch and test-runner scheduling stay outside the sample.
  const batchSize = 5;
  const samples: number[] = [];
  for (let batch = 0; batch < 13; batch++) {
    const result = await runtime.dispatchFetch(`https://example.com/benchmark-png?contest=${batch * batchSize + 1}&count=${batchSize}`);
    const sample = await result.json();
    if (!result.ok || !Array.isArray(sample) || sample.length !== batchSize ||
        !sample.every(value => Number.isFinite(value) && value >= 0)) {
      throw new Error('workerd PNG benchmark response');
    }
    if (batch > 1) samples.push(...sample);
  }
  samples.sort((a, b) => a - b);
  const medianMs = samples[Math.floor(samples.length / 2)]!;
  const p95Ms = samples[Math.ceil(samples.length * 0.95) - 1]!;
  const maxMs = samples.at(-1)!;
  if (maxMs === 0) throw new Error('workerd PNG benchmark clock did not advance');
  console.log(JSON.stringify({ workerdContestPng: { samples: samples.length, medianMs, p95Ms, maxMs } }));

  const response = await runtime.dispatchFetch('https://example.com/verify');
  const evidence = await response.text();
  await (await import('node:fs/promises')).writeFile(path.join(directory, 'runtime-result.json'), evidence);
  console.log(evidence);
  if (!response.ok) throw new Error(`workerd database verification failed: HTTP ${response.status}`);

  if (medianMs >= 10) throw new Error(`workerd PNG median exceeded 10 ms: ${medianMs}`);
} finally {
  await runtime.dispose();
}
