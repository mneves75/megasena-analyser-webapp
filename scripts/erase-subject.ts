/**
 * Counts, exports or erases one person's request records of versions 1 and 2 (LGPD, art. 18).
 *
 *   bun run privacy:subject count|export|erase --ip <address> [--ip <address>] \
 *     [--from YYYY-MM-DD] [--to YYYY-MM-DD] --out <new file>
 *
 * It only writes the batch that docs/DEPLOY.md sends to Cloudflare. The batch holds hashes and dates,
 * never an address. The secret comes from IP_HASH_SECRET and is never printed.
 */
import { createHmac } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { isIP, isIPv4 } from 'node:net';
import { parseArgs } from 'node:util';
import { isDay } from '../src/format';

const DAY = 86_400_000;
/** The hash of an address changed every 30 days, counted from here. */
const WINDOW = 30 * DAY;
const FIRST_WINDOW = Date.UTC(2026, 0, 1);
/** No record is older than this (`AUDIT_RETENTION_DAYS` in cloudflare.config.ts). */
const LONGEST_RETENTION = 400 * DAY;

const VERBS = { count: 'SELECT COUNT(*) AS count FROM', export: 'SELECT * FROM', erase: 'DELETE FROM' };
export type Action = keyof typeof VERBS;

/** What was hashed: an IPv4 address, or the /64 network of an IPv6 one. */
export function network(address: string): string {
  if (isIPv4(address)) return address;
  // An address may end like an IPv4 one: "::ffff:203.0.113.10" is "::ffff:cb00:710a".
  const [left = [], right = []] = address.replace(/%.*/, '').replace(/[^:]*\.[^:]*$/, (end) => {
    const [a, b, c, d] = end.split('.').map(Number) as [number, number, number, number];
    return `${(a * 256 + b).toString(16)}:${(c * 256 + d).toString(16)}`;
  }).split('::').map((half) => half.split(':').filter(Boolean).map((group) => Number.parseInt(group, 16)));
  const groups = [...left, ...Array<number>(8 - left.length - right.length).fill(0), ...right];
  // An IPv4 address in IPv6 clothes.
  if (groups.slice(0, 6).join() === '0,0,0,0,0,65535') return groups.slice(6).flatMap((pair) => [pair >> 8, pair & 255]).join('.');
  return `${groups.slice(0, 4).map((group) => group.toString(16)).join(':')}::/64`;
}

export function pseudonym(address: string, secret: string, window: number): string {
  return `hmac-sha256:v1:${window}:${createHmac('sha256', secret).update(`v1:${window}:${network(address)}`).digest('hex')}`;
}

export const windowOf = (time: number) => Math.max(0, Math.floor((time - FIRST_WINDOW) / WINDOW));

const SUBJECT = 'IN (SELECT value FROM json_each(?))';
const LOG_SUBJECT = `CASE WHEN json_valid(metadata_json) THEN json_extract(metadata_json, '$.clientId') END ${SUBJECT}`;
const PERIOD = 'timestamp >= ? AND timestamp < ?';

/** The queries for the records from `from` up to, but not including, `to`. */
export function batch({ action, addresses, secret, from, to }: { action: Action; addresses: readonly string[]; secret: string; from: number; to: number }) {
  // An address was hashed when its request came in and recorded when it ended, so a record
  // at the start of the period may carry the hash of the window before.
  const first = windowOf(from - 1);
  const windows = Array.from({ length: windowOf(to - 1) - first + 1 }, (_, index) => first + index);
  const hashes = JSON.stringify(addresses.flatMap((address) => windows.map((window) => pseudonym(address, secret, window))));
  const period = [new Date(from).toISOString(), new Date(to).toISOString()];
  return [
    // The logs come first, because the audit records lead to some of them. Not every log names
    // the person: the others of the same request are found through its id.
    {
      sql: `${VERBS[action]} log_events WHERE (${LOG_SUBJECT}
        OR request_id IN (SELECT request_id FROM audit_logs WHERE client_id_hash ${SUBJECT})
        OR request_id IN (SELECT request_id FROM log_events WHERE ${LOG_SUBJECT})) AND ${PERIOD}`,
      params: [hashes, hashes, hashes, ...period],
    },
    { sql: `${VERBS[action]} audit_logs WHERE client_id_hash ${SUBJECT} AND ${PERIOD}`, params: [hashes, ...period] },
  ];
}

function must(holds: unknown, message: string): void {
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
  must(Object.hasOwn(VERBS, action), 'Informe o que fazer: count, export ou erase.');
  must(addresses.length > 0 && addresses.every((address) => isIP(address)), 'Informe cada endereço IPv4 ou IPv6 com --ip.');
  must(isDay(from) && isDay(to) && from <= to, 'Informe --from e --to como AAAA-MM-DD, nesta ordem.');
  must(out, 'Informe em --out o arquivo que vai receber o lote.');
  must(secret.length >= 32, 'IP_HASH_SECRET precisa estar no ambiente, com 32 caracteres ou mais.');
  const queries = batch({ action: action as Action, addresses, secret, from: Date.parse(from), to: Date.parse(to) + DAY });
  // Creates the file or fails: it never writes over another one, nor through a link.
  writeFileSync(out, `${JSON.stringify(queries, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  console.log(`Lote "${action}" de ${from} a ${to} gravado. Envie-o como descreve docs/DEPLOY.md.`);
}
