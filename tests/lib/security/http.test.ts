import { describe, expect, it } from 'vitest';
import {
  isJsonContentType,
  RequestBodyTooLargeError,
  readJsonBodyWithLimit,
} from '@/lib/security/http';

describe('isJsonContentType', () => {
  it('accepts application/json with optional parameters', () => {
    const req = new Request('http://localhost/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });

    expect(isJsonContentType(req)).toBe(true);
  });

  it('accepts structured JSON media types', () => {
    const req = new Request('http://localhost/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/vnd.megasena+json' },
    });

    expect(isJsonContentType(req)).toBe(true);
  });

  it('rejects missing or simple non-JSON content types', () => {
    expect(isJsonContentType(new Request('http://localhost/api', { method: 'POST' }))).toBe(false);
    expect(
      isJsonContentType(
        new Request('http://localhost/api', {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
        })
      )
    ).toBe(false);
  });
});

describe('readJsonBodyWithLimit', () => {
  it('parses JSON bodies within the declared limit', async () => {
    const req = new Request('http://localhost/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ budget: 42 }),
    });

    await expect(readJsonBodyWithLimit<{ budget: number }>(req, 1024)).resolves.toEqual({ budget: 42 });
  });

  it('rejects bodies that exceed the actual byte limit', async () => {
    const req = new Request('http://localhost/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload: 'x'.repeat(2048) }),
    });

    await expect(readJsonBodyWithLimit(req, 128)).rejects.toBeInstanceOf(RequestBodyTooLargeError);
  });
});
