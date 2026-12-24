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
const BEFORE = { contestNumber: 3098, drawDate: '2026-02-12' };
const withTier = (level: number, change: object) => ({ listaRateioPremio: sound.listaRateioPremio.map((tier) => (tier.faixa === level ? { ...tier, ...change } : tier)) });

test.each<[string, { [Field in keyof Published]?: unknown }]>([
  ['another contest', { numero: 3098 }],
  ['a day that does not exist', { dataApuracao: '31/02/2026' }],
  ['the day of the contest before it', { dataApuracao: '12/02/2026' }],
  ['a day that has not come', { dataApuracao: '31/12/2099' }],
  ['five numbers', { listaDezenas: sound.listaDezenas.slice(1) }],
  ['a repeated number', { listaDezenas: ['28', '28', '33', '43', '51', '57'] }],
  ['the number 61', { listaDezenas: ['28', '30', '33', '43', '51', '61'] }],
  ['the number 0', { listaDezenas: ['00', '30', '33', '43', '51', '57'] }],
  ['a number that is not one', { listaDezenas: ['28', '30', '33', '43', '51', '5a'] }],
  ['a negative amount', { valorEstimadoProximoConcurso: -1 }],
  ['thousands written as text', { valorArrecadado: '35.925' }],
  ['winners without a prize', withTier(2, { valorPremio: 0 })],
  ['a prize without winners', withTier(2, { numeroDeGanhadores: 0 })],
  ['fewer than no winners', withTier(1, { numeroDeGanhadores: -1, valorPremio: 0 })],
  ['half a winner', withTier(3, { numeroDeGanhadores: 1.5 })],
  ['an unknown number of winners', withTier(1, { numeroDeGanhadores: null, valorPremio: 0 })],
  ['a missing tier', { listaRateioPremio: sound.listaRateioPremio.slice(0, 2) }],
  ['prizes that are not out yet', withTier(3, { numeroDeGanhadores: 0, valorPremio: 0 })],
  ['a rollover in spite of a winner', { acumulado: true }],
])('a result with %s is refused', (_, change) => {
  expect(() => toDraw(sound, BEFORE)).not.toThrow();
  expect(() => toDraw({ ...sound, ...change }, BEFORE)).toThrow('Concurso 3099: a resposta da CAIXA tem');
});

test('an empty answer is refused', () => {
  expect(() => toDraw(null, BEFORE)).toThrow('Concurso 3099: a resposta da CAIXA tem outro concurso.');
});

const SECRET = 'example-secret-of-32-characters!';
const DAY = 86_400_000;

/** Hashes made by the code of 1.6, 1.17.4 and 1.18.0 for an address in the form in which the server received it. */
test.each([
  ['2001:0DB8:abcd:1234:0:0:0:1', '2001:db8:abcd:1234::1', '2026-05-20', 'sha256:724e2a6696fa0aa98031ce691e9903ce606f0f4366e120b8e2da9a1483c288ca'],
  ['203.0.113.10', '::ffff:203.0.113.10', '2026-05-20', 'sha256:90044e74bde88b382172ddcb08b5340f13164d69ae50f74acdf45fee10ca5979'],
  ['2001:0DB8:abcd:1234:0:0:0:1', '2001:db8:abcd:1234::1', '2026-09-15', 'hmac-sha256:v1:8:2f373de19470f0cbee5869c2e8f706bc66f75dbe0860bdf8658c362dd0487322'],
  ['2001:0DB8:abcd:1234:0:0:0:1', '2001:0DB8:abcd:1234:0:0:0:1', '2026-09-15', 'hmac-sha256:v1:8:8517a97a829ab5f1fac2e69989a28d70353ef5b060359d11dd9f8cb862d8c83f'],
  ['203.0.113.10', '::ffff:203.0.113.10', '2026-09-15', 'hmac-sha256:v1:8:7e6af3f99ada88596c82713380a0bde68f0af519754c81fa1a0b71f1086bae70'],
  ['203.0.113.10', '::ffff:cb00:710a', '2026-12-23', 'hmac-sha256:v1:11:5947a0111faa90908adea6cc021bdf2b0fdd634eb24ff1763eaa2b40c155dda8'],
  ['2001:db8:abcd:1234:0::1', '2001:0DB8:abcd:1234::1', '2026-12-23', 'hmac-sha256:v1:11:cfb17542170e697d746bf89ccafea79b63d63207c4fc4335c50b5841450aaa77'],
  ['fe80::1%en0', 'fe80::1%en0', '2026-12-23', 'hmac-sha256:v1:11:fff3b4dca134e427807e826b8ddcf9101b4e48c5fe777d79354e795db898aea9'],
])('asked for %s, the tool looks for the record of %s from %s', (asked, _, day, hash) => {
  const from = Date.parse(day);
  for (const { params: [hashes] } of batch({ action: 'count', addresses: [asked], secret: SECRET, from, to: from + DAY })) {
    expect(JSON.parse(hashes!)).toContain(hash);
  }
});

