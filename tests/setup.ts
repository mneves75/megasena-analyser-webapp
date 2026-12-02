import React from 'react';
import { afterAll, afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { stopLogWriter } from '@/lib/log-store';

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>();
  return {
    ...actual,
    Link: ({
      to,
      params,
      preload: _preload,
      children,
      ...rest
    }: {
      to?: string;
      params?: Record<string, string>;
      preload?: unknown;
      children?: React.ReactNode;
      [key: string]: unknown;
    }) => {
      let href = typeof to === 'string' ? to : '#';
      if (params) {
        for (const [k, v] of Object.entries(params)) {
          href = href.replace(`$${k}`, v);
        }
      }
      return React.createElement('a', { href, ...rest }, children);
    },
  };
});

vi.mock('@tanstack/react-start', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-start')>();
  return {
    ...actual,
    useServerFn: <T,>(fn: T) => fn,
  };
});

afterEach(() => {
  cleanup();
});

afterAll(async () => {
  await stopLogWriter();
});
