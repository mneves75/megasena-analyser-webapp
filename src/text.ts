/** What the site tells machines: `/sitemap.xml` for search engines, `/llms.txt` for language models. */
import { sitemap, years, type Archive } from './archive';
import { contests, date, dezenas, senaOutcome } from './format';
import { NAME, url } from './page';

export function sitemapXml(archive: Archive): string {
  const { archive: { lastDrawDate }, draws, years: yearPages, megaDaViradaLastModified } = sitemap(archive);
  const entries: [path: string, lastModified?: string | null][] = [
    ...['/', '/resultados', '/numeros', '/dashboard', '/dashboard/statistics'].map((path): [string, string] => [path, lastDrawDate]),
    ['/mega-da-virada', megaDaViradaLastModified],
    ...['/dashboard/generator', '/about', '/terms', '/privacy', '/privacy/direitos'].map((path): [string] => [path]),
    ...yearPages.map(({ year, lastModified }): [string, string] => [`/resultados/${year}`, lastModified]),
    ...Array.from({ length: 60 }, (_, index): [string, string] => [`/numeros/${index + 1}`, lastDrawDate]),
    ...draws.map(({ contestNumber, lastModified }): [string, string] => [`/concurso/${contestNumber}`, lastModified]).toReversed(),
  ];
  const items = entries.map(([path, lastModified]) => (
    `<url><loc>${url(path)}</loc>${lastModified ? `<lastmod>${lastModified}</lastmod>` : ''}</url>`));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items.join('\n')}\n</urlset>\n`;
}

export function llmsText(archive: Archive): string {
  const latest = archive.at(-1)!;
  const contest = latest.contestNumber;
  const lastYear = years(archive)[0]!.year;
  const firstYear = years(archive).at(-1)!.year;

  return `# ${NAME}

> Arquivo público e gratuito com os resultados oficiais de todos os concursos da Mega-Sena (fonte: CAIXA Econômica Federal), estatísticas descritivas de cada número de 1 a 60 e um gerador de apostas por orçamento. Não há previsão: a Mega-Sena é aleatória e cada concurso é independente.

Dados até o concurso ${contest} (${date(latest.drawDate)}): ${dezenas(latest.numbers)}. ${senaOutcome(latest)} O arquivo tem ${contests(archive.length)}, de ${firstYear} a ${lastYear}. A base é atualizada periodicamente, não em tempo real.

## Resultados

- [Resultados da Mega-Sena](${url('/resultados')}): último concurso, últimos sorteios e arquivo por ano.
- [Concurso ${contest}](${url(`/concurso/${contest}`)}): dezenas, ganhadores e prêmios por faixa, e análise do sorteio mais recente do arquivo.
- Cada concurso tem uma página em ${url('/concurso/')}{número}, de 1 a ${contest}.
- Cada ano tem uma página em ${url('/resultados/')}{ano}, de ${firstYear} a ${lastYear}.
- [Mega da Virada](${url('/mega-da-virada')}): dezenas, ganhadores e prêmios de todas as edições desde 2009, e as regras oficiais do concurso especial de fim de ano.

## Números

- [Números de 1 a 60](${url('/numeros')}): frequência, posição no ranking e atraso de cada número.
- Cada número tem uma página em ${url('/numeros/')}{1 a 60} com frequência, atraso, intervalo médio, maior sequência sem sair e dezenas que mais saíram junto.

## Ferramentas

- [Estatísticas detalhadas](${url('/dashboard/statistics')}): frequências, atrasos, pares, paridade, primos e somas.
- [Gerador de apostas](${url('/dashboard/generator')}): distribui um orçamento entre apostas simples e múltiplas; não aumenta a chance de ganhar.

## Sobre

- [Metodologia e fonte dos dados](${url('/about')})
- [Termos de uso](${url('/terms')})
- [Política de privacidade](${url('/privacy')})
`;
}
