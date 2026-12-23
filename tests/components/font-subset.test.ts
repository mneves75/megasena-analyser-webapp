import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';

// Drawn by the fallback font: math signs Archivo itself does not have.
const NOT_IN_ARCHIVO = new Set(['≤', '≥']);

it('the font subset covers every character in the text the site prints', () => {
  const extra = /EXTRA = "(.*)"/.exec(readFileSync('scripts/fonts/subset.py', 'utf8'))?.[1];
  const covered = new Set(extra?.replace('\\u00a0', '\u00a0'));
  const files = execFileSync('git', ['ls-files', 'src/routes', 'src/components', 'components', 'lib/i18n.ts', 'lib/i18n-generator.ts'], {
    encoding: 'utf8',
  });
  const missing = new Set<string>();
  for (const file of files.trim().split('\n')) {
    for (const char of readFileSync(file, 'utf8')) {
      if (char > '~' && !covered.has(char) && !NOT_IN_ARCHIVO.has(char)) missing.add(char);
    }
  }
  expect([...missing]).toEqual([]);
});
