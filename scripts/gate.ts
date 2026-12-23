/**
 * Acceptance gate: runs every required check, independent ones side by side.
 *
 *   bun run gate                 # everything
 *   bun run gate lint types      # only the named checks
 *   GATE_JOBS=2 bun run gate     # fewer checks at once on a busy machine
 *
 * Checks in one lane share output files, so a lane always runs in order.
 * Exit status is 1 when any check fails; the output of each failure is printed.
 */
import os from 'node:os';

interface Check {
  readonly name: string;
  readonly command: readonly string[];
}

const run = (name: string, ...command: string[]): Check => ({ name, command });
const runtime = (suite: string): readonly Check[] => [
  run(`runtime:${suite}`, 'node', `tests/cloudflare/${suite}-runtime.ts`),
];

const LANES: readonly (readonly Check[])[] = [
  // Slowest first, so a long check never starts last.
  [
    run('build:staging', 'bun', 'run', 'build:cloudflare'),
    run('pages', 'bun', 'run', 'perf:pages'),
    run('build:production', 'bun', 'run', 'build:cloudflare:production'),
  ],
  [run('unit', 'bun', 'run', 'test', '--', '--run', '--coverage')],
  runtime('worker'),
  runtime('scheduler'),
  runtime('transport'),
  runtime('retained-data'),
  runtime('database-persistence'),
  [run('doctor', 'bun', 'run', 'doctor', '--', '-y', '--no-telemetry', '--blocking', 'error')],
  [run('lint', 'bun', 'run', 'lint')],
  [run('types', 'bun', 'run', 'typecheck')],
  [run('sqlite', 'bun', 'run', 'test:sqlite')],
  [run('audit-exceptions', 'bun', 'run', 'security:audit-exceptions')],
  [run('audit', 'pnpm', 'audit')],
  [run('ast', 'bun', 'run', 'lint:ast')],
  [run('formal', 'bun', 'run', 'test:formal')],
];

// Asserts a wall-clock limit, so it runs alone after everything else.
const TIMED: readonly Check[] = runtime('database');

const wanted = process.argv.slice(2);
const known = new Set([...LANES.flat(), ...TIMED].map((check) => check.name));
const unknown = wanted.filter((name) => !known.has(name));
if (unknown.length > 0) {
  console.error(`Unknown check: ${unknown.join(', ')}. Known: ${[...known].join(', ')}`);
  process.exit(2);
}

const isWanted = (check: Check): boolean => wanted.length === 0 || wanted.includes(check.name);
const lanes = LANES.map((lane) => lane.filter(isWanted)).filter((lane) => lane.length > 0);
const jobs = Math.max(1, Number(process.env['GATE_JOBS']) || Math.min(6, Math.ceil(os.availableParallelism() / 3)));

let failures = 0;
let executed = 0;
async function runLane(lane: readonly Check[]): Promise<void> {
  for (const check of lane) {
    const startedAt = performance.now();
    const child = Bun.spawn([...check.command], { stdout: 'pipe', stderr: 'pipe', stdin: 'ignore' });
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    executed += 1;
    const seconds = ((performance.now() - startedAt) / 1000).toFixed(1);
    console.log(`${code === 0 ? 'pass' : 'FAIL'}  ${check.name}  ${seconds}s`);
    if (code !== 0) {
      failures += 1;
      console.log(`${stdout}\n${stderr}`.trim().split('\n').slice(-60).join('\n'));
    }
  }
}

const queue = [...lanes];
const startedAt = performance.now();
await Promise.all(
  Array.from({ length: Math.min(jobs, queue.length) }, async () => {
    for (let lane = queue.shift(); lane; lane = queue.shift()) await runLane(lane);
  })
);
await runLane(TIMED.filter(isWanted));
console.log(
  `${executed - failures}/${executed} checks passed in ${((performance.now() - startedAt) / 1000).toFixed(1)}s (${jobs} at once)`
);
process.exit(failures === 0 ? 0 : 1);
