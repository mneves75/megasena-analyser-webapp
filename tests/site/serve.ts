/**
 * Runs the built Worker in workerd, as Cloudflare does: compression, files and Durable Object
 * included. (`vite preview` reads each answer on the way and would hide the compression.)
 *
 *   bun run tests/site/serve.ts 4398
 */
import { readdirSync, readFileSync } from 'node:fs';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';

const OUTPUT = '.cloudflare/output/v1/workers/default';
const BUNDLE = `${OUTPUT}/bundle`;

interface Built {
  compatibilityDate: string;
  compatibilityFlags: string[];
  env: Record<string, { type: string; value?: string }>;
  observability: object;
}

/** What Cloudflare is told about the Worker. */
export const configuration = (): Built => JSON.parse(readFileSync(`${OUTPUT}/worker.config.json`, 'utf8'));

export function serve(port = 0): Miniflare {
  const { env, compatibilityDate, compatibilityFlags } = configuration();
  return new Miniflare(convertV4MiniflareOptions({
    compatibilityDate,
    compatibilityFlags,
    port,
    modulesRoot: BUNDLE,
    modules: ['index.js', ...readdirSync(`${BUNDLE}/assets`).filter((file) => !file.endsWith('.map')).map((file) => `assets/${file}`)]
      .map((file) => ({ type: file.endsWith('.txt') ? 'Text' as const : 'ESModule' as const, path: `${BUNDLE}/${file}` })),
    bindings: Object.fromEntries(Object.entries(env).flatMap(([name, { value }]) => (value === undefined ? [] : [[name, value]]))),
    assets: { directory: `${OUTPUT}/assets`, binding: 'ASSETS', routerConfig: { has_user_worker: true } },
    durableObjects: { DATA: { className: 'MegaSenaData', useSQLite: true } },
  }));
}

if (import.meta.main) console.log((await serve(Number(process.argv[2])).ready).href);
