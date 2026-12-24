/** The tools that touch what cannot be redone: official results, personal records and releases. */
import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { createHash, createHmac } from 'node:crypto';
import * as fc from 'fast-check';
import { batch } from '../scripts/erase-subject';
import { run } from '../scripts/gate';
import { toDraw } from '../scripts/pull-draws';
import type { Draw } from '../src/archive';
import { date, dezena } from '../src/format';
import { archives } from './arbitrary';

/** How CAIXA publishes a draw: numbers in any order, zero for an amount it does not have. */
const published = (draw: Draw) => ({
  numero: draw.contestNumber,
  dataApuracao: date(draw.drawDate),
  listaDezenas: draw.numbers.map(dezena).toReversed(),
  acumulado: draw.accumulated,
  listaRateioPremio: [draw.sena, draw.quina, draw.quadra].map(({ winners, prize }, index) => ({ faixa: index + 1, numeroDeGanhadores: winners, valorPremio: prize })),
  valorArrecadado: draw.totalCollection ?? 0,
  valorAcumuladoProximoConcurso: draw.accumulatedValue ?? 0,
  valorEstimadoProximoConcurso: draw.nextEstimatedPrize ?? 0,
});
type Published = ReturnType<typeof published>;

test('a result enters the archive exactly as CAIXA published it', async () => {
  await fc.assert(fc.property(archives, (archive) => {
    archive.forEach((draw, position) => {
      expect(toDraw(published(draw), archive[position - 1] ?? { contestNumber: 0, drawDate: '' })).toEqual(draw);
    });
  }), { numRuns: 20 });
});

const sound = published({
  contestNumber: 3099, drawDate: '2026-12-15', numbers: [28, 30, 33, 43, 51, 57], accumulated: false,
  sena: { winners: 1, prize: 15_317_036.35 }, quina: { winners: 18, prize: 58_231.21 }, quadra: { winners: 1883, prize: 795.2 },
  accumulatedValue: 198_928_671.22, nextEstimatedPrize: 1_000_000_000, totalCollection: 35_925_480,
});
const BEFORE = { contestNumber: 3098, drawDate: '2026-12-12' };
const withTier = (level: number, change: object) => ({ listaRateioPremio: sound.listaRateioPremio.map((tier) => (tier.faixa === level ? { ...tier, ...change } : tier)) });

test.each<[string, { [Field in keyof Published]?: unknown }]>([
  ['another contest', { numero: 3098 }],
  ['a contest written as text', { numero: '3099' }],
  ['a day that does not exist', { dataApuracao: '31/02/2026' }],
  ['a day written the American way', { dataApuracao: '12/15/2026' }],
  ['no day', { dataApuracao: null }],
  ['the day of the contest before it', { dataApuracao: '12/12/2026' }],
  ['a day that has not come', { dataApuracao: '31/12/2099' }],
  ['five numbers', { listaDezenas: sound.listaDezenas.slice(1) }],
  ['a repeated number', { listaDezenas: ['28', '28', '33', '43', '51', '57'] }],
  ['the number 61', { listaDezenas: ['28', '30', '33', '43', '51', '61'] }],
  ['the number 0', { listaDezenas: ['00', '30', '33', '43', '51', '57'] }],
  ['a number that is not one', { listaDezenas: ['28', '30', '33', '43', '51', '5a'] }],
  ['no numbers', { listaDezenas: null }],
  ['a negative prize', withTier(2, { valorPremio: -1 })],
  ['a prize written as text', withTier(2, { valorPremio: '58.231,21' })],
  ['winners without a prize', withTier(1, { valorPremio: 0 })],
  ['a prize without winners', withTier(1, { numeroDeGanhadores: 0 })],
  ['half a winner', withTier(3, { numeroDeGanhadores: 1.5 })],
  ['an unknown number of winners', withTier(1, { numeroDeGanhadores: null, valorPremio: 0 })],
  ['a missing tier', { listaRateioPremio: sound.listaRateioPremio.slice(0, 2) }],
  ['prizes that are not out yet', withTier(3, { numeroDeGanhadores: 0, valorPremio: 0 })],
  ['a rollover in spite of a winner', { acumulado: true }],
  ['a negative estimate', { valorEstimadoProximoConcurso: -1 }],
  ['an amount that is not a number', { valorArrecadado: 'R$ 1' }],
])('a result with %s is refused', (_, change) => {
  expect(() => toDraw(sound, BEFORE)).not.toThrow();
  expect(() => toDraw({ ...sound, ...change }, BEFORE)).toThrow('Concurso 3099: a resposta da CAIXA tem');
});

