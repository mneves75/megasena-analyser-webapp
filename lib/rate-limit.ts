import { withDatabaseTransaction, type DatabaseLike } from './db-transaction';

export const RATE_LIMIT_WINDOW_MS = 60 * 1000;
export const RATE_LIMIT_MAX_REQUESTS = 100;

/** `count` is the subject's requests in the current window, including this one. */
export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  count: number;
}

/** Counts each subject's requests in one-minute windows; a window ends at exactly `resetAt`. */
export function createRateLimiter(database: DatabaseLike): (clientId: string) => RateLimitDecision {
  database.exec(`CREATE TABLE IF NOT EXISTS rate_limit_windows (
    client_id TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL
  ); CREATE INDEX IF NOT EXISTS idx_rate_limit_windows_reset_at ON rate_limit_windows(reset_at)`);

  return (clientId) => withDatabaseTransaction(database, () => {
    const now = Date.now();
    database.prepare('DELETE FROM rate_limit_windows WHERE reset_at <= ?').run(now);
    database.prepare(`INSERT INTO rate_limit_windows (client_id, count, reset_at) VALUES (?, 1, ?)
      ON CONFLICT(client_id) DO UPDATE SET count = count + 1`).run(clientId, now + RATE_LIMIT_WINDOW_MS);
    const { count, resetAt } = database
      .prepare('SELECT count, reset_at AS resetAt FROM rate_limit_windows WHERE client_id = ?')
      .get(clientId) as { count: number; resetAt: number };
    return {
      allowed: count <= RATE_LIMIT_MAX_REQUESTS,
      remaining: Math.max(0, RATE_LIMIT_MAX_REQUESTS - count),
      resetAt,
      count,
    };
  });
}
