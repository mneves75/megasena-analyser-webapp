import { beforeEach, expect, it, vi } from 'vitest';
import { closeDatabase, getDatabase } from '@/lib/db';
import { createLogWriter } from '@/lib/log-store';

const entry = { timestamp: '2026-01-01T00:00:00.000Z', level: 'info', event: 'log.test' } as const;
const stored = () => getDatabase().prepare('SELECT count(*) AS count FROM log_events').get();

beforeEach(() => { closeDatabase(); });

it('writes more events than one batch holds', () => {
  const logs = createLogWriter();
  for (let index = 0; index < 1000; index++) logs.enqueue(entry);
  logs.flush();
  expect(stored()).toEqual({ count: 1000 });
});

it('drops events past the queue limit and says so once', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const logs = createLogWriter();
  for (let index = 0; index < 2005; index++) logs.enqueue(entry);
  logs.flush();
  expect(stored()).toEqual({ count: 2000 });
  expect(warn).toHaveBeenCalledTimes(1);
  warn.mockRestore();
});
