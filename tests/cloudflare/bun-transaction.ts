/** The shared transaction helper on Bun's own SQLite driver (part of `test:sqlite`). */
import { Database } from 'bun:sqlite';
import { withDatabaseTransaction } from '../../lib/db-transaction';

const database = new Database(':memory:');
const count = () =>
  (database.prepare('SELECT COUNT(*) AS count FROM test_transactions').get() as { count: number }).count;
try {
  database.exec('CREATE TABLE test_transactions (id INTEGER PRIMARY KEY)');
  withDatabaseTransaction(database, () => database.prepare('INSERT INTO test_transactions VALUES (1)').run());
  if (count() !== 1) throw new Error('Native Bun transaction callback did not execute.');
  try {
    withDatabaseTransaction(database, () => {
      withDatabaseTransaction(database, () => database.prepare('INSERT INTO test_transactions VALUES (2)').run());
      throw new Error('outer failure');
    });
  } catch { /* Expected outer failure. */ }
  if (count() !== 1) throw new Error('Native Bun nested transaction rollback failed.');
} finally {
  database.close();
}
