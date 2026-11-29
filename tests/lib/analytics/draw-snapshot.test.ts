// @vitest-environment node
import { DatabaseSync } from 'node:sqlite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getDatabase, runMigrations } from '@/lib/db';
import { withDatabaseTransaction, type DatabaseLike } from '@/lib/db-transaction';
import {
  getDrawSnapshot,
  invalidateDrawSnapshot,
  requireInstant,
  toIsoInstant,
} from '@/lib/analytics/draw-snapshot';
import { StatisticsEngine } from '@/lib/analytics/statistics';
import { DrawArchiveEngine } from '@/lib/analytics/draw-archive';

function createIsolatedMemoryDb(): DatabaseLike {
  const raw = new DatabaseSync(':memory:');
  const db: DatabaseLike = {
    exec: (sql) => raw.exec(sql),
    prepare: (sql) => {
      const stmt = raw.prepare(sql);
      return {
        run: (...params) => stmt.run(...(params as never[])),
        get: (...params) => stmt.get(...(params as never[])),
        all: (...params) => stmt.all(...(params as never[])),
      };
    },
  };
  db.exec(`
    CREATE TABLE draws (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      contest_number INTEGER UNIQUE NOT NULL,
      draw_date TEXT NOT NULL,
      number_1 INTEGER NOT NULL, number_2 INTEGER NOT NULL, number_3 INTEGER NOT NULL,
      number_4 INTEGER NOT NULL, number_5 INTEGER NOT NULL, number_6 INTEGER NOT NULL,
      prize_sena REAL, winners_sena INTEGER DEFAULT 0,
      prize_quina REAL, winners_quina INTEGER DEFAULT 0,
      prize_quadra REAL, winners_quadra INTEGER DEFAULT 0,
      total_collection REAL, accumulated BOOLEAN DEFAULT 0,
      accumulated_value REAL, next_estimated_prize REAL,
      special_draw BOOLEAN DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE cache_revisions (name TEXT PRIMARY KEY, revision INTEGER NOT NULL DEFAULT 0);
    INSERT INTO cache_revisions (name, revision) VALUES ('draws', 0);
    CREATE TRIGGER draws_rev_i AFTER INSERT ON draws BEGIN
      UPDATE cache_revisions SET revision = revision + 1 WHERE name = 'draws';
    END;
    CREATE TRIGGER draws_rev_u AFTER UPDATE ON draws BEGIN
      UPDATE cache_revisions SET revision = revision + 1 WHERE name = 'draws';
    END;
    CREATE TRIGGER draws_rev_d AFTER DELETE ON draws BEGIN
      UPDATE cache_revisions SET revision = revision + 1 WHERE name = 'draws';
    END;
  `);
  return db;
}

