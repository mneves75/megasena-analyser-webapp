// @vitest-environment node

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = process.cwd();

function read(relativePath: string): Promise<string> {
  return readFile(path.join(repoRoot, relativePath), 'utf8');
}

function jobBlock(workflow: string, jobName: string): string {
  const marker = `\n  ${jobName}:\n`;
  const start = workflow.indexOf(marker);
  expect(start, `job ${jobName} ausente do workflow`).toBeGreaterThanOrEqual(0);

  const contentStart = start + marker.length;
  const nextJob = workflow.slice(contentStart).search(/\n {2}[a-z][a-z0-9-]*:\n/);
  const end = nextJob === -1 ? workflow.length : contentStart + nextJob;
  return workflow.slice(start + 1, end);
}

describe('controles de supply chain', () => {
  it('a action de Bun recebe o arquivo de versão pelo ambiente, nunca interpolado no script', async () => {
    const action = await read('.github/actions/setup-bun-pinned/action.yml');
    // Each `run: |` body: the lines indented deeper than its `run:` key.
    const scripts = [...action.matchAll(/^( +)run: \|\n((?:\1 +.*\n?)+)/gm)].map((match) => match[2]);
    expect(scripts).toHaveLength(2);
    for (const script of scripts) expect(script).not.toContain('${{');
    expect(action.match(/BUN_VERSION_FILE: \$\{\{ inputs\.bun-version-file \}\}/g)).toHaveLength(2);
  });

  it('executa somente o React Doctor instalado pelo lockfile', async () => {
    const packageJson = JSON.parse(await read('package.json')) as {
      scripts: Record<string, string>;
    };
    const hook = await read('.githooks/pre-commit');

    expect(packageJson.scripts['doctor']).toBe('./node_modules/.bin/react-doctor');
    expect(hook).toContain('./node_modules/.bin/react-doctor');
    expect(hook).toContain('pnpm install --frozen-lockfile');
    expect(hook).not.toContain('react-doctor@latest');
    expect(hook).not.toContain('pnpm dlx');
    expect(hook).not.toContain('npx ');
    expect(hook).not.toContain('command -v react-doctor');
  });

  it('fixa os dois scanners Gitleaks pelo mesmo digest e remove sua rede', async () => {
    const pinModule = await read('scripts/security-tool-images.ts');
    const workingTreeScanner = await read('scripts/scan-secrets.ts');
    const historyScanner = await read('scripts/scan-secret-history.ts');
    const expectedImage =
      'ghcr.io/gitleaks/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f';

    expect(pinModule).toContain('export const GITLEAKS_IMAGE =');
    expect(pinModule).toContain(`'${expectedImage}'`);

    for (const scanner of [workingTreeScanner, historyScanner]) {
      expect(scanner).toContain("import { GITLEAKS_IMAGE } from './security-tool-images';");
      expect(scanner).toContain("'--network=none'");
      expect(scanner).not.toContain("const GITLEAKS_IMAGE = '");
    }
  });

  it('mantém a regra ast-grep de imagem mutável no pre-commit', async () => {
    const packageJson = JSON.parse(await read('package.json')) as {
      scripts: Record<string, string>;
    };
    const config = await read('sgconfig.yml');
    const rule = await read('ast-grep-rules/no-mutable-gitleaks-image.yml');
    const hook = await read('.githooks/pre-commit');

    expect(config).toContain('ruleDirs:');
    expect(config).toContain('- ast-grep-rules');
    expect(rule).toContain('id: no-mutable-gitleaks-image');
    expect(rule).toContain('severity: error');
    expect(packageJson.scripts['lint:ast']).toBe('ast-grep scan --config sgconfig.yml');
    expect(hook).toContain('"./node_modules/.bin/ast-grep" scan --config sgconfig.yml');
  });

  it('usa a interface staged atual do Gitleaks no pre-commit', async () => {
    const hook = await read('.githooks/pre-commit');

    expect(hook).toContain('gitleaks git --staged --redact');
    expect(hook).not.toContain('gitleaks protect');
  });

  it('bloqueia segredos na árvore e em todo o histórico alcançável', async () => {
    const workflow = await read('.github/workflows/cloudflare.yml');
    const qualityJob = jobBlock(workflow, 'quality-security');

    expect(qualityJob).toContain('fetch-depth: 0');
    expect(qualityJob).toContain('bun run security:secrets');
    expect(qualityJob).toContain('bun run security:secrets:history');
  });

  it('compila o bundle Vite/Cloudflare com o Node pinado em .nvmrc', async () => {
    const packageJson = JSON.parse(await read('package.json')) as {
      scripts: Record<string, string>;
      engines: { node: string };
    };
    const workflow = await read('.github/workflows/cloudflare.yml');
    const qualityJob = jobBlock(workflow, 'quality-security');
    const testsJob = jobBlock(workflow, 'tests');
    const buildJob = jobBlock(workflow, 'build-workers');
    const setupNode =
      'actions/setup-node@820762786026740c76f36085b0efc47a31fe5020 # v7.0.0';

    expect(packageJson.scripts['build']).toBe('vite build');
    expect(packageJson.scripts['build:cloudflare:production']).toBe('vite build --mode production');

    const pinnedNode = (await read('.nvmrc')).trim();
    for (const job of [qualityJob, testsJob, buildJob]) {
      expect(job).toContain(setupNode);
      expect(job).toContain(`node-version: ${pinnedNode}`);
    }
    const pinnedMajor = pinnedNode.split('.')[0];
    expect(packageJson.engines.node).toBe(`>=${pinnedMajor}.0.0 <${Number(pinnedMajor) + 1}.0.0`);
  });

  it('só isenta da trustPolicy versões presentes no lockfile', async () => {
    // A stale exclusion silently exempts a future reinstall of that version.
    const workspace = await read('pnpm-workspace.yaml');
    const lockfile = await read('pnpm-lock.yaml');
    const block = /^trustPolicyExclude:\n((?: {2}- .+\n)+)/m.exec(workspace)?.[1] ?? '';
    const entries = [...block.matchAll(/- '([^']+)'/g)].map(match => match[1]!);
    // An empty parse is right only when the workspace declares no exclusion at all.
    expect(entries.length > 0).toBe(/^trustPolicyExclude:/m.test(workspace));
    for (const entry of entries) {
      expect(lockfile, `${entry} não está no pnpm-lock.yaml`).toMatch(new RegExp(`^ {2}'?${entry.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}[:(']`, 'm'));
    }
  });

  it('mantém os pins de segurança apenas onde o pnpm os aplica', async () => {
    // npm's `overrides` and the duplicate `patchedDependencies` were inert under
    // pnpm; keeping them let a CVE pin land in the authoritative-looking file
    // with no effect while pnpm-workspace.yaml drifted out of sync.
    const manifest = JSON.parse(await read('package.json')) as Record<string, unknown>;
    const workspace = await read('pnpm-workspace.yaml');

    expect(manifest['overrides']).toBeUndefined();
    expect(manifest['patchedDependencies']).toBeUndefined();
    expect(workspace).toMatch(/^overrides:$/m);
    expect(workspace).toMatch(/^patchedDependencies:$/m);
  });

  it('não permite segredo HMAC efêmero no runtime de produção', async () => {
    const server = await read('server.ts');
    const playwright = await read('playwright.config.ts');

    expect(server).not.toContain('IP_HASH_SECRET_AUTOGENERATE');
    expect(playwright).toContain("IP_HASH_SECRET: 'very-long-browser-token-0123456789'");
    expect(playwright).not.toContain('IP_HASH_SECRET_AUTOGENERATE');
  });
});

describe('repositório público', () => {
  it('não publica IDs de versão/deployment nem hosts workers.dev em docs/', async () => {
    // Only what Git would publish: docs/handoffs/ is ignored and holds private notes.
    const { execFileSync } = await import('node:child_process');
    const files = execFileSync(
      'git',
      ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--deduplicate', 'docs'],
      { cwd: repoRoot, encoding: 'utf8' }
    ).split('\0').filter(file => /\.(md|json)$/.test(file));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const text = await read(file);
      expect(text, file).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/);
      expect(text, file).not.toMatch(/[a-z0-9-]+\.workers\.dev/);
    }
  });
});
