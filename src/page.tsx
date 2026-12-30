/** The frame around every page: what browsers and search engines read first, the header and the footer. */
import { raw } from 'hono/html';
import type { Child } from 'hono/jsx';
import { version } from '../package.json';
import { primaryDomain } from './domains.json';
import { Links, type Link } from './ui';

export const NAME = 'Mega-Sena Analyzer';
export const ORIGIN = `https://${primaryDomain}`;

/** A finished page. `path` is its one public address; an error page has none. */
export interface Page {
  path?: string;
  title: string;
  description: string;
  /** The page's name at the end of the trail, after its parents. */
  name?: string;
  parents?: readonly Link[];
  image?: { path: string; alt: string };
  /** What it describes to search engines besides its trail, as schema.org data. */
  data?: object;
  content: Child;
}

/** Text the page carries inside itself, so that one answer is all a browser needs. */
export interface Inline {
  styles: string;
  /** Runs before anything is drawn. */
  early: string;
  script: string;
  generator: string;
}

/** The browser starts on a link when it is pressed, before the finger is up. */
export const SPECULATION = JSON.stringify({ prerender: [{ where: { href_matches: '/*' }, eagerness: 'conservative' }] });

const NAVIGATION: readonly Link[] = [
  ['Resultados', '/resultados'],
  ['Números', '/numeros'],
  ['Painel', '/dashboard'],
  ['Estatísticas', '/dashboard/statistics'],
  ['Gerar apostas', '/dashboard/generator'],
  ['Sobre', '/about'],
];

const FOOTER: readonly Link[] = [
  ['Mega da Virada', '/mega-da-virada'],
  ['Termos de uso', '/terms'],
  ['Política de privacidade', '/privacy'],
  ['Direitos LGPD', '/privacy/direitos'],
];

export const url = (path: string) => new URL(path, ORIGIN).href;

const json = (data: object) => ({ __html: JSON.stringify(data).replaceAll('<', '\\u003c') });

const trail = ({ path, name, parents = [] }: Page): readonly Link[] => (path && name ? [['Início', '/'], ...parents, [name, path]] : []);

function breadcrumbs(links: readonly Link[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: links.map(([name, path], index) => ({ '@type': 'ListItem', position: index + 1, name, item: url(path) })),
  };
}

/** What a link to the page looks like in a search result or a message. */
function Sharing({ path, page }: { path: string; page: Page }) {
  const image = page.image ?? { path: '/og-default.png', alt: `${NAME}: resultados e estatísticas da Mega-Sena` };
  return (
    <>
      <link rel="canonical" href={url(path)} />
      <meta property="og:type" content="website" />
      <meta property="og:locale" content="pt_BR" />
      <meta property="og:site_name" content={NAME} />
      <meta property="og:url" content={url(path)} />
      <meta property="og:title" content={page.title} />
      <meta property="og:description" content={page.description} />
      <meta property="og:image" content={url(image.path)} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content={image.alt} />
      <meta name="twitter:card" content="summary_large_image" />
    </>
  );
}

function Head({ page, inline, analytics = false }: { page: Page; inline: Inline; analytics?: boolean | undefined }) {
  const links = trail(page);
  return (
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
      <meta name="text-scale" content="scale" />
      <title>{page.title}</title>
      <link rel="preload" href="/fonts/archivo-1.woff2" as="font" type="font/woff2" crossorigin="" />
      {analytics && (
        <>
          <script defer src="/_glass/s.js" referrerpolicy="no-referrer" fetchpriority="low" />
          <script defer src="/glass-boot.js" referrerpolicy="no-referrer" fetchpriority="low" />
        </>
      )}
      <script dangerouslySetInnerHTML={{ __html: inline.early }} />
      <style dangerouslySetInnerHTML={{ __html: inline.styles }} />
      <meta name="description" content={page.description} />
      <meta name="robots" content="max-image-preview:large" />
      <meta name="format-detection" content="telephone=no" />
      <meta name="theme-color" content="#fafbfc" media="(prefers-color-scheme:light)" />
      <meta name="theme-color" content="#0e1316" media="(prefers-color-scheme:dark)" />
      <link rel="icon" href="/icon.png" type="image/png" />
      <link rel="apple-touch-icon" href="/apple-icon.png" />
      <link rel="manifest" href="/manifest.json" />
      {page.path && <Sharing path={page.path} page={page} />}
      {links.length > 0 && <script type="application/ld+json" dangerouslySetInnerHTML={json(breadcrumbs(links))} />}
      {page.data && <script type="application/ld+json" dangerouslySetInnerHTML={json({ '@context': 'https://schema.org', ...page.data })} />}
    </head>
  );
}

function Header({ page }: { page: Page }) {
  const parents = page.parents?.map(([, path]) => path) ?? [];
  const section = NAVIGATION.find(([, path]) => path === page.path) ?? NAVIGATION.find(([, path]) => parents.includes(path));
  return (
    <header class="top">
      <a class="brand" href="/" translate="no">{NAME}</a>
      <button type="button" class="menu" popovertarget="menu">Menu</button>
      <nav id="menu" popover="auto" aria-label="Navegação principal">
        {NAVIGATION.map((link) => {
          const [name, path] = link;
          return <a href={path} aria-current={link === section ? (path === page.path ? 'page' : 'true') : undefined}>{name}</a>;
        })}
      </nav>
      <button type="button" id="theme" aria-label="Alternar tema" />
    </header>
  );
}

const Trail = ({ links }: { links: readonly Link[] }) => (
  <nav class="trail" aria-label="Trilha de navegação">
    <ol>
      {links.map(([name, path], index) => (
        <li>{index < links.length - 1 ? <a href={path}>{name}</a> : <span aria-current="page">{name}</span>}</li>
      ))}
    </ol>
  </nav>
);

const Footer = () => (
  <footer>
    <Links label="Rodapé" links={FOOTER} />
    <p>
      <strong>Jogo responsável.</strong> Apostas em loterias são proibidas para menores de 18&nbsp;anos (ECA, art.&nbsp;81).
      Se o jogo virou um problema, ligue para o CVV no <a href="tel:188">188</a> (24h, gratuito) ou procure{' '}
      <a href="https://www.jogadoresanonimos.com.br">Jogadores Anônimos</a>. Veja também o{' '}
      <a href="https://www.gov.br/fazenda/pt-br/composicao/orgaos/secretaria-de-premios-e-apostas/jogo-responsavel">guia de jogo responsável do governo federal</a>.
    </p>
    <p>
      <strong>Aviso.</strong> Esta ferramenta é educacional e recreativa e não aumenta suas chances de ganhar: a
      Mega-Sena é um jogo de sorte, e todas as combinações têm a mesma probabilidade de serem sorteadas. Este projeto não
      é afiliado, patrocinado ou endossado pela Caixa Econômica Federal.
    </p>
    <p><small>{NAME} {version}</small></p>
  </footer>
);

export function Document({ page, inline, analytics = false }: { page: Page; inline: Inline; analytics?: boolean | undefined }) {
  const links = trail(page);
  return (
    <>
      {raw('<!doctype html>')}
      <html lang="pt-BR">
        <Head page={page} inline={inline} analytics={analytics} />
        <body>
          <a class="skip" href="#main">Pular para o conteúdo</a>
          <Header page={page} />
          <main id="main" tabindex={-1}>
            {links.length > 2 && <Trail links={links} />}
            {page.content}
          </main>
          <Footer />
          <script dangerouslySetInnerHTML={{ __html: inline.script }} />
          <script type="speculationrules" dangerouslySetInnerHTML={{ __html: SPECULATION }} />
        </body>
      </html>
    </>
  );
}