test.each([[null], [undefined], ['<html>'], [[]], [{}]])('an answer of %p is refused', (answer) => {
  expect(() => toDraw(answer, BEFORE)).toThrow('Concurso 3099');
});

const SECRET = 'example-secret-of-32-characters!';
const DAY = 86_400_000;

/** Computed with the code of the version that was running on that day. */
test.each([
  ['203.0.113.42', '2026-05-20', 'sha256:17af1cf3d1b5332c53349fc789abdc853bbeea7ed33eff727ff794ab741ccac9'],
  ['2001:0DB8:abcd:1234:0:0:0:1', '2026-05-20', 'sha256:724e2a6696fa0aa98031ce691e9903ce606f0f4366e120b8e2da9a1483c288ca'],
  ['203.0.113.10', '2026-05-22', 'hmac-sha256:v1:4:690c79a7102389d3d6f6c3b6bdc13f0e3bd49f1ffffa43364feb58647ce205a2'],
  ['2001:0DB8:abcd:1234:0:0:0:1', '2026-09-15', 'hmac-sha256:v1:8:2f373de19470f0cbee5869c2e8f706bc66f75dbe0860bdf8658c362dd0487322'],
  ['::ffff:203.0.113.10', '2026-06-30', 'hmac-sha256:v1:6:a825eec05a8cb3726e498b5b85de7634d8d0e29a83eebb2628c88b40ac3c859a'],
  ['2001:0DB8:abcd:1234::1', '2026-12-23', 'hmac-sha256:v1:11:cfb17542170e697d746bf89ccafea79b63d63207c4fc4335c50b5841450aaa77'],
])('a record of %s from %s is looked for by the hash it got', (address, day, hash) => {
  const from = Date.parse(day);
  for (const { params: [hashes] } of batch({ action: 'count', addresses: [address], secret: SECRET, from, to: from + DAY })) {
    expect(JSON.parse(hashes!)).toContain(hash);
  }
});

/** Visitors, the ways to write their address, how a server wrote it down, and its network. */
const VISITORS = [
  { written: ['203.0.113.10', '::ffff:203.0.113.10', '::FFFF:cb00:710a'], address: '203.0.113.10', network: '203.0.113.10' },
  { written: ['203.0.113.11'], address: '203.0.113.11', network: '203.0.113.11' },
  { written: ['2001:db8:abcd:1234:5678:9abc:def0:1234'], address: '2001:db8:abcd:1234:5678:9abc:def0:1234', network: '2001:db8:abcd:1234::/64' },
  { written: ['2001:0DB8:ABCD:1234::1', '2001:db8:abcd:1234:0:0:0.0.0.1'], address: '2001:db8:abcd:1234::1', network: '2001:db8:abcd:1234::/64' },
  { written: ['2001:db8:abcd:1235::1'], address: '2001:db8:abcd:1235::1', network: '2001:db8:abcd:1235::/64' },
];

/** The hash changed every 30 days, counted from the start of 2026. */
const hmac = (hashed: string, time: number) => {
  const window = Math.floor((time - Date.UTC(2026, 0, 1)) / (30 * DAY));
  return `hmac-sha256:v1:${window}:${createHmac('sha256', SECRET).update(`v1:${window}:${hashed}`).digest('hex')}`;
};
/** What a version kept of an address: before 1.7, before 1.18, and since then. */
const VERSIONS = [
  { hashed: 'address', hash: (hashed: string) => `sha256:${createHash('sha256').update(hashed).digest('hex')}` },
  { hashed: 'address', hash: hmac },
  { hashed: 'network', hash: hmac },
] as const;
const START = Date.UTC(2026, 5, 1);
const ids = (records: Database) => new Set(records.query<{ id: string }, []>('SELECT id FROM audit_logs UNION SELECT id FROM log_events').all().map(({ id }) => id));

