import { describe, expect, it, vi } from 'vitest';

// zod v4 probes `Function("")` when it loads, which the production CSP
// (no 'unsafe-eval') reports as a violation. Client components must not reach it.
vi.mock('zod', () => {
  throw new Error('zod reached a client module graph');
});

describe('client module graph', () => {
  it('loads the generator components and the archive UI without zod', async () => {
    await expect(import('@/components/bet-generator')).resolves.toBeDefined();
    await expect(import('@/src/components/archive-ui')).resolves.toBeDefined();
  });
});

describe('archive UI in the client graph', () => {
  // The generator's client rows import DezenaChips and FactList from archive-ui,
  // so whatever archive-ui imports ships to the browser. The field of sixty is a
  // server-only figure and must stay out of that graph.
  it('archive-ui does not import the number field', async () => {
    const { readFileSync } = await import('node:fs');
    const source = readFileSync('src/components/archive-ui.tsx', 'utf8');
    expect(source).not.toMatch(/from '@\/components\/number-field'/);
  });

  it('the generator form does not import the number field either', async () => {
    const { readFileSync } = await import('node:fs');
    const source = readFileSync('src/components/generator-form.tsx', 'utf8');
    expect(source).not.toMatch(/from '@\/components\/number-field'/);
  });

  it('the error state stays out of archive-ui: error boundaries load on every route', async () => {
    const { readFileSync } = await import('node:fs');
    const source = readFileSync('components/error-state.tsx', 'utf8');
    expect(source).not.toMatch(/from '@\/(?:src|app)\/_?components\/archive-ui'/);
  });

  it('page routes and shared UI never import server-only transport or request headers directly', async () => {
    const { readFileSync, readdirSync, statSync } = await import('node:fs');
    const path = await import('node:path');
    const collectTsx = (dir: string): string[] =>
      readdirSync(dir).flatMap((entry) => {
        const full = path.join(dir, entry);
        return statSync(full).isDirectory()
          ? collectTsx(full)
          : full.endsWith('.tsx')
            ? [full]
            : [];
      });
    const offenders = [...collectTsx('src/routes'), ...collectTsx('components')].filter((file) =>
      /@\/lib\/api\/(?:forwarded-client-ip|archive-loader)|@tanstack\/react-start\/server/.test(
        readFileSync(file, 'utf8')
      )
    );
    expect(offenders).toEqual([]);
  });
});
