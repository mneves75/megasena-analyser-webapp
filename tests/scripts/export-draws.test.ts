import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// tests/lib/draw-ingestion.test.ts imports this file and checks its contests, numbers, dates and prizes.
it('the public seed excludes telemetry and internal columns', () => {
  const seed = readFileSync('db/seed/draws.json', 'utf8');
  expect(seed).toContain('"contest"');
  for (const forbidden of ['created_at', 'updated_at', 'user_agent', 'client_id', '"id"']) expect(seed).not.toContain(forbidden);
});
