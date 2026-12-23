import { expect, it } from 'vitest';
import { getDatabase } from '@/lib/db';
import { deleteExpired, retentionCutoff } from '@/lib/retention';

// tests/scripts/prune-retention.test.ts covers defaults, dry runs and options of both tables.
it('deletes rows strictly older than the ISO cutoff and keeps the row at it', () => {
  const db = getDatabase();
  const now = Date.parse('2026-06-01T12:00:00.000Z');
  const cutoff = retentionCutoff(30, now);
  expect(cutoff).toBe('2026-05-02T12:00:00.000Z');
  for (const [id, offset] of [['older', -1], ['at', 0], ['newer', 1]] as const) {
    db.prepare("INSERT INTO log_events (id, timestamp, level, event) VALUES (?, ?, 'info', 'test')")
      .run(id, new Date(Date.parse(cutoff) + offset).toISOString());
  }
  deleteExpired('log_events', 30, now);
  const kept = db.prepare('SELECT id FROM log_events ORDER BY id').all() as { id: string }[];
  expect(kept.map((row) => row.id)).toEqual(['at', 'newer']);
});

it('keeps only the timestamp indexes that retention reads', () => {
  const names = getDatabase()
    .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name IN ('audit_logs', 'log_events') AND name NOT LIKE 'sqlite_autoindex_%' ORDER BY name")
    .all() as { name: string }[];
  expect(names.map((row) => row.name)).toEqual(['idx_audit_logs_timestamp', 'idx_log_events_timestamp']);
});
