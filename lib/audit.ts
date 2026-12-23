import { logger } from './logger';
import { createRowWriter, integerColumn, jsonColumn, textColumn, type RowWriter } from './row-writer';
import { sanitizeStructuredMetadata } from './security/sanitize-metadata';

export type AuditEventName =
  | 'api.health_read'
  | 'api.dashboard_read'
  | 'api.statistics_read'
  | 'api.trends_read'
  | 'api.draws_read'
  | 'api.numbers_read'
  | 'api.sitemap_read'
  | 'bets.generate_requested';

export interface AuditEventInput {
  event: AuditEventName;
  requestId?: string;
  route?: string;
  method?: string;
  statusCode?: number;
  success?: boolean;
  durationMs?: number;
  clientIdHash?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
}

export function createAuditWriter(): RowWriter<AuditEventInput> {
  return createRowWriter<AuditEventInput>({
    table: 'audit_logs',
    maxQueued: 1000,
    onFull: (size) => logger.warn('audit.queue_full', { size }),
    onFailure: (error, count) => logger.error('system.audit_flush_failed', error, { count }),
    toRow: (event) => ({
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      event: event.event,
      request_id: event.requestId ?? null,
      route: textColumn(event.route, 200),
      // The caller chooses the method, and a rejected one is audited, so it is bounded too.
      method: textColumn(event.method, 16),
      status_code: integerColumn(event.statusCode),
      success: event.success === false ? 0 : 1,
      duration_ms: integerColumn(event.durationMs),
      client_id_hash: textColumn(event.clientIdHash, 128),
      user_agent: textColumn(event.userAgent, 120),
      metadata_json: jsonColumn(sanitizeStructuredMetadata(event.metadata)),
    }),
  });
}
