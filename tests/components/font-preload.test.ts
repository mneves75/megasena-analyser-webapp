import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('font self-hosting and preload invariants', () => {
  it('declares local Archivo @font-face rules with size-adjusted fallback in CSS', () => {
    const css = readFileSync('src/styles/globals.css', 'utf8');
    expect(css).toContain('/fonts/archivo-latin.woff2');
    expect(css).toContain('Archivo Fallback');
    expect(css).toContain('size-adjust:');
  });

  it('preloads only the primary latin subset in the root shell', () => {
    const root = readFileSync('src/routes/__root.tsx', 'utf8');
    expect(root).toContain('/fonts/archivo-latin.woff2');
    expect(root).not.toContain('archivo-latin-ext.woff2');
  });
});
