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
/** The object with these records, and with a stand-in for Cloudflare's alarm. On a `broken` disk nothing can be deleted. */
function start(records: Database, broken = false) {
  const alarm: { time: number | null } = { time: null };
  const storage = {
    sql: {
      exec(query: string, ...values: SQLQueryBindings[]) {
        if (broken && query.startsWith('DELETE')) throw new Error('disk I/O error');
        const rows = records.query(query).all(...values);
        return { toArray: () => rows };
      },
    },
    getAlarm: () => Promise.resolve(alarm.time),
    setAlarm: (time: number) => { alarm.time = time; return Promise.resolve(); },
    deleteAlarm: () => { alarm.time = null; return Promise.resolve(); },
  };
  const object: InstanceType<typeof MegaSenaData> = Reflect.construct(MegaSenaData, [{ storage }, {}]);
  return { object, alarm };
}

test('a record goes when its time is up and not before, and the cleanup returns every day until none is left', async () => {
  setSystemTime(NOW);
  const complaint = spyOn(console, 'error').mockImplementation(() => {});
  // Ages around the two limits, in milliseconds. A counter of requests ends at a time of its own.
  const age = fc.oneof(fc.integer({ min: 0, max: 500 * DAY }), fc.constantFrom(-1, 0, 1).chain((step) => fc.constantFrom(30 * DAY + step, 400 * DAY + step)));
  const ages = fc.array(age, { maxLength: 4 });
  await fc.assert(fc.asyncProperty(ages, ages, fc.array(fc.integer({ min: -60_000, max: 60_000 }), { maxLength: 4 }), fc.boolean(), async (audits, logs, counters, broken) => {
    const database = new Database(':memory:');
    database.run('CREATE TABLE audit_logs (timestamp TEXT); CREATE TABLE log_events (timestamp TEXT); CREATE TABLE rate_limit_windows (reset_at INTEGER)');
    for (const old of audits) database.run('INSERT INTO audit_logs VALUES (?)', [iso(NOW - old)]);
    for (const old of logs) database.run('INSERT INTO log_events VALUES (?)', [iso(NOW - old)]);
    for (const left of counters) database.run('INSERT INTO rate_limit_windows VALUES (?)', [NOW + left]);
    const { object, alarm } = start(database, broken);
    await object.alarm();

    const left = (table: string, column: string) => database.query(`SELECT ${column} FROM ${table} ORDER BY rowid`).values().flat();
    const kept = {
      audits: audits.filter((old) => broken || old <= 400 * DAY).map((old) => iso(NOW - old)),
      logs: logs.filter((old) => broken || old <= 30 * DAY).map((old) => iso(NOW - old)),
      counters: counters.filter((end) => broken || end >= 0).map((end) => NOW + end),
    };
    expect({ audits: left('audit_logs', 'timestamp'), logs: left('log_events', 'timestamp'), counters: left('rate_limit_windows', 'reset_at') }).toEqual(kept);
    const next = Object.values(kept).flat().length > 0 || broken ? NOW + DAY : null;
    expect([alarm.time, await object.nextCleanup()]).toEqual([next, next]);
    // An alarm that was lost is planned again when somebody asks for it.
    alarm.time = null;
    const again = Object.values(kept).flat().length > 0 ? NOW + DAY : null;
    expect([await object.nextCleanup(), alarm.time]).toEqual([again, again]);
  }));
  complaint.mockRestore();
  setSystemTime();
});

test('an object that never held records has nothing to plan', async () => {
  expect(await start(new Database(':memory:')).object.nextCleanup()).toBeNull();
});
