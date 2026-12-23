import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { withDatabaseTransaction } from '@/lib/db-transaction';

// The transaction would commit at the first `await`, before the later writes.
it.each([
  ['an async function', async () => {}],
  ['a function that returns a promise', () => Promise.resolve()],
])('refuses %s and keeps none of its writes', (_, finish) => {
  const database = new DatabaseSync(':memory:');
  database.exec('CREATE TABLE rows (id INTEGER)');
  const callback = finish.constructor.name === 'AsyncFunction' ? finish : () => {
    database.exec('INSERT INTO rows VALUES (1)');
    return finish();
  };
  expect(() => withDatabaseTransaction(database as never, callback)).toThrow('must be synchronous');
  expect(database.prepare('SELECT COUNT(*) AS total FROM rows').get()).toEqual({ total: 0 });
  expect(database.isTransaction).toBe(false);
});
