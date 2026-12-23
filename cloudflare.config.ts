import { readFileSync } from 'node:fs';
import { bindings, defineConfig, defineWorker, exports } from 'cf/config';

// Read and not imported: the development server refuses to serve a file that its configuration imports.
const domains = JSON.parse(readFileSync(import.meta.dirname + '/src/domains.json', 'utf8')) as { primaryDomain: string; redirectDomains: string[] };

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
        AUDIT_RETENTION_DAYS: bindings.text('400'),
        LOG_RETENTION_DAYS: bindings.text('30'),
      },
      exports: { MegaSenaData: exports.durableObject({ storage: 'sqlite' }) },
      observability: { enabled: true, ...(production && { headSamplingRate: 0.1 }) },
    }),
  };
});
