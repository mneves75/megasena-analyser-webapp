import { getDatabase } from './db';
import { logger } from './logger';

/** The two tables with a retention policy. */
export type RetentionTable = 'audit_logs' | 'log_events';

export interface RetentionResult {
  cutoffIso: string;
  eligibleCount: number;
  deletedCount?: number;
  executedAt: string;
  dryRun: boolean;
}

export interface RetentionOptions {
  retentionDays?: number;
  beforeIso?: string;
  dryRun?: boolean;
  reason?: string;
}

// SQL stays literal per table; it is never built from the table name.
const policies = {
  audit_logs: {
    events: 'audit',
    // 400 matches the deployed policy (cloudflare.config.ts,
    // docs/PRIVACY.md). A shorter library default silently deleted a month of
    // evidence whenever a caller omitted the argument.
    defaultDays: 400,
    countSql: 'SELECT COUNT(*) as count FROM audit_logs WHERE timestamp < ?',
    deleteSql: 'DELETE FROM audit_logs WHERE timestamp < ?',
  },
  log_events: {
    events: 'log',
    defaultDays: 30,
    countSql: 'SELECT COUNT(*) as count FROM log_events WHERE timestamp < ?',
    deleteSql: 'DELETE FROM log_events WHERE timestamp < ?',
  },
} as const satisfies Record<RetentionTable, { events: string; defaultDays: number; countSql: string; deleteSql: string }>;

/**
 * Every stored timestamp is a 24-character `YYYY-MM-DDTHH:MM:SS.mmmZ` string,
 * so a text comparison with this cutoff is exact and reads the timestamp index.
 */
export function retentionCutoff(days: number, now = Date.now()): string {
  return new Date(now - days * 86_400_000).toISOString();
}

/** Delete rows strictly older than the cutoff; the caller owns the transaction (the Durable Object). */
export function deleteExpired(table: RetentionTable, days: number, now = Date.now()): void {
  getDatabase().prepare(policies[table].deleteSql).run(retentionCutoff(days, now));
}

/** Hard-delete rows older than the cutoff (the approved retention exception). */
export async function runRetention(table: RetentionTable, options: RetentionOptions): Promise<RetentionResult> {
  const policy = policies[table];
  const retentionDays = typeof options.retentionDays === 'number' ? options.retentionDays : policy.defaultDays;
  const cutoffIso = options.beforeIso ?? retentionCutoff(retentionDays);
  const executedAt = new Date().toISOString();
  const reason = options.reason ?? 'manual';
  const dryRun = options.dryRun ?? false;

  const db = getDatabase();

  try {
    const eligible = db.prepare(policy.countSql).get(cutoffIso) as { count: number };

    if (dryRun) {
      logger.info(`${policy.events}.retention_dry_run`, {
        cutoff: cutoffIso,
        retentionDays: options.beforeIso ? undefined : retentionDays,
        eligibleCount: eligible.count,
        reason,
      });
      return {
        cutoffIso,
        eligibleCount: eligible.count,
        executedAt,
        dryRun,
      };
    }

    const result = db.prepare(policy.deleteSql).run(cutoffIso) as unknown as { changes?: number };
    const deletedCount = typeof result?.changes === 'number' ? result.changes : undefined;

    logger.info(`${policy.events}.retention_applied`, {
      cutoff: cutoffIso,
      retentionDays: options.beforeIso ? undefined : retentionDays,
      eligibleCount: eligible.count,
      deletedCount,
      reason,
    });

    return {
      cutoffIso,
      eligibleCount: eligible.count,
      executedAt,
      dryRun,
      ...(deletedCount !== undefined ? { deletedCount } : {}),
    };
  } catch (error) {
    logger.error(`${policy.events}.retention_failed`, error, {
      cutoff: cutoffIso,
      reason,
    });
    throw error;
  }
}
