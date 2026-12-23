#!/usr/bin/env bun

import path from 'node:path';
import { lstat, mkdir, realpath, rm } from 'node:fs/promises';

const fixtureDirectory = path.resolve(process.cwd(), '.tmp', 'e2e');
const databasePath = path.resolve(
  process.env['E2E_DATABASE_PATH'] ?? path.join(fixtureDirectory, 'mega-sena.db')
);
if (path.dirname(databasePath) !== fixtureDirectory || !databasePath.endsWith('.db')) {
  throw new Error('E2E_DATABASE_PATH deve apontar para um arquivo .db dentro de .tmp/e2e.');
}

// Reject directory aliases and file symlinks before any destructive fixture reset.
await mkdir(fixtureDirectory, { recursive: true });
if (await realpath(fixtureDirectory) !== fixtureDirectory) {
  throw new Error('O diretório de fixtures E2E não pode ser um link simbólico.');
}
for (const suffix of ['', '-shm', '-wal']) {
  const entry = await lstat(`${databasePath}${suffix}`).catch((error: unknown) => {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return null;
    throw error;
  });
  if (entry && !entry.isFile()) {
    throw new Error('O banco de fixtures E2E deve ser um arquivo regular, sem links simbólicos.');
  }
}

process.env['DATABASE_PATH'] = databasePath;

await mkdir(path.dirname(databasePath), { recursive: true });

for (const suffix of ['', '-shm', '-wal']) {
  await rm(`${databasePath}${suffix}`, { force: true });
}

const { closeDatabase, runMigrations } = await import('@/lib/db');
const { seedFixtureDraws } = await import('@/tests/fixtures/draws');

runMigrations();
seedFixtureDraws();
closeDatabase();

console.log(`Banco E2E preparado em ${databasePath}.`);
