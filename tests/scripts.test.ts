/** The tools that touch what cannot be redone: official results, personal records and releases. */
import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import * as fc from 'fast-check';
import { batch, pseudonym, windowOf } from '../scripts/erase-subject';
import { run } from '../scripts/gate';
import { toLine } from '../scripts/pull-draws';
import { parseArchive, type Draw } from '../src/archive';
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
    const lines = archive.map((draw) => toLine(published(draw), draw.contestNumber));
    expect(parseArchive(['header', ...lines, ''].join('\n'))).toEqual(archive);
  }), { numRuns: 20 });
});

const sound = published({
  contestNumber: 3099, drawDate: '2026-12-15', numbers: [28, 30, 33, 43, 51, 57], accumulated: false,
  sena: { winners: 1, prize: 15_317_036.35 }, quina: { winners: 18, prize: 58_231.21 }, quadra: { winners: 1883, prize: 795.2 },
  accumulatedValue: 198_928_671.22, nextEstimatedPrize: 1_000_000_000, totalCollection: 35_925_480,
});
const withTier = (level: number, change: object) => ({ listaRateioPremio: sound.listaRateioPremio.map((tier) => (tier.faixa === level ? { ...tier, ...change } : tier)) });

test.each<[string, { [Field in keyof Published]?: unknown }]>([
  ['another contest', { numero: 3098 }],
  ['a contest written as text', { numero: '3099' }],
  ['a day that does not exist', { dataApuracao: '31/02/2026' }],
  ['a day written the American way', { dataApuracao: '12/15/2026' }],
  ['no day', { dataApuracao: null }],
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
  expect(() => toLine(sound, 3099)).not.toThrow();
  expect(() => toLine({ ...sound, ...change }, 3099)).toThrow('Concurso 3099: a resposta da CAIXA tem');
});

test.each([[null], [undefined], ['<html>'], [[]], [{}]])('an answer of %p is refused', (answer) => {
  expect(() => toLine(answer, 3099)).toThrow('Concurso 3099');
});

const SECRET = 'example-secret-of-32-characters!';

/** Computed with the code of version 2.1.0, which wrote the records. */
test.each([
  ['203.0.113.42', '2026-01-01', '0:f0842596bc1fcf28656cbeeaf6c7f3f8aa439954ee17ffb6945faff70f218647'],
  ['2001:0DB8:abcd:1234::1', '2026-12-23', '11:cfb17542170e697d746bf89ccafea79b63d63207c4fc4335c50b5841450aaa77'],
  ['::ffff:203.0.113.10', '2026-06-30', '6:a825eec05a8cb3726e498b5b85de7634d8d0e29a83eebb2628c88b40ac3c859a'],
])('the hash of %s on %s is the one that was recorded', (address, day, hash) => {
  expect(pseudonym(address, SECRET, windowOf(Date.parse(day)))).toBe(`hmac-sha256:v1:${hash}`);
});

/** Each person, and other ways to write an address of the same network. */
const PEOPLE = [
  ['203.0.113.10', '::ffff:203.0.113.10', '::FFFF:cb00:710a'],
  ['203.0.113.11'],
  ['2001:db8:abcd:1234:5678:9abc:def0:1234', '2001:0DB8:ABCD:1234::1', '2001:db8:abcd:1234::192.0.2.1'],
  ['2001:db8:abcd:1235::1'],
] as const;
const DAY = 86_400_000;
const START = Date.UTC(2026, 5, 1);

test('erasing a person takes all their records of the period and nobody else’s', async () => {
  const requests = fc.array(fc.record({
    person: fc.nat({ max: PEOPLE.length - 1 }),
    spelling: fc.nat(),
    // Often in the last seconds of a day, so that it is recorded on the next one, maybe under another hash.
    time: fc.tuple(fc.nat({ max: 90 }), fc.oneof(fc.integer({ min: DAY - 4000, max: DAY - 1 }), fc.nat({ max: DAY - 1 }))).map(([day, moment]) => START + day * DAY + moment),
    lasted: fc.nat({ max: 5000 }),
    audited: fc.boolean(),
  }), { maxLength: 40 });
  const days = fc.tuple(fc.nat({ max: 90 }), fc.nat({ max: 60 }));

  await fc.assert(fc.property(requests, fc.nat({ max: PEOPLE.length - 1 }), fc.nat(), days, (all, subject, spelling, [first, length]) => {
    const db = new Database(':memory:');
    db.run('CREATE TABLE audit_logs (id TEXT PRIMARY KEY, timestamp TEXT NOT NULL, request_id TEXT, client_id_hash TEXT)');
    db.run('CREATE TABLE log_events (id TEXT PRIMARY KEY, timestamp TEXT NOT NULL, request_id TEXT, metadata_json TEXT)');
    const written = (index: number) => PEOPLE[index]![spelling % PEOPLE[index]!.length]!;
    const [from, to] = [START + first * DAY, START + (first + length + 1) * DAY];
    const expected = new Set<string>();
    all.forEach(({ person, time, lasted, audited }, index) => {
      const recorded = new Date(time + lasted).toISOString();
      const clientId = pseudonym(PEOPLE[person]![index % PEOPLE[person]!.length]!, SECRET, windowOf(time));
      // A request left an audit record or a warning with the person's hash, and always a last log without it.
      if (audited) db.run('INSERT INTO audit_logs VALUES (?, ?, ?, ?)', [`a${index}`, recorded, `r${index}`, clientId]);
      else db.run('INSERT INTO log_events VALUES (?, ?, ?, ?)', [`w${index}`, recorded, `r${index}`, JSON.stringify({ clientId })]);
      db.run('INSERT INTO log_events VALUES (?, ?, ?, ?)', [`l${index}`, recorded, `r${index}`, index % 2 ? '{"clientId":null}' : 'not json']);
      if (person === subject && time + lasted >= from && time + lasted < to) [audited ? 'a' : 'w', 'l'].forEach((kind) => expected.add(kind + index));
    });

    const ids = () => new Set(db.query<{ id: string }, []>('SELECT id FROM audit_logs UNION SELECT id FROM log_events').all().map(({ id }) => id));
    const before = ids();
    const ask = (action: 'count' | 'export' | 'erase') => batch({ action, addresses: [written(subject)], secret: SECRET, from, to })
      .flatMap(({ sql, params }) => db.query<{ id?: string; count?: number }, string[]>(sql).all(...params));
    expect(ask('count').reduce((total, { count = 0 }) => total + count, 0)).toBe(expected.size);
    expect(new Set(ask('export').map(({ id }) => id!))).toEqual(expected);
    ask('erase');
    expect(before.difference(ids())).toEqual(expected);
    db.close();
  }), { numRuns: 60 });
});

test.each([['true', true], ['exit 3', false], ['kill -9 $$', false], ['no-such-command', false]])('the gate gives "%s" its due', async (command, passed) => {
  expect((await run(command)).passed).toBe(passed);
});
