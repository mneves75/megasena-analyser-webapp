import { readFileSync } from 'node:fs';
import { bindings, defineConfig, defineWorker, exports } from 'cf/config';

// Read and not imported: the development server refuses to serve a file that its configuration imports.
const domains: { primaryDomain: string; redirectDomains: string[] } = JSON.parse(readFileSync(import.meta.dirname + '/src/domains.json', 'utf8'));

export default defineConfig(({ mode }) => {
  const production = mode === 'production';
  const name = production ? 'megasena-analyser' : 'megasena-analyser-staging';
  return {
    worker: defineWorker({
      name,
      entrypoint: './src/worker.ts',
      // Moves the public domains, so only when asked for.
      ...(process.env['CLOUDFLARE_BIND_CUSTOM_DOMAINS'] === '1' && {
        domains: production ? [domains.primaryDomain, ...domains.redirectDomains] : [`staging.${domains.primaryDomain}`],
      }),
      // Cloudflare turns both on when they are not mentioned: a second address, outside the domain's own protection.
      workersDev: false,
      previewUrls: false,
      compatibilityDate: '2026-10-02',
      compatibilityFlags: ['nodejs_compat'],
      assets: { notFoundHandling: 'none' },
      env: {
        ASSETS: bindings.assets(),
        BUILD_ID: bindings.text(Date.now().toString(36)),
        DEPLOYMENT_STAGE: bindings.text(production ? 'production' : 'staging'),
        // The request records of versions 1 and 2, until the last one is deleted (src/retention.ts).
        // The secret is what finds a person's records in them.
        DATA: bindings.durableObject({ worker: name, exportName: 'MegaSenaData' }),
        IP_HASH_SECRET: bindings.secret(),
      },
      exports: { MegaSenaData: exports.durableObject({ storage: 'sqlite' }) },
      // Every failure is kept for a week, and no visit: Cloudflare's own log of each request would
      // hold the address of whoever made it, which `/privacy` says is not recorded.
      observability: { redactQueryString: true, logs: { enabled: true, invocationLogs: false } },
    }),
  };
});
