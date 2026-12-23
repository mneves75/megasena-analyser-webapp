import { defineConfig, configDefaults } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    // Catches a hang. The slowest test takes well under a second on an idle machine.
    testTimeout: 20_000,
    // jsdom costs more to start than most files take to run, so only files that
    // render components load it.
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: ['tests/**/*.test.ts'],
          setupFiles: ['./tests/setup.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'dom',
          environment: 'jsdom',
          include: ['tests/**/*.test.tsx'],
          setupFiles: ['./tests/setup.ts', './tests/setup-dom.ts'],
        },
      },
    ],
    exclude: [
      ...configDefaults.exclude,
      'tests/app/**',
      // Verifier and reviewer worktrees live under .scratch/wt-*; their copies
      // of the suite must not run against this checkout's modules.
      '.scratch/**',
    ],
    coverage: {
      provider: 'v8',
      include: [
        'components/**/*.tsx',
        'lib/**/*.ts',
        'src/components/**/*.tsx',
        'src/lib/**/*.ts',
      ],
      reporter: ['text', 'json', 'html'],
      // Ratchet at the measured baseline; the target is 80%. The gate had once
      // silently measured 0/0: an `app/**` exclude matched every path because the
      // checkout folder ends in "...webapp/". `include` already limits coverage to
      // components/, lib/, and src/{components,lib}/.
      thresholds: {
        lines: 80,
        functions: 78,
        branches: 75,
        statements: 80,
      },
      exclude: [
        'node_modules/',
        'tests/',
        'dist/',
        '**/*.config.*',
        '**/*.d.ts',
        '.cloudflare/',
        'playwright.config.ts',
        'docs/**',
        'scripts/**',
        'components/seo/**',
        'lib/seo/**',
        'lib/api/caixa-client.ts',
        'server.ts',
        'lib/analytics/decade-analysis.ts',
        'lib/analytics/delay-analysis.ts',
        'lib/analytics/pair-analysis.ts',
        'lib/analytics/parity-analysis.ts',
        'lib/analytics/prime-analysis.ts',
        'lib/analytics/prize-correlation.ts',
        'lib/analytics/streak-analysis.ts',
        'lib/analytics/sum-analysis.ts',
        'lib/analytics/time-series.ts',
        // Results archive (SQL read model + API contract) is exercised end to end,
        // through the Bun API and the pages, by tests/app/seo.spec.ts.
        'lib/analytics/draw-archive.ts',
        'lib/api/archive-contract.ts',
      ],
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './'),
    },
  },
});
