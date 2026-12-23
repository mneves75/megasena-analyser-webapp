import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { pseudonymizeClient } from '@/lib/security/pseudonymize';

const STRONG_SECRET = 'a'.repeat(64);
const SALT_EPOCH_MS = Date.parse('2026-01-01T00:00:00.000Z');
const WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

describe('pseudonymizeClient', () => {
  const subject = '203.0.113.42';

  it('usa HMAC com janela de 30 dias quando o segredo é forte', () => {
    const result = pseudonymizeClient(subject, STRONG_SECRET, SALT_EPOCH_MS);
    expect(result).toBe(
      `hmac-sha256:v1:0:${createHmac('sha256', STRONG_SECRET).update(`v1:0:${subject}`).digest('hex')}`
    );
    expect(result).not.toContain(subject);
  });

  it('recusa segredo ausente ou curto: um hash sem chave é reversível para IPv4', () => {
    for (const secret of ['', 'short', `  ${'a'.repeat(31)}  `]) {
      expect(() => pseudonymizeClient(subject, secret, SALT_EPOCH_MS)).toThrow('IP_HASH_SECRET');
    }
  });

  it('roda a janela a cada 30 dias e mantém o hash estável dentro dela', () => {
    const a = pseudonymizeClient(subject, STRONG_SECRET, SALT_EPOCH_MS + 1000);
    const b = pseudonymizeClient(subject, STRONG_SECRET, SALT_EPOCH_MS + 2000);
    const c = pseudonymizeClient(subject, STRONG_SECRET, SALT_EPOCH_MS + WINDOW_MS + 1);
    expect(a).toBe(b);
    expect(c.startsWith('hmac-sha256:v1:1:')).toBe(true);
    expect(c).not.toBe(a);
  });

  it('trata instantes anteriores à época como janela 0', () => {
    expect(pseudonymizeClient(subject, STRONG_SECRET, SALT_EPOCH_MS - WINDOW_MS)).toBe(
      pseudonymizeClient(subject, STRONG_SECRET, SALT_EPOCH_MS)
    );
  });

  it('distingue sujeitos diferentes', () => {
    expect(pseudonymizeClient('203.0.113.1', STRONG_SECRET)).not.toBe(
      pseudonymizeClient('203.0.113.2', STRONG_SECRET)
    );
  });
});