test('erasing a person takes all their records of the period and nobody else’s', async () => {
  const requests = fc.array(fc.record({
    visitor: fc.constantFrom(...VISITORS),
    version: fc.constantFrom(...VERSIONS),
    // Often in the last seconds of a day, so that it is recorded on the next one, maybe under another hash.
    time: fc.tuple(fc.nat({ max: 90 }), fc.oneof(fc.integer({ min: DAY - 4000, max: DAY - 1 }), fc.nat({ max: DAY - 1 }))).map(([day, moment]) => START + day * DAY + moment),
    lasted: fc.nat({ max: 5000 }),
    between: fc.integer({ min: -2000, max: 2000 }),
    audited: fc.boolean(),
  }), { maxLength: 40 });
  const people = fc.constantFrom(...VISITORS.flatMap((visitor) => visitor.written.map((written) => ({ ...visitor, written }))));
  const days = fc.tuple(fc.nat({ max: 90 }), fc.nat({ max: 30 }), fc.nat({ max: 30 }));

  await fc.assert(fc.property(requests, people, days, (all, person, [first, length, more]) => {
    const db = new Database(':memory:');
    db.run('CREATE TABLE audit_logs (id TEXT PRIMARY KEY, timestamp TEXT NOT NULL, request_id TEXT, client_id_hash TEXT)');
    db.run('CREATE TABLE log_events (id TEXT PRIMARY KEY, timestamp TEXT NOT NULL, request_id TEXT, metadata_json TEXT)');
    const from = START + first * DAY;
    const middle = from + length * DAY;
    const to = middle + (more + 1) * DAY;
    const expected = new Set<string>();
    all.forEach(({ visitor, version, time, lasted, between, audited }, index) => {
      const recorded = time + lasted;
      const clientId = version.hash(visitor[version.hashed], time);
      const row = (id: string, moment: number, rest: string) => [id + index, new Date(moment).toISOString(), `r${index}`, rest];
      // A request left an audit record or a warning with the person's hash, and always another log without it.
      if (audited) db.run('INSERT INTO audit_logs VALUES (?, ?, ?, ?)', row('a', recorded, clientId));
      else db.run('INSERT INTO log_events VALUES (?, ?, ?, ?)', row('w', recorded, JSON.stringify({ clientId })));
      db.run('INSERT INTO log_events VALUES (?, ?, ?, ?)', row('l', recorded + between, index % 2 ? '{"clientId":null}' : 'not json'));
      if (visitor[version.hashed] === person[version.hashed] && recorded >= from && recorded < to) [audited ? 'a' : 'w', 'l'].forEach((kind) => expected.add(kind + index));
    });

    const ask = (action: 'count' | 'export' | 'erase', records = db, period = { from, to }) => batch({ action, addresses: [person.written], secret: SECRET, ...period })
      .flatMap(({ sql, params }) => records.query<{ id?: string; count?: number }, string[]>(sql).all(...params));
    const before = ids(db);
    const inTwo = Database.deserialize(db.serialize());
    expect(ask('count').reduce((total, { count = 0 }) => total + count, 0)).toBe(expected.size);
    expect(new Set(ask('export').map(({ id }) => id!))).toEqual(expected);
    ask('erase');
    expect(before.difference(ids(db))).toEqual(expected);

    // One half of the period after the other takes the same.
    ask('erase', inTwo, { from, to: middle });
    ask('erase', inTwo, { from: middle, to });
    expect(ids(inTwo)).toEqual(ids(db));
    db.close();
    inTwo.close();
  }), { numRuns: 60 });
});

test.each([['true', true], ['exit 3', false], ['kill -9 $$', false], ['no-such-command', false]])('the gate gives "%s" its due', async (command, passed) => {
  expect((await run(command)).passed).toBe(passed);
});
