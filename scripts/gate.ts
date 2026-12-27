/**
 * Everything that must hold before a release, all at once.
 *
 *   bun run gate            # every check
 *   bun run gate lint site  # only these
 */
const CHECKS = {
  lint: 'bun run lint',
  types: 'bun run typecheck',
  tests: 'bun run test',
  formal: 'bun run test:formal',
  // gitleaks passes when git cannot read the history.
  secrets: 'git rev-parse --quiet --verify HEAD && gitleaks git --redact --no-banner',
  audit: 'pnpm audit',
  // The build that would be deployed is the one that runs and is looked at.
  site: 'bun run build:cloudflare:production && bun run test:site',
  // What turns staging off after a release. Nobody else would notice that it no longer builds.
  teardown: 'cd cloudflare/staging-off && CLOUDFLARE_ACCOUNT_ID=none vite build --mode staging-off',
};

/** Runs a command to its end. It passes only by exiting with 0: a killed one has failed. */
export async function run(command: string) {
  const start = performance.now();
  const { exited, stdout } = Bun.spawn(['sh', '-c', `exec 2>&1; ${command}`], { stdout: 'pipe' });
  const [output, code] = await Promise.all([new Response(stdout).text(), exited]);
  return { passed: code === 0, output, seconds: (performance.now() - start) / 1000 };
}

if (import.meta.main) {
  const asked = process.argv.slice(2);
  const unknown = asked.filter((name) => !Object.hasOwn(CHECKS, name));
  if (unknown.length > 0) throw new Error(`Unknown check: ${unknown.join(', ')}. There are ${Object.keys(CHECKS).join(', ')}.`);
  const results = await Promise.all(Object.entries(CHECKS).filter(([name]) => asked.length === 0 || asked.includes(name)).map(async ([name, command]) => {
    const { passed, output, seconds } = await run(command);
    if (!passed) console.log(`${output}\n$ ${command}`);
    console.log(`${passed ? 'pass' : 'FAIL'}  ${name.padEnd(8)} ${seconds.toFixed(1)}s`);
    return passed;
  }));
  if (results.includes(false)) process.exit(1);
}
