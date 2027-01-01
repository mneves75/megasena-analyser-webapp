/**
 * Proves that an address serves this version of the site, whole and with nothing added on the way.
 *
 *   bun run deploy:verify [https://staging.example.com]
 */
import { createHash } from 'node:crypto';
import { version } from '../package.json';
import { draws } from '../src/archive';
import { primaryDomain, redirectDomains } from '../src/domains.json';

const DAY = 86_400_000;
const BROWSER = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

/** What is wrong at `base`, one sentence each. */
export async function verify(base: string): Promise<string[]> {
  const problems: string[] = [];
  const must = (holds: unknown, problem: string) => {
    if (!holds) problems.push(problem);
  };
  const get = (address: string, headers?: Record<string, string>) => fetch(new URL(address, base), {
    redirect: 'manual', signal: AbortSignal.timeout(15_000), headers: { 'User-Agent': BROWSER, 'Accept-Encoding': 'br', ...headers },
  });

  const health = await get('/api/health');
  // A firewall in front of the site says nothing about the site.
  if (health.status !== 200) return [`/api/health respondeu HTTP ${health.status}; nada mais foi verificado.`];
  const { version: served, database } = await health.json<{ version: string; database: { lastContestNumber: number } }>();
  must(served === version, `A versão no ar é ${served}, e não ${version}.`);
  must(database.lastContestNumber === draws.length, `O último concurso no ar é ${database.lastContestNumber}, e não ${draws.length}.`);

  const page = await get('/');
  const { headers } = page;
  const html = await page.text();
  const policy = headers.get('Content-Security-Policy') ?? '';
  must(page.status === 200, `/ respondeu HTTP ${page.status}.`);
  must(policy.startsWith("default-src 'none'") && !policy.includes('unsafe'), 'A CSP não é a do site.');
  const inline = [...html.matchAll(/<(?:script|style)(?<attributes>[^>]*)>(?<code>.*?)<\/(?:script|style)>/gs)].map(({ groups }) => groups!);
  must(inline.length > 0 && inline.every(({ attributes, code }) => attributes!.includes('ld+json')
    || (code === '' && (attributes!.includes('src="/_glass/s.js"') || attributes!.includes('src="/glass-boot.js"')))
    || (!attributes!.includes('src=') && policy.includes(createHash('sha256').update(code!).digest('base64')))), 'A página tem código que não é do site.');
  const hasGlass = inline.some(({ attributes, code }) => code === '' && attributes!.includes('src="/_glass/s.js"'));
  const hasBoot = inline.some(({ attributes, code }) => code === '' && attributes!.includes('src="/glass-boot.js"'));
  const expectAnalytics = new URL(base).hostname === primaryDomain;
  must(
    hasGlass === expectAnalytics && hasBoot === expectAnalytics,
    expectAnalytics ? 'A página de produção não inclui os scripts de medição.' : 'A página fora de produção inclui scripts de medição.',
  );
  must(!headers.has('Set-Cookie'), 'A resposta grava um cookie.');
  must(headers.get('Cache-Control')?.includes('no-transform'), 'Cache-Control deixa a Cloudflare alterar a página.');
  must((await get('/', { 'If-None-Match': headers.get('ETag') ?? '' })).status === 304, 'Uma segunda visita baixa a página de novo.');
  must(headers.get('Content-Encoding') === 'br', 'A página não chega comprimida.');
  // Staging must stay out of search engines, and everything else in them.
  must(new URL(base).hostname.startsWith('staging.') === headers.has('X-Robots-Tag'), 'X-Robots-Tag é o do outro ambiente.');

  const contact = await get('/.well-known/security.txt');
  const expires = Date.parse(/^Expires: (.+)$/m.exec(await contact.text())?.[1] ?? '');
  must(expires > Date.now() + 30 * DAY, 'security.txt vence em menos de 30 dias.');

  const boot = await get('/glass-boot.js');
  must(boot.status === 200
    && (boot.headers.get('Content-Type')?.startsWith('application/javascript') ?? false)
    && boot.headers.get('X-Content-Type-Options') === 'nosniff', '/glass-boot.js não chega como script com nosniff.');

  // Cloudflare serves these without the app.
  const files = [...new Bun.Glob('**/[!_]*').scanSync({ cwd: `${import.meta.dirname}/../public`, dot: true })];
  const wrong = await Promise.all(files.map(async (file) => {
    const { status, headers: own } = await get(`/${file}`);
    const kept = own.get('Cache-Control')?.includes('immutable') ?? false;
    return status !== 200 || own.get('X-Content-Type-Options') !== 'nosniff' || kept !== file.startsWith('fonts/') ? [file] : [];
  }));
  must(wrong.flat().length === 0, `Não chegam como public/_headers manda: ${wrong.flat().join(', ')}.`);

  if (base.startsWith('https:')) must(headers.get('Strict-Transport-Security')?.includes('max-age=31536000'), 'Falta HSTS.');
  if (new URL(base).hostname === primaryDomain) {
    await Promise.all(redirectDomains.map(async (alias) => {
      const address = '/numeros/7?a=b';
      try {
        const moved = await get(`https://${alias}${address}`);
        must(moved.status === 301 && moved.headers.get('Location') === `https://${primaryDomain}${address}`, `${alias} não leva ao mesmo endereço no domínio principal.`);
      } catch (error) {
        // A domain that expired, or a connection that dropped: the others are still judged.
        problems.push(`${alias} não respondeu (${String(error)}).`);
      }
    }));
  }
  return problems;
}

if (import.meta.main) {
  const base = process.argv[2] ?? `https://${primaryDomain}`;
  const problems = await verify(base);
  const age = Math.floor((Date.now() - Date.parse(draws.at(-1)!.drawDate)) / DAY);
  if (age > 21) console.warn(`Atenção: o último concurso tem ${age} dias. Rode bun run draws:pull e publique.`);
  problems.forEach((problem) => console.error(problem));
  if (problems.length > 0) process.exit(1);
  console.log(`${base} serve a versão ${version}, até o concurso ${draws.length}.`);
}
