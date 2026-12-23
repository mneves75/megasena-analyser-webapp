#!/usr/bin/env bun
/**
 * Confere se a borda pública entrega a CSP que o app monta: a mesma política,
 * com um nonce novo a cada resposta e igual ao do HTML.
 *
 *   PRODUCTION_BASE_URL=https://example.com bun run security:csp:edge
 */
import siteDomains from '../lib/site-domains.json';
import { buildApiSecurityHeaders, buildCsp } from '../lib/security/csp';

export interface EdgeResponse {
  status: number;
  csp: string | null;
  html: string;
}

const nonceIn = (csp: string | null): string | undefined => /'nonce-([^']+)'/.exec(csp ?? '')?.[1];

export function findCspProblems(first: EdgeResponse, second: EdgeResponse, api: EdgeResponse): string[] {
  // The edge's own refusal carries none of the app's headers: it says nothing about the policy.
  const refused = [first, second, api].find(({ status }) => status !== 200);
  if (refused) return [`A borda respondeu HTTP ${refused.status}; a CSP não foi avaliada.`];

  const problems: string[] = [];
  const nonce = nonceIn(first.csp);
  if (!nonce || first.csp !== buildCsp({ nonce })) {
    problems.push(`A CSP da página não é a do app: ${first.csp ?? '(ausente)'}`);
  } else {
    if (nonce === nonceIn(second.csp)) problems.push('Duas respostas usaram o mesmo nonce.');
    const scripts = first.html.match(/<script\b[^>]*>/g) ?? [];
    // Cloudflare may add a script of its own, without a nonce; the policy blocks it.
    if (!scripts.some((tag) => tag.includes(`nonce="${nonce}"`))) problems.push('O nonce do HTML não é o da CSP: a página fica sem scripts.');
  }
  if (api.csp !== buildApiSecurityHeaders()['Content-Security-Policy']) {
    problems.push(`A CSP da API não é a do app: ${api.csp ?? '(ausente)'}`);
  }
  return problems;
}

if (import.meta.main) {
  const base = process.env['PRODUCTION_BASE_URL'] || `https://${siteDomains.primaryDomain}`;
  const read = async (path: string): Promise<EdgeResponse> => {
    const response = await fetch(new URL(path, base), { redirect: 'manual', signal: AbortSignal.timeout(10_000) });
    return { status: response.status, csp: response.headers.get('content-security-policy'), html: await response.text() };
  };
  const problems = findCspProblems(await read('/'), await read('/'), await read('/api/health'));
  for (const problem of problems) console.error(`FALHA: ${problem}`);
  if (problems.length > 0) {
    console.error('Procure no painel da Cloudflare uma regra que defina Content-Security-Policy (Transform Rules ou Page Shield).');
    process.exit(1);
  }
  console.log(`OK: ${base} entrega a CSP do app, com um nonce novo a cada resposta.`);
}