/** Visitors, the ways to write their address, and the forms in which a server may have received it, each with what 1.18 hashed of it. */
const VISITORS: { network: string; written: string[]; received: [until117: string, since118: string][] }[] = [
  { network: '203.0.113.10', written: ['203.0.113.10', '::ffff:203.0.113.10', '::FFFF:cb00:710a'], received: [['203.0.113.10', '203.0.113.10'], ['::ffff:203.0.113.10', '203.0.113.10'], ['::ffff:cb00:710a', 'cb00:710a']] },
  { network: '203.0.113.11', written: ['203.0.113.11'], received: [['203.0.113.11', '203.0.113.11'], ['::ffff:203.0.113.11', '203.0.113.11']] },
  { network: '2001:db8:abcd:1234::/64', written: ['2001:db8:abcd:1234:5678:9abc:def0:1234'], received: [['2001:db8:abcd:1234:5678:9abc:def0:1234', '2001:db8:abcd:1234::/64']] },
  { network: '2001:db8:abcd:1234::/64', written: ['2001:0DB8:ABCD:1234::1', '2001:db8:abcd:1234:0:0:0.0.0.1', '2001:db8:abcd:1234::1%en0'], received: [['2001:db8:abcd:1234::1', '2001:db8:abcd:1234::/64']] },
  { network: '2001:db8:abcd:1235::/64', written: ['2001:db8:abcd:1235::1'], received: [['2001:db8:abcd:1235::1', '2001:db8:abcd:1235::/64']] },
];

/** The hash changed every 30 days, counted from the start of 2026. */
const hmac = (hashed: string, time: number) => {
  const window = Math.floor((time - Date.UTC(2026, 0, 1)) / (30 * DAY));
  return `hmac-sha256:v1:${window}:${createHmac('sha256', SECRET).update(`v1:${window}:${hashed}`).digest('hex')}`;
};
/** What a version kept of an address: before 1.7, before 1.18, and since then. */
const VERSIONS = [
  { since118: false, hash: (hashed: string) => `sha256:${createHash('sha256').update(hashed).digest('hex')}` },
  { since118: false, hash: hmac },
  { since118: true, hash: hmac },
];
const START = Date.UTC(2026, 5, 29);
/** Days counted from there: the ones on either side of a new hash. */
const days = fc.constantFrom(0, 1, 30, 31, 60, 61);
/** When in the day a request came in, and how long after that it was recorded: at midnight, at noon, or on the next day. */
const moments = fc.constantFrom({ came: 0, lasted: 0 }, { came: DAY / 2, lasted: 1 }, { came: DAY - 1000, lasted: 2000 });
const ids = (records: Database) => new Set(records.query<{ id: string }, []>('SELECT id FROM audit_logs UNION SELECT id FROM log_events').all().map(({ id }) => id));

test('erasing a person takes all their records of the period and nobody else’s', async () => {
  const requests = fc.array(fc.record({
    visit: fc.constantFrom(...VISITORS.flatMap((visitor) => visitor.received.map((received) => ({ visitor, received })))),
    version: fc.constantFrom(...VERSIONS),
    day: days,
    moment: moments,
    between: fc.integer({ min: -2000, max: 2000 }),
    audited: fc.boolean(),
  }), { minLength: 20, maxLength: 40 });
  const people = fc.constantFrom(...VISITORS.flatMap((person) => person.written.map((written) => ({ person, written }))));

  await fc.assert(fc.property(requests, people, fc.tuple(days, days, days), (all, { person, written }, picked) => {
    const db = new Database(':memory:');
    db.run('CREATE TABLE audit_logs (id TEXT PRIMARY KEY, timestamp TEXT NOT NULL, request_id TEXT, client_id_hash TEXT)');
    db.run('CREATE TABLE log_events (id TEXT PRIMARY KEY, timestamp TEXT NOT NULL, request_id TEXT, metadata_json TEXT)');
    const [from = 0, middle = 0, to = 0] = picked.toSorted((a, b) => a - b).map((day) => START + day * DAY);
    const expected = new Set<string>();
    all.forEach(({ visit: { visitor, received: [until117, since118] }, version, day, moment: { came, lasted }, between, audited }, index) => {
      const time = START + day * DAY + came;
      const recorded = time + lasted;
      const clientId = version.hash(version.since118 ? since118 : until117, time);
      const row = (id: string, moment: number, rest: string) => [id + index, new Date(moment).toISOString(), `r${index}`, rest];
      // A request left an audit record or a warning with the person's hash, and always another log without it.
      if (audited) db.run('INSERT INTO audit_logs VALUES (?, ?, ?, ?)', row('a', recorded, clientId));
      else db.run('INSERT INTO log_events VALUES (?, ?, ?, ?)', row('w', recorded, JSON.stringify({ clientId })));
      db.run('INSERT INTO log_events VALUES (?, ?, ?, ?)', row('l', recorded + between, index % 2 ? '{"clientId":null}' : 'not json'));
      const theirs = version.since118 ? visitor.network === person.network : visitor === person;
      if (theirs && recorded >= from && recorded < to) [audited ? 'a' : 'w', 'l'].forEach((kind) => expected.add(kind + index));
    });

    const ask = (action: 'count' | 'export' | 'erase', records = db, period = { from, to }) => batch({ action, addresses: [written], secret: SECRET, ...period })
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

test.each([['true', true], ['exit 3', false], ['kill -9 $$', false]])('the gate gives "%s" its due', async (command, passed) => {
  expect((await run(command)).passed).toBe(passed);
});
