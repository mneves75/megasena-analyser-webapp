import { expect, it, vi } from 'vitest';

// zod v4 probes `Function("")` when it loads, which the production CSP
// (no 'unsafe-eval') reports as a violation. Client components must not reach it.
vi.mock('zod', () => {
  throw new Error('zod reached a client module graph');
});

it('the generator loads without zod', async () => {
  await expect(import('@/src/generator-island')).resolves.toBeDefined();
});
