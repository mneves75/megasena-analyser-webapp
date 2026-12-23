import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

/**
 * `scripts/import-draws.ts` appends the versioned seed to a live database. Each test
 * runs the real CLI under Bun; a refusal must leave the database as it was.
 */
const REPO = process.cwd();

function draw(contest: number, date: string, numbers: number[], overrides: Record<string, unknown> = {}) {
  return {
    contest,
    date,
    numbers,
    prizeSena: 0,
    winnersSena: 0,
    prizeQuina: 40_000,
    winnersQuina: 50,
    prizeQuadra: 900,
    winnersQuadra: 3_000,
    totalCollection: 40_000_000,
    accumulated: true,
    accumulatedValue: 5_000_000,
    nextEstimatedPrize: 10_000_000,
    specialDraw: false,
    ...overrides,
  };
}

const BASE = [
  draw(1, '2026-05-02', [4, 12, 23, 31, 45, 58]),
  draw(2, '2026-05-04', [1, 9, 18, 27, 36, 54]),
  draw(3, '2026-05-06', [6, 14, 22, 30, 38, 46]),
];
const NEW = [
  draw(4, '2026-05-08', [3, 11, 19, 28, 37, 55]),
  draw(5, '2026-05-10', [7, 15, 24, 33, 42, 60]),
];

let tempDir: string;
let dbPath: string;

function bun(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const run = spawnSync('bun', args, {
    cwd: REPO,
    env: { ...process.env, DATABASE_PATH: dbPath, VITEST: '', NODE_ENV: 'test' },
    encoding: 'utf8',
  });
  return { status: run.status, stdout: run.stdout, stderr: run.stderr };
}

function readState() {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const value = (sql: string) => Object.values(db.prepare(sql).get() ?? {})[0];
    return {
      count: value('SELECT COUNT(*) FROM draws'),
      maxContest: value('SELECT MAX(contest_number) FROM draws'),
      frequencySum: value('SELECT SUM(frequency) FROM number_frequency'),
      revision: value("SELECT revision FROM cache_revisions WHERE name = 'draws'"),
      prizeQuinaOf2: value('SELECT prize_quina FROM draws WHERE contest_number = 2'),
    };
  } finally {
    db.close();
  }
}

function writePayload(content: unknown, raw = false): string {
  const file = path.join(tempDir, `payload-${Math.random().toString(36).slice(2)}.json`);
  fs.writeFileSync(file, raw ? String(content) : JSON.stringify(content));
  return file;
}

function importDraws(file: string, ...flags: string[]) {
  return bun(['run', 'scripts/import-draws.ts', file, ...flags]);
}

beforeAll(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mega-sena-import-'));
  dbPath = path.join(tempDir, 'template.db');
  const migrated = bun(['-e', "const { runMigrations, closeDatabase } = await import('./lib/db.ts'); runMigrations(); closeDatabase();"]);
  expect(migrated.status, migrated.stderr).toBe(0);
  const seeded = importDraws(writePayload(BASE));
  expect(seeded.status, seeded.stderr).toBe(0);
}, 60_000);

beforeEach(() => {
  dbPath = path.join(tempDir, 'import.db');
  fs.copyFileSync(path.join(tempDir, 'template.db'), dbPath);
});

afterAll(() => {
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('import-draws CLI (sqlite file)', () => {
  it('rejects a missing input file without touching the database', () => {
    const before = readState();
    const result = importDraws(path.join(tempDir, 'nope.json'));
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/Não foi possível ler/);
    expect(readState()).toEqual(before);
  });

  it('rejects malformed JSON', () => {
    const before = readState();
    const result = importDraws(writePayload('{"contest": 4', true));
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/JSON inválido/);
    expect(readState()).toEqual(before);
  });

  it.each([
    ['a number above 60', draw(4, '2026-05-08', [3, 11, 19, 28, 37, 61]), 'numbers.5'],
    ['a repeated number', draw(4, '2026-05-08', [3, 3, 19, 28, 37, 55]), 'numbers'],
    ['five numbers', draw(4, '2026-05-08', [3, 11, 19, 28, 37]), 'numbers'],
    ['an impossible calendar date', draw(4, '2026-02-30', [3, 11, 19, 28, 37, 55]), 'date'],
    ['negative winners', draw(4, '2026-05-08', [3, 11, 19, 28, 37, 55], { winnersQuina: -1 }), 'winnersQuina'],
    ['a fractional contest', draw(4.5, '2026-05-08', [3, 11, 19, 28, 37, 55]), 'contest'],
  ])('rejects the whole batch when an entry has %s', (_label, bad, field) => {
    const before = readState();
    const result = importDraws(writePayload([...BASE, NEW[1], bad]));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Entrada inválida');
    expect(result.stderr).toContain(`[4.${field}]`);
    expect(readState()).toEqual(before);
  });

  it('rejects a payload that lists the same contest twice', () => {
    const before = readState();
    const result = importDraws(writePayload([...BASE, NEW[0], NEW[0]]));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Concurso 4 duplicado');
    expect(readState()).toEqual(before);
  });

  it('refuses to import when an existing contest diverges from the payload', () => {
    const before = readState();
    const diverged = draw(2, '2026-05-04', [1, 9, 18, 27, 36, 53]);
    const result = importDraws(writePayload([BASE[0], diverged, BASE[2], ...NEW]));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Concursos divergentes do banco (data ou dezenas): 2.');
    expect(readState()).toEqual(before);
  });

  it.each([[[]], [['--dry-run']]])(
    'refuses an import that would leave a gap in the contest sequence (flags %j)',
    (flags) => {
      // The dry run must reach the same verdict as the real run.
      const before = readState();
      const result = importDraws(writePayload([...BASE, NEW[1]]), ...flags);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('deixaria lacunas');
      expect(readState()).toEqual(before);
    }
  );

  it('refuses a new contest dated before the contest it follows', () => {
    const before = readState();
    const outOfOrder = draw(4, '2026-05-05', [3, 11, 19, 28, 37, 55]);
    const result = importDraws(writePayload([...BASE, outOfOrder]));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('fora de ordem');
    expect(readState()).toEqual(before);
  });

  it('reports the plan on --dry-run and writes nothing', () => {
    const before = readState();
    const result = importDraws(writePayload([...BASE, ...NEW]), '--dry-run');
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('"toInsert":[4,5]');
    expect(readState()).toEqual(before);
  });

  it('inserts only the missing contests, recomputes caches and is idempotent', () => {
    const before = readState();
    // Contests 2 and 3 carry different prize data in the payload: it is never
    // rewritten by this append-only import, only reported.
    const payload = [
      BASE[0],
      { ...BASE[1], prizeQuina: 99_999 },
      { ...BASE[2], winnersQuadra: 1 },
      ...NEW,
    ];

    const first = importDraws(writePayload(payload));
    expect(first.status, first.stderr).toBe(0);
    expect(first.stdout).toContain('"inserted":2');
    expect(first.stdout).toContain('"prizeDifferences":[2,3]');
    const after = readState();
    expect(after.count).toBe(5);
    expect(after.maxContest).toBe(5);
    expect(after.frequencySum).toBe(30);
    expect(after.revision).not.toBe(before.revision);
    expect(after.prizeQuinaOf2).toBe(before.prizeQuinaOf2);

    const second = importDraws(writePayload(payload));
    expect(second.status, second.stderr).toBe(0);
    expect(second.stdout).toContain('"inserted":0');
    expect(readState()).toEqual(after);
  });
});
