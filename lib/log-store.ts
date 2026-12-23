import { createRowWriter, integerColumn, jsonColumn, textColumn, type RowWriter } from './row-writer';

export type LogEventEntry = {
  timestamp: string;
  level: 'debug' | 'info' | 'warn' | 'error';
  event: string;
  requestId?: string;
  sessionId?: string;
  userId?: string;
  route?: string;
  userAgent?: string;
  launchStage?: string;
  durationMs?: number;
  statusCode?: number;
  metadata?: Record<string, unknown>;
  error?: {
    name: string;
    message: string;
    stack?: string;
  };
};

export function createLogWriter(): RowWriter<LogEventEntry> {
  let warnedFull = false;
  return createRowWriter<LogEventEntry>({
    table: 'log_events',
    maxQueued: 2000,
    // These use the console: the logger would feed the queue that just failed.
    onFull: () => {
      if (!warnedFull) console.warn('[log-store] queue full; dropping log events');
      warnedFull = true;
    },
    onFailure: (error) => console.error('[log-store] flush failed', { error }),
    toRow: (entry) => ({
      id: crypto.randomUUID(),
      timestamp: entry.timestamp,
      level: entry.level,
      event: textColumn(entry.event, 120),
      request_id: textColumn(entry.requestId, 128),
      session_id: textColumn(entry.sessionId, 128),
      user_id: textColumn(entry.userId, 128),
      route: textColumn(entry.route, 200),
      user_agent: textColumn(entry.userAgent, 120),
      launch_stage: textColumn(entry.launchStage, 60),
      duration_ms: integerColumn(entry.durationMs),
      status_code: integerColumn(entry.statusCode),
      metadata_json: jsonColumn(entry.metadata),
      error_json: jsonColumn(entry.error),
    }),
  });
}