describe('DrawSnapshot invariants', () => {
  let db: ReturnType<typeof getDatabase>;

  beforeAll(() => {
    runMigrations();
    db = getDatabase();
  });

  beforeEach(() => {
    db.prepare('DELETE FROM draws').run();
    invalidateDrawSnapshot(db);
  });

  it('reuses cached snapshot at same revision and invalidates on INSERT, UPDATE, and DELETE', () => {
    db.prepare(
      `INSERT INTO draws (contest_number, draw_date, number_1, number_2, number_3, number_4, number_5, number_6, prize_sena, winners_sena)
       VALUES (1, '2026-01-01', 6, 5, 4, 3, 2, 1, 0, 0)`
    ).run();

    const s1 = getDrawSnapshot(db);
    const s2 = getDrawSnapshot(db);
    expect(s1).toBe(s2);
    expect(s1.count).toBe(1);
    expect(s1.toDrawRecord(0).numbers).toEqual([1, 2, 3, 4, 5, 6]);
    expect(s1.toDrawRecord(0).sena.prize).toBe(0);

    // Prize backfill UPDATE must invalidate snapshot.
    db.prepare('UPDATE draws SET prize_sena = 1234567.89, winners_sena = 2 WHERE contest_number = 1').run();
    const s3 = getDrawSnapshot(db);
    expect(s3).not.toBe(s1);
    expect(s3.toDrawRecord(0).sena).toEqual({ winners: 2, prize: 1234567.89 });

    // DELETE must invalidate snapshot.
    db.prepare('DELETE FROM draws WHERE contest_number = 1').run();
    const s4 = getDrawSnapshot(db);
    expect(s4.count).toBe(0);
    expect(s4.indexOfContest(1)).toBe(-1);
  });

  it('never retains an uncommitted snapshot after transaction rollback', () => {
    db.prepare(
      `INSERT INTO draws (contest_number, draw_date, number_1, number_2, number_3, number_4, number_5, number_6, prize_sena, winners_sena)
       VALUES (1, '2026-01-01', 1, 2, 3, 4, 5, 6, 100, 1)`
    ).run();
    const before = getDrawSnapshot(db);
    expect(before.count).toBe(1);

    expect(() =>
      withDatabaseTransaction(db, () => {
        db.prepare(
          `INSERT INTO draws (contest_number, draw_date, number_1, number_2, number_3, number_4, number_5, number_6, prize_sena, winners_sena)
           VALUES (2, '2026-01-08', 7, 8, 9, 10, 11, 12, 200, 1)`
        ).run();
        // Force snapshot read inside transaction before rollback.
        expect(getDrawSnapshot(db).count).toBe(2);
        throw new Error('force rollback');
      })
    ).toThrow('force rollback');

    const after = getDrawSnapshot(db);
    expect(after.count).toBe(1);
    expect(after.indexOfContest(2)).toBe(-1);
  });

  it('isolates two distinct databases at the exact same numeric revision', () => {
    const dbA = createIsolatedMemoryDb();
    const dbB = createIsolatedMemoryDb();

    dbA.prepare(
      `INSERT INTO draws (contest_number, draw_date, number_1, number_2, number_3, number_4, number_5, number_6, prize_sena)
       VALUES (1, '2026-01-01', 1, 2, 3, 4, 5, 6, 1000)`
    ).run();
    dbB.prepare(
      `INSERT INTO draws (contest_number, draw_date, number_1, number_2, number_3, number_4, number_5, number_6, prize_sena)
       VALUES (1, '2026-01-01', 55, 56, 57, 58, 59, 60, 9999)`
    ).run();

    const snapA = getDrawSnapshot(dbA);
    const snapB = getDrawSnapshot(dbB);
    expect(snapA.toDrawRecord(0).numbers).toEqual([1, 2, 3, 4, 5, 6]);
    expect(snapB.toDrawRecord(0).numbers).toEqual([55, 56, 57, 58, 59, 60]);
    expect(snapA.toDrawRecord(0).sena.prize).toBe(1000);
    expect(snapB.toDrawRecord(0).sena.prize).toBe(9999);
  });

  it('keeps winner counts above the 32-bit range exact, as the stored column holds them', () => {
    const large = 3_000_000_000;
    db.prepare(
      `INSERT INTO draws (contest_number, draw_date, number_1, number_2, number_3, number_4, number_5, number_6, winners_sena, winners_quina, winners_quadra)
       VALUES (1, '2026-01-01', 1, 2, 3, 4, 5, 6, ?, ?, ?)`
    ).run(large, large + 1, large + 2);

    const record = getDrawSnapshot(db).toDrawRecord(0);
    expect([record.sena.winners, record.quina.winners, record.quadra.winners]).toEqual([large, large + 1, large + 2]);
  });

  it('handles gapped contests via binary search and timestamp edge cases', () => {
    db.prepare(
      `INSERT INTO draws (contest_number, draw_date, number_1, number_2, number_3, number_4, number_5, number_6, prize_sena, special_draw)
       VALUES (10, '2025-12-31', 1, 2, 3, 4, 5, 6, 500, 1),
              (25, '2026-01-07', 7, 8, 9, 10, 11, 12, 0, 0)`
    ).run();

    const snap = getDrawSnapshot(db);
    expect(snap.indexOfContest(10)).toBe(0);
    expect(snap.indexOfContest(25)).toBe(1);
    expect(snap.indexOfContest(15)).toBe(-1);
    expect(new DrawArchiveEngine().getDrawPage(10)?.megaDaViradaEdition).toBe(2025);
    expect(new DrawArchiveEngine().getDrawPage(25)?.megaDaViradaEdition).toBeNull();
    expect(new StatisticsEngine().getDrawHistory(1)[0]?.contestNumber).toBe(25);

    expect(toIsoInstant('2026-01-01')).toBe('2026-01-01T00:00:00.000Z');
    expect(toIsoInstant('2026-01-01 12:34:56')).toBe('2026-01-01T12:34:56.000Z');
    expect(toIsoInstant('not-a-date')).toBeNull();
    expect(() => requireInstant(null, 'test')).toThrow('Invalid archive timestamp for test');
  });
});
