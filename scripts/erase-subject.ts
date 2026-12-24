/**
 * Counts, exports or erases one person's request records of versions 1 and 2 (LGPD, art. 18).
 *
 *   bun run privacy:subject count|export|erase --ip <address> [--ip <address>] \
 *     [--from YYYY-MM-DD] [--to YYYY-MM-DD] --out <new file>
 *
 * It only writes the batch that docs/DEPLOY.md sends to Cloudflare. The batch holds hashes and dates,
 * never an address. The secret comes from IP_HASH_SECRET and is never printed.
 */
import { createHash, createHmac } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { isIP, isIPv4 } from 'node:net';
import { parseArgs } from 'node:util';
import { isDay } from '../src/format';

const DAY = 86_400_000;
/** The hash of an address changed every 30 days, counted from here. */
const WINDOW = 30 * DAY;
const FIRST_WINDOW = Date.UTC(2026, 0, 1);
/** No record is older than this (src/retention.ts). */
const LONGEST_RETENTION = 400 * DAY;

const VERBS = { count: 'SELECT COUNT(*) AS count FROM', export: 'SELECT * FROM', erase: 'DELETE FROM' };
type Action = keyof typeof VERBS;
const isAction = (name: string): name is Action => Object.hasOwn(VERBS, name);

/**
 * What else may have been hashed for an address. Until version 1.17 that was the address just as the
 * server received it, and since then an IPv4 address or the /64 network of an IPv6 one.
 */
function hashed(given: string): string[] {
  // What follows the "%" names a cable of the computer, and is no part of the address.
  const address = given.replace(/%.*/, '');
  // The URL parser writes an address as servers do: in lower case, without its longest run of zeros.
  const whole = new URL(`http://[${isIPv4(address) ? `::ffff:${address}` : address}]`).hostname.slice(1, -1);
  // Some servers see an IPv4 address in IPv6 clothes, in either of two ways. Version 1.18 took them off.
  const [, bare, ...pairs] = /^::ffff:(([^:]+):([^:]+))$/.exec(whole) ?? [];
  if (bare) {
    const plain = pairs.map((pair) => Number.parseInt(pair, 16)).flatMap((pair) => [pair >> 8, pair & 255]).join('.');
    return [plain, `::ffff:${plain}`, whole, bare];
  }
  const zeros = 8 - whole.split(':').filter(Boolean).length;
  const groups = whole.replace('::', `:${'0:'.repeat(zeros)}`).split(':').filter(Boolean);
  return [whole, `${groups.slice(0, 4).join(':')}::/64`];
}

/** Every hash that a record of this address can carry. Before version 1.7 it had neither window nor secret. */
const hashes = (address: string, secret: string, windows: readonly number[]) => [address, ...hashed(address)].flatMap((text) => [
  `sha256:${createHash('sha256').update(text).digest('hex')}`,
  ...windows.map((window) => `hmac-sha256:v1:${window}:${createHmac('sha256', secret).update(`v1:${window}:${text}`).digest('hex')}`),
]);

const windowOf = (time: number) => Math.max(0, Math.floor((time - FIRST_WINDOW) / WINDOW));

/** The records with one of these hashes, in the period. A log has the hash in its metadata, if at all. */
const FOUND = 'IN (SELECT value FROM json_each(?)) AND timestamp >= ? AND timestamp < ?';
const AUDITED = `client_id_hash ${FOUND}`;
const LOGGED = `CASE WHEN json_valid(metadata_json) THEN json_extract(metadata_json, '$.clientId') END ${FOUND}`;

/** The queries for the records from `from` up to, but not including, `to`. */
export function batch({ action, addresses, secret, from, to }: { action: Action; addresses: readonly string[]; secret: string; from: number; to: number }) {
  // An address was hashed when its request came in and recorded when it ended, so a record
  // at the start of the period may carry the hash of the window before.
  const first = windowOf(from - 1);
  const windows = Array.from({ length: windowOf(to - 1) - first + 1 }, (_, index) => first + index);
  const params = [
    JSON.stringify(addresses.flatMap((address) => hashes(address, secret, windows))),
    new Date(from).toISOString(),
    new Date(to).toISOString(),
  ];
  return [
    // The logs come first, because the audit records lead to some of them. Not every log names
    // the person: the others of the same request are found by its id, whatever their day.
    {
      sql: `${VERBS[action]} log_events WHERE (${LOGGED})
        OR request_id IN (SELECT request_id FROM log_events WHERE ${LOGGED})
        OR request_id IN (SELECT request_id FROM audit_logs WHERE ${AUDITED})`,
      params: [...params, ...params, ...params],
    },
    { sql: `${VERBS[action]} audit_logs WHERE ${AUDITED}`, params },
  ];
}

function must(holds: unknown, message: string): asserts holds {
  if (holds) return;
  console.error(message);
  process.exit(1);
}

if (import.meta.main) {
  const { positionals: [action = ''], values } = parseArgs({
    allowPositionals: true,
    options: { ip: { type: 'string', multiple: true }, from: { type: 'string' }, to: { type: 'string' }, out: { type: 'string' } },
  });
  const today = new Date().toISOString().slice(0, 10);
  const { ip: addresses = [], to = today, from = new Date(Date.parse(today) - LONGEST_RETENTION).toISOString().slice(0, 10), out = '' } = values;
  const secret = process.env['IP_HASH_SECRET']?.trim() ?? '';
  must(isAction(action), 'Informe o que fazer: count, export ou erase.');
  must(addresses.length > 0 && addresses.every((address) => isIP(address)), 'Informe cada endereço IPv4 ou IPv6 com --ip.');
  must(isDay(from) && isDay(to) && from <= to, 'Informe --from e --to como AAAA-MM-DD, nesta ordem.');
  must(out, 'Informe em --out o arquivo que vai receber o lote.');
  must(secret.length >= 32, 'IP_HASH_SECRET precisa estar no ambiente, com 32 caracteres ou mais.');
  const queries = batch({ action, addresses, secret, from: Date.parse(from), to: Date.parse(to) + DAY });
  // Creates the file or fails: it never writes over another one, nor through a link.
  writeFileSync(out, `${JSON.stringify(queries, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  console.log(`Lote "${action}" de ${from} a ${to} gravado. Envie-o como descreve docs/DEPLOY.md.`);
}
