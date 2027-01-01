# Mega-Sena Analyzer

Resultados e estatísticas de todos os concursos da Mega-Sena, com um gerador de apostas por orçamento. Os dados são da CAIXA. O site não prevê sorteios: cada concurso é independente.

No ar em [megasena-analyzer.com.br](https://megasena-analyzer.com.br).

## Como funciona

O site é um Worker da Cloudflare que leva o arquivo de sorteios dentro dele. Cada página é calculada a partir desse arquivo quando alguém a pede, em cerca de 1 ms. Não há banco de dados, cache nem agendador nesse caminho.

```text
data/draws.txt ─> src/archive.ts ─> src/stats.ts ─> src/pages/*.tsx ─> HTML
 um concurso por linha      leitura         contas          páginas
```

- **Páginas:** HTML pronto, feito com [Hono](https://hono.dev). Estilos e scripts vão dentro da página, então uma visita baixa a página e uma fonte: cerca de 15 KB.
- **Gerador:** roda inteiro no navegador. O orçamento e as apostas não saem dele.
- **Privacidade:** sem cadastro e sem cookies. Em produção, há medição de audiência própria e sem cookies (`/_glass`), sem identificadores pessoais, gravação de sessão ou cliques. Os registros que as versões 1 e 2 deixaram são apagados no prazo publicado ([LGPD](docs/LGPD-COMPLIANCE.md)).
- **Concursos novos:** entram no arquivo com `bun run draws:pull` e chegam ao site com uma nova versão ([como publicar](docs/DEPLOY.md)).

## Rodar no seu computador

Você precisa de [Bun](https://bun.sh) 1.5 ou mais novo, [Node](https://nodejs.org) 22.18 ou mais novo e [pnpm](https://pnpm.io) 12 (`corepack enable`).

```bash
pnpm install
bun run dev
```

Abra `http://localhost:3000`. O aviso sobre `IP_HASH_SECRET` pode ser ignorado: o segredo só serve para localizar os registros antigos.

## Comandos

| Comando | O que faz |
| --- | --- |
| `bun run dev` | O site com recarga automática |
| `bun run gate` | Tudo o que precisa passar antes de publicar, ao mesmo tempo. Aceita nomes: `bun run gate lint tests` |
| `bun run lint`, `typecheck`, `test` | oxlint, TypeScript e os testes de unidade |
| `bun run test:site` | O site construído, num navegador: cada página e cada uso, no celular e no computador. Precisa do Google Chrome instalado e de `bun run build:cloudflare:production` antes |
| `bun run test:formal` | Os modelos TLA+ de `specs/` |
| `bun run draws:pull` | Acrescenta a `data/draws.txt` os concursos que a CAIXA publicou |
| `bun run deploy:verify` | Confere o que está no ar |
| `bun run privacy:subject` | Conta, exporta ou apaga os registros antigos de uma pessoa ([LGPD](docs/LGPD-COMPLIANCE.md)) |
| `bun run scripts/pictures.ts` | Redesenha os ícones e as peças dos cards sociais |
| `uv run --no-project scripts/font.py` | Recorta a fonte |

## Estrutura

```text
data/draws.txt     Todos os concursos, um por linha
src/
  archive.ts       Leitura do arquivo e consultas por concurso, ano e número
  stats.ts         Estatísticas
  generator.ts     Divisão do orçamento e escolha das dezenas
  pages/           Uma função por página
  ui.tsx           Peças que as páginas dividem
  page.tsx         O documento em volta de cada página
  app.tsx          Endereços, cabeçalhos e segurança
  api.ts           API pública
  text.ts          sitemap.xml e llms.txt
  og.ts            Cards sociais
  client/          Scripts do navegador
  styles.css       Todo o visual
  retention.ts     Eliminação dos registros antigos
scripts/           Sorteios, publicação, pedidos de titulares, imagens e fonte
tests/             Testes de unidade; em site/, o site num navegador
specs/             Modelos TLA+
cloudflare/        Desligamento do ambiente de staging
docs/              Publicação, segurança, LGPD, incidentes e busca
```

## Gerador de apostas

Quatro divisões do orçamento (otimizada, só simples, mista e uma múltipla) e cinco escolhas de dezenas (balanceada, quentes, frias, aleatória e Fibonacci). A otimizada cobre o máximo de dezenas, depois gasta o máximo do orçamento e depois usa o mínimo de apostas; aceita de R$ 6,00 a R$ 20.000,00. A mista e a múltipla vão até R$ 100.000,00, e só simples, até R$ 1.200,00: são no máximo 200 apostas. Duas apostas nunca têm seis dezenas em comum, porque o mesmo jogo seria pago duas vezes. Nenhuma opção aumenta a chance de ganhar.

## API

Só leitura, em JSON, sem chave. As respostas valem até a próxima versão do site: envie de volta o `ETag` em `If-None-Match` e receba `304` enquanto nada mudou.

| Endereço | Conteúdo |
| --- | --- |
| `/api/draws` | Total, últimos dez sorteios e resumo por ano |
| `/api/draws?year=2026` | Concursos de um ano |
| `/api/draws?contest=3060` | Um concurso, com a premiação e o histórico das dezenas |
| `/api/draws?view=mega-da-virada` | Edições da Mega da Virada |
| `/api/numbers` | Frequência, posição e atraso dos 60 números |
| `/api/numbers?n=10` | Um número |
| `/api/statistics` | Estatísticas; `delays`, `decades`, `pairs`, `parity`, `primes`, `sum`, `streaks` e `prize` iguais a `true` acrescentam seções |
| `/api/trends?numbers=5,10` | Séries por período (`period`) |
| `/api/dashboard` | Dados do painel |
| `/api/sitemap` | Concursos e anos com a data da última mudança |
| `/api/health` | Versão, último concurso e próxima limpeza dos registros antigos |

Parâmetro inválido recebe `400`; concurso ou ano que não existe, `404`. O corpo de um erro é `{"success": false, "error": "…"}`.

## Contribuir

1. Ative a verificação antes de cada commit, uma vez por clone: `git config core.hooksPath .githooks`.
2. Use [Conventional Commits](https://www.conventionalcommits.org/pt-br/).
3. Rode `bun run gate` antes de enviar.

As regras do código estão em [AGENTS.md](AGENTS.md) e as do visual, em [DESIGN.md](DESIGN.md). Para relatar uma falha de segurança, veja [SECURITY.md](docs/SECURITY.md).

## Licença

[Apache 2.0](LICENSE). A fonte Archivo tem a licença [OFL 1.1](https://openfontlicense.org).

Projeto independente, sem vínculo com a CAIXA. Loteria é jogo de azar: jogue com responsabilidade, a partir dos 18 anos.
