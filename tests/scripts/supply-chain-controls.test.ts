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
  const nextJob = workflow.slice(contentStart).search(/\n  [a-z][a-z0-9-]*:\n/);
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

  it('só publica as tags Docker depois de escanear o digest construído', async () => {
    const workflow = await read('.github/workflows/ci-cd.yml');
    const buildJob = jobBlock(workflow, 'build');
    const securityJob = jobBlock(workflow, 'security');
    const publishJob = jobBlock(workflow, 'publish');
    const imageBuildStep = buildJob.slice(
      buildJob.indexOf('- name: Build Docker image by digest'),
      buildJob.indexOf('- name: Image digest')
    );

    expect(buildJob).toContain('digest: ${{ steps.build-push.outputs.digest }}');
    expect(buildJob).toContain('push-by-digest=true');
    expect(buildJob).toContain('name-canonical=true');
    expect(imageBuildStep).not.toContain('push: ${{ github.event_name !=');
    expect(imageBuildStep).not.toContain('tags: ${{ steps.meta.outputs.tags }}');

    expect(securityJob).toContain(
      'image-ref: ${{ env.REGISTRY }}/${{ env.IMAGE_NAME }}@${{ needs.build.outputs.digest }}'
    );
    expect(securityJob).toContain("exit-code: '1'");
    expect(securityJob).not.toContain(':latest');

    expect(publishJob).toContain('needs: [build, security]');
    expect(publishJob).toContain('docker buildx imagetools create');
    expect(publishJob).toContain('IMAGE_DIGEST: ${{ needs.build.outputs.digest }}');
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
    const workflow = await read('.github/workflows/ci-cd.yml');
    const secretsJob = jobBlock(workflow, 'secrets');

    expect(secretsJob).toContain('fetch-depth: 0');
    expect(secretsJob).toContain('bun run security:secrets');
    expect(secretsJob).toContain('bun run security:secrets:history');
  });

  it('mantém código do runtime Docker somente leitura para o usuário bun', async () => {
    const dockerfile = await read('Dockerfile');
    const compose = await read('docker-compose.yml');

    expect(dockerfile).toContain('chown bun:bun /app/db /app/logs');
    expect(dockerfile).toContain('chown bun:bun /app/.next/cache');
    expect(dockerfile).not.toContain('COPY --chown=bun:bun');
    expect(compose).toContain('cap_drop:');
    expect(compose).toContain('- ALL');
  });

  it('compila o Next.js com Node pinado sem executar o build no Bun estável', async () => {
    const packageJson = JSON.parse(await read('package.json')) as {
      scripts: Record<string, string>;
    };
    const workflow = await read('.github/workflows/ci-cd.yml');
    const deploy = await read('docs/DEPLOY.md');
    const e2eJob = jobBlock(workflow, 'e2e');
    const buildJob = jobBlock(workflow, 'build');
    const setupNode =
      'actions/setup-node@820762786026740c76f36085b0efc47a31fe5020 # v7.0.0';

    expect(packageJson.scripts['build']).toBe(
      'node node_modules/next/dist/bin/next build && bun run scripts/assert-standalone-clean.ts'
    );
    expect(packageJson.scripts['build']).not.toContain('bun --bun next build');

    // The pin must track .nvmrc, not a literal: CI compiled with one Node patch
    // behind the runtime image after the 22.23.4 security bump.
    const pinnedNode = (await read('.nvmrc')).trim();
    for (const job of [e2eJob, buildJob]) {
      expect(job).toContain(setupNode);
      expect(job).toContain(`node-version: ${pinnedNode}`);
    }
    // The deploy guide states the same pin; derived from .nvmrc so the doc cannot lag it.
    const pinnedMajor = pinnedNode.split('.')[0];
    expect(deploy).toContain(
      `Node.js \`>= ${pinnedMajor}.0.0\` na máquina que compila o Next.js (CI fixa \`${pinnedNode}\`)`
    );
    expect(packageJson.engines.node).toBe(`>=${pinnedMajor}.0.0 <${Number(pinnedMajor) + 1}.0.0`);
  });

  it('compila as dependências Docker com o Node de .nvmrc, pinado por digest', async () => {
    const dockerfile = await read('Dockerfile');
    const pinnedNode = (await read('.nvmrc')).trim();
    const from = /^FROM node:(\S+?)-alpine@sha256:[0-9a-f]{64} AS deps$/m.exec(dockerfile);
    expect(from?.[1]).toBe(pinnedNode);
  });

  it('só isenta da trustPolicy versões presentes no lockfile', async () => {
    // A stale exclusion silently exempts a future reinstall of that version.
    const workspace = await read('pnpm-workspace.yaml');
    const lockfile = await read('pnpm-lock.yaml');
    const block = /^trustPolicyExclude:\n((?: {2}- .+\n)+)/m.exec(workspace)?.[1] ?? '';
    const entries = [...block.matchAll(/- '([^']+)'/g)].map(match => match[1]!);
    expect(entries.length).toBeGreaterThan(0);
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

  it('empacota as dependências do CLI de backfill no Docker e nos tarballs', async () => {    const dockerfile = await read('Dockerfile');
    const deploy = await read('docs/DEPLOY.md');

    expect(dockerfile).toContain('COPY scripts/cli-args.ts ./scripts/cli-args.ts');
    expect(deploy.match(/scripts\/cli-args\.ts/g)).toHaveLength(2);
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
    const { readdir } = await import('node:fs/promises');
    const files = (await readdir(path.join(repoRoot, 'docs'), { recursive: true, withFileTypes: true }))
      .filter(entry => entry.isFile() && /\.(md|json)$/.test(entry.name))
      .map(entry => path.relative(repoRoot, path.join(entry.parentPath, entry.name)));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const text = await read(file);
      expect(text, file).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/);
      expect(text, file).not.toMatch(/[a-z0-9-]+\.workers\.dev/);
    }
  });
});
