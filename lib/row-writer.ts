import { getDatabase } from './db';
import { withDatabaseTransaction } from './db-transaction';

const BATCH_SIZE = 250;

type Column = string | number | null;

interface RowWriterOptions<Input> {
  table: string;
  /** The table's columns in insertion order, each with how to read it from an input. */
  toRow: (input: Input) => Record<string, Column>;
  maxQueued: number;
  onFull: (queued: number) => void;
  onFailure: (error: unknown, rows: number) => void;
}

export interface RowWriter<Input> {
  enqueue(input: Input): void;
  /** Writes everything queued. A batch that fails goes back to the front of the queue, and the error is thrown. */
  flush(): void;
}

/** Queues rows in memory and inserts them in batches, each batch in one transaction. */
export function createRowWriter<Input>(options: RowWriterOptions<Input>): RowWriter<Input> {
  let queue: Record<string, Column>[] = [];

  return {
    enqueue(input) {
      if (queue.length >= options.maxQueued) {
        options.onFull(queue.length);
        return;
      }
      queue.push(options.toRow(input));
    },
    flush() {
      while (queue.length > 0) {
        const batch = queue.splice(0, BATCH_SIZE);
        try {
          const database = getDatabase();
          withDatabaseTransaction(database, () => {
            const columns = Object.keys(batch[0]!);
            const insert = database.prepare(
              `INSERT INTO ${options.table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`
            );
            for (const row of batch) insert.run(...Object.values(row));
          });
        } catch (error) {
          queue = batch.concat(queue);
          options.onFailure(error, batch.length);
          throw error;
        }
      }
    },
  };
}

/** One line of at most `maxLength` characters; null when there is nothing to store. */
export function textColumn(value: string | undefined, maxLength: number): string | null {
  return value ? value.replace(/[\r\n\t]/g, ' ').slice(0, maxLength) : null;
}

export function integerColumn(value: number | undefined): number | null {
  return value === undefined ? null : Math.round(value);
}

export function jsonColumn(value: unknown): string | null {
  return value === null || value === undefined ? null : JSON.stringify(value);
}
