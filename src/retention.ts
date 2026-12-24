/**
 * The request records of versions 1 and 2. Version 3 writes nothing here: this object only
 * deletes the old records when their time is up, once a day, until none is left.
 *
 * The class name and its storage are the ones already in production. Removing either would
 * delete the records early, so both stay until `nextCleanup` answers `null`.
 */
import { DurableObject } from 'cloudflare:workers';

const DAY = 86_400_000;

interface RetentionEnv {
  AUDIT_RETENTION_DAYS?: string;
  LOG_RETENTION_DAYS?: string;
}

export class MegaSenaData extends DurableObject<RetentionEnv> {
  /** Each table of records with the days it is kept. An object that never held records has no tables. */
  private tables(): { name: 'audit_logs' | 'log_events'; days: number }[] {
    const stored = this.ctx.storage.sql.exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'").toArray();
    return [
      { name: 'audit_logs' as const, days: Number(this.env.AUDIT_RETENTION_DAYS) },
      { name: 'log_events' as const, days: Number(this.env.LOG_RETENTION_DAYS) },
    ].filter(({ name }) => stored.some((table) => table.name === name));
  }

  private hasRecords(): boolean {
    return this.tables().some(({ name }) => this.ctx.storage.sql.exec(`SELECT 1 FROM ${name} LIMIT 1`).toArray().length > 0);
  }

  /** When the next cleanup runs, planning one if records are left without it. `null` when nothing is left. */
  async nextCleanup(): Promise<number | null> {
    const planned = await this.ctx.storage.getAlarm();
    if (planned !== null || !this.hasRecords()) return planned;
    const next = Date.now() + DAY;
    await this.ctx.storage.setAlarm(next);
    return next;
  }

  override async alarm(): Promise<void> {
    // The next day comes first: a failure below must not end the daily cleanup.
    await this.ctx.storage.setAlarm(Date.now() + DAY);
    try {
      for (const { name, days } of this.tables()) {
        // A missing or invalid setting keeps the records; it never shortens their time.
        if (days > 0) this.ctx.storage.sql.exec(`DELETE FROM ${name} WHERE timestamp < ?`, new Date(Date.now() - days * DAY).toISOString());
      }
      if (!this.hasRecords()) await this.ctx.storage.deleteAlarm();
    } catch (error) {
      console.error('retention.cleanup_failed', error);
    }
  }
}
