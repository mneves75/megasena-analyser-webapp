// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAuditWriter } from '@/lib/audit';
import { closeDatabase, getDatabase } from '@/lib/db';
import { createLogWriter } from '@/lib/log-store';

beforeEach(() => closeDatabase());

const auditRows = () => getDatabase().prepare('SELECT * FROM audit_logs').all() as Array<Record<string, unknown>>;

describe('audit rows', () => {
  it('hold the request without its secrets, on one line', () => {
    const audit = createAuditWriter();
    audit.enqueue({
      event: 'api.dashboard_read', requestId: 'req_1', route: '/api/dashboard', method: 'GET',
      statusCode: 200, success: true, durationMs: 42, clientIdHash: 'sha256:abc123', userAgent: 'UA\r\nInjected',
      metadata: { token: 'secret', ok: 'value', nested: { authorization: 'Bearer secret', safe: 'nested-value' } },
    });
    audit.flush();

    const [row, ...others] = auditRows();
    expect(others).toEqual([]);
    expect(row).toMatchObject({
      event: 'api.dashboard_read', request_id: 'req_1', route: '/api/dashboard', method: 'GET',
      status_code: 200, success: 1, client_id_hash: 'sha256:abc123', user_agent: 'UA  Injected',
    });
    expect(JSON.parse(String(row!['metadata_json']))).toEqual({
      token: '[REDACTED]', ok: 'value', nested: { authorization: '[REDACTED]', safe: 'nested-value' },
    });
  });

  it('bound the method and the route a client may send', () => {
    const audit = createAuditWriter();
    audit.enqueue({ event: 'api.health_read', route: `/api/health?x=${'a'.repeat(400)}`, method: 'M'.repeat(64) });
    audit.flush();
    const [row] = auditRows();
    expect([String(row!['method']).length, String(row!['route']).length]).toEqual([16, 200]);
  });

  it('survive a failed write and are stored by the next one', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const audit = createAuditWriter();
    audit.enqueue({ event: 'api.health_read' });
    getDatabase().exec('ALTER TABLE audit_logs RENAME TO unavailable');
    expect(() => audit.flush()).toThrow(/audit_logs/);
    getDatabase().exec('ALTER TABLE unavailable RENAME TO audit_logs');
    audit.flush();
    expect(auditRows()).toHaveLength(1);
    vi.restoreAllMocks();
  });
});

it('the log queue writes every batch, and past its limit drops events and says so once', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const logs = createLogWriter();
  for (let index = 0; index < 2005; index++) logs.enqueue({ timestamp: '2026-01-01T00:00:00.000Z', level: 'info', event: 'log.test' });
  logs.flush();
  expect(getDatabase().prepare('SELECT count(*) AS count FROM log_events').get()).toEqual({ count: 2000 });
  expect(warn).toHaveBeenCalledTimes(1);
  warn.mockRestore();
});
