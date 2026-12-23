import { getDatabase } from './db';

/** The two tables with a retention policy. */
type RetentionTable = 'audit_logs' | 'log_events';

// SQL stays literal per table; it is never built from the table name.
const deleteSql: Record<RetentionTable, string> = {
  audit_logs: 'DELETE FROM audit_logs WHERE timestamp < ?',
  log_events: 'DELETE FROM log_events WHERE timestamp < ?',
};

/**
 * Every stored timestamp is a 24-character `YYYY-MM-DDTHH:MM:SS.mmmZ` string,
 * so a text comparison with this cutoff is exact and reads the timestamp index.
 */
export function retentionCutoff(days: number, now = Date.now()): string {
  return new Date(now - days * 86_400_000).toISOString();
}

/** Hard-delete rows strictly older than the cutoff; the caller owns the transaction (the Durable Object). */
export function deleteExpired(table: RetentionTable, days: number, now = Date.now()): void {
  getDatabase().prepare(deleteSql[table]).run(retentionCutoff(days, now));
}
