/** The request records of versions 1 and 2, on a real SQLite: what the cleanup deletes is gone for good. */
import { Database, type SQLQueryBindings } from 'bun:sqlite';
import { expect, mock, setSystemTime, spyOn, test } from 'bun:test';
import * as fc from 'fast-check';

await mock.module('cloudflare:workers', () => ({
  DurableObject: class {
    constructor(readonly ctx: unknown, readonly env: unknown) {}
  },
}));
const { MegaSenaData } = await import('../src/retention');

const NOW = Date.UTC(2026, 11, 24, 6);
const DAY = 86_400_000;
const iso = (time: number) => new Date(time).toISOString();
/** The setting in production, or one that says nothing. */
const days = (valid: string) => fc.oneof({ weight: 4, arbitrary: fc.constant(valid) }, fc.constantFrom('', '0', '-1', 'trinta', undefined));

test('a record goes when its time is up and not before, and the cleanup returns every day until none is left', async () => {
  setSystemTime(NOW);
  const complaint = spyOn(console, 'error').mockImplementation(() => {});
  // Ages around the two limits, in milliseconds. A counter of requests ends at a time of its own.
  const age = fc.oneof(fc.integer({ min: 0, max: 500 * DAY }), fc.constantFrom(-1, 0, 1).chain((step) => fc.constantFrom(30 * DAY + step, 400 * DAY + step)));
  const ages = fc.array(age, { maxLength: 4 });
  await fc.assert(fc.asyncProperty(ages, ages, fc.array(fc.integer({ min: -60_000, max: 60_000 }), { maxLength: 4 }), days('400'), days('30'), fc.boolean(), async (audits, logs, counters, auditDays, logDays, broken) => {
    const database = new Database(':memory:');
    database.run('CREATE TABLE audit_logs (timestamp TEXT); CREATE TABLE log_events (timestamp TEXT); CREATE TABLE rate_limit_windows (reset_at INTEGER)');
    for (const old of audits) database.run('INSERT INTO audit_logs VALUES (?)', [iso(NOW - old)]);
    for (const old of logs) database.run('INSERT INTO log_events VALUES (?)', [iso(NOW - old)]);
    for (const left of counters) database.run('INSERT INTO rate_limit_windows VALUES (?)', [NOW + left]);
    let planned = null as number | null;
    const storage = {
      sql: {
        exec(query: string, ...values: SQLQueryBindings[]) {
          if (broken && query.startsWith('DELETE')) throw new Error('disk I/O error');
          const rows = database.query(query).all(...values);
          return { toArray: () => rows };
        },
      },
      getAlarm: () => Promise.resolve(planned),
      setAlarm: (time: number) => { planned = time; return Promise.resolve(); },
      deleteAlarm: () => { planned = null; return Promise.resolve(); },
    };
    const object = new MegaSenaData({ storage } as never, { AUDIT_RETENTION_DAYS: auditDays, LOG_RETENTION_DAYS: logDays } as never);
    await object.alarm();

    const left = (table: string, column: string) => database.query(`SELECT ${column} FROM ${table} ORDER BY rowid`).values().flat();
    const kept = {
      audits: audits.filter((old) => broken || auditDays !== '400' || old <= 400 * DAY).map((old) => iso(NOW - old)),
      logs: logs.filter((old) => broken || logDays !== '30' || old <= 30 * DAY).map((old) => iso(NOW - old)),
      counters: counters.filter((end) => broken || end >= 0).map((end) => NOW + end),
    };
    expect({ audits: left('audit_logs', 'timestamp'), logs: left('log_events', 'timestamp'), counters: left('rate_limit_windows', 'reset_at') }).toEqual(kept);
    const next = Object.values(kept).flat().length > 0 || broken ? NOW + DAY : null;
    expect(planned).toBe(next);
    expect(await object.nextCleanup()).toBe(next);
    // An alarm that was lost is planned again when somebody asks for it.
    planned = null;
    expect(await object.nextCleanup()).toBe(Object.values(kept).flat().length > 0 ? NOW + DAY : null);
  }));
  complaint.mockRestore();
  setSystemTime();
});

test('an object that never held records has nothing to plan', async () => {
  const storage = { sql: { exec: () => ({ toArray: () => [] }) }, getAlarm: () => Promise.resolve(null) };
  expect(await new MegaSenaData({ storage } as never, {}).nextCleanup()).toBeNull();
});
