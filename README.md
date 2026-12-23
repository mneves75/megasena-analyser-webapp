# Mega-Sena Analyzer

Análise estatística da Mega-Sena com um gerador de apostas por orçamento. Os resultados vêm da CAIXA. O site não prevê sorteios: cada concurso é independente.

## Como funciona

O site inteiro é um Worker da Cloudflare com um banco SQLite num Durable Object privado, `MegaSenaData`.

- `cloudflare/worker.ts` recebe as visitas. Ele descarta sondagens de scanners, serve as imagens e entrega as páginas pelo cache de borda, com um nonce de CSP novo em cada resposta.
- As páginas chegam prontas em HTML, sem hidratação (`src/server.tsx`). Um script pequeno cuida dos controles (`src/client.ts`), e o React só roda no navegador no gerador de apostas.
- `lib/api/handler.ts` contém a API inteira, que roda dentro do Durable Object. As páginas leem os dados por ela.
- `db/seed/draws.json` traz os concursos até o **3099** (15/12/2026). Ele preenche um banco vazio e, em produção, cada versão nova acrescenta os concursos que faltam.
- Em produção, o Durable Object também consulta a CAIXA todo dia às **06:00 UTC (03:00 de Brasília)**. A CAIXA pode recusar essa consulta; o procedimento confiável está em [Atualizar os sorteios de produção](docs/DEPLOY.md#atualizar-os-sorteios-de-produção).

Staging é um ambiente separado, bloqueia a indexação e não agenda trabalho. Contas, inventários e evidências de implantação ficam fora deste repositório público.

## Funcionalidades

- **Arquivo de resultados:** uma página por concurso (`/concurso/{número}`), por ano (`/resultados/{ano}`) e por número de 1 a 60 (`/numeros/{número}`), com análise própria e links entre elas
- **Mega da Virada:** todas as edições desde 2009 em `/mega-da-virada`, com prêmios, recordes, frequência das dezenas e as regras da CAIXA
- **Estatísticas:** frequência, atraso, pares, paridade, primos, somas, sequências e tendências, com o concurso e a data-base visíveis
- **Gerador de apostas:** cinco estratégias e quatro modos, com orçamento em pt-BR (`50,50` e `1.200,50`)
- **SEO técnico:** sitemap com `lastmod` fiel, canonical e Open Graph por página, JSON-LD, imagem social por concurso, `llms.txt`, e respostas 404 e 308 reais
- **Privacidade:** sem cadastro, cookies ou analytics de aquisição; endereços guardados só como pseudônimo

## Tecnologias

- TanStack Start e TanStack Router com React 19, sobre Vite 8 e `@cloudflare/vite-plugin`
- Cloudflare Workers e Durable Objects com SQLite; `bun:sqlite` nos scripts locais
- TypeScript 6 estrito, Tailwind CSS 4 com tokens semânticos, sem biblioteca de componentes nem de gráficos
- Vitest 5, ESLint 10, ast-grep, React Doctor e modelos formais em TLA+

## Primeiros passos

Você precisa de:

- **Node** na versão de `.nvmrc`, que roda o Vite e o Worker local
- **Bun >=1.4.2**, que roda os scripts
- **pnpm 12**, que instala as dependências (`corepack enable`)

```bash
pnpm install
cp .env.example .env.local
```

Preencha `IP_HASH_SECRET` em `.env.local` com o resultado de `openssl rand -hex 32`. Sem ele a API não responde. Depois:

```bash
bun run dev
```

Abra `http://localhost:3000`. O banco do site local é criado a partir do seed e fica em `.cloudflare/state`. Um banco local existente não recebe concursos novos do seed: apague essa pasta para recriá-lo.

Para ver o build em vez do servidor de desenvolvimento:

```bash
bun run build:cloudflare
bun run start --mode staging
```

## Comandos

### Desenvolvimento e verificação

| Comando | O que faz |
| --- | --- |
| `bun run dev` | Worker local com recarga, na porta 3000 |
| `bun run build:cloudflare` | Build de staging |
| `bun run build:cloudflare:production` | Build de produção |
| `bun run start` | Serve o último build |
| `bun run gate` | Todas as verificações obrigatórias; aceita nomes para rodar só algumas |
| `bun run lint`, `lint:fix`, `lint:ast` | ESLint, correção automática e regras estruturais |
| `bun run typecheck` | Tipos, sem gerar arquivos |
| `bun run format` | Prettier |
| `bun run test` | Vitest, com SQLite em memória; use `-- --run` para uma passada só |
| `bun run test:sqlite` | Análise de atraso no `bun:sqlite` em arquivo descartável |
| `bun run test:cloudflare` | Worker e Durable Object no `workerd` |
| `bun run test:formal` | Modelos TLA+ de `docs/formal` |
| `bun run test:argent` | Regressão do gerador em Chromium de 375 px |
| `bun run perf:pages` | Todas as páginas no Chromium: controles, bytes e mudanças de layout; exige o build de staging |
| `bun run doctor -- -y --no-telemetry --blocking error` | React Doctor |
| `bun run security:secrets`, `security:secrets:history` | Gitleaks na árvore e no histórico, via Docker |
| `bun run security:audit-exceptions` | Testes que sustentam as exceções do `pnpm audit` |

### Produção e dados pessoais

| Comando | O que faz |
| --- | --- |
| `bun run deploy:cloudflare:staging`, `deploy:cloudflare:production` | Build e deploy do alvo; exigem autorização |
| `bun run deploy:verify` | Confere versão e dados em `/api/health` público |
| `bun run security:csp:edge` | Confere se a CSP pública é exatamente a do app |
| `bun run seo:indexnow -- --contests N[,M] [--dry-run]` | Avisa o IndexNow das páginas que mudaram; exige `INDEXNOW_KEY` |
| `bun run privacy:subject -- --ip <ip> (--export \| --erase) [--dry-run] [--sql-out <arquivo>]` | Exporta ou elimina os registros de um titular ([LGPD](docs/LGPD-COMPLIANCE.md)) |

### Banco local dos scripts

Estes comandos usam `db/mega-sena.db` (ou `DATABASE_PATH`), que serve para preparar o seed. O site não lê esse arquivo.

| Comando | O que faz |
| --- | --- |
| `bun run db:migrate` | Cria ou atualiza o banco |
| `bun run db:import-draws db/seed/draws.json [--dry-run]` | Acrescenta os concursos do seed que faltam |
| `bun run db:pull -- --incremental --limit 20` | Busca na CAIXA os que faltam entre os 20 últimos |
| `bun run db:backfill-prizes` | Preenche só os dados de premiação ausentes |
| `bun run db:export-draws` | Regrava `db/seed/draws.json` |
| `bun run audit:prune`, `log:prune` | Eliminam registros antigos |
| `bun run scripts/optimize-db.ts` | Compacta e otimiza o arquivo |

Opções de `db:pull`:

- `--limit N`: os últimos N concursos. `--start N` e `--end N`: uma faixa. **Sem nenhuma delas, o comando consulta todos os concursos desde o primeiro**, o que demora, mesmo com `--incremental`.
- `--incremental`: não altera concursos já gravados. Sem ela, os existentes são atualizados.
- `--allow-partial`: aceita que faltem concursos no fim da faixa. Lacunas no meio continuam recusadas.

`db:backfill-prizes` grava em lotes e pode ser retomado. Ele aceita `--all`, `--limit N` e `--delay <ms>`.

## Verificação de UI com Argent

Com Argent e Google Chrome instalados no macOS, sirva o build de staging na porta 3117:

```bash
bun run build:cloudflare
bun run start --mode staging --port 3117
```

Em outro terminal, rode o fluxo principal duas vezes, sem alterar o YAML, e o do orçamento uma vez:

```bash
bun run test:argent
argent flow run qa-generator-ptbr-budget --platform chromium
```

O primeiro confirma 200 apostas e a faixa 61–80. O segundo confirma que `50,50` vira R$ 50,50 e oito apostas. Contraste, temas, avisos, largura e console precisam de inspeção em desktop e celular.

## Estrutura

```
├── cloudflare/        # Worker, Durable Object e a unidade que desliga staging
├── src/
│   ├── routes/        # Páginas, sitemap, robots, llms.txt e imagens sociais
│   ├── components/    # Arquivo de resultados e formulário do gerador
│   ├── lib/           # Leitura de dados, renderização e controles do site
│   ├── styles/        # Tokens de design e fonte
│   ├── server.tsx     # Renderização das páginas
│   └── client.ts      # Script de todas as páginas
├── components/        # Componentes compartilhados e figuras SVG
├── lib/
│   ├── analytics/     # Estatísticas e geração de apostas
│   ├── api/           # API, cliente da CAIXA e cache de respostas
│   ├── cloudflare/    # Cache de borda e acesso ao Durable Object
│   ├── security/      # CSP, pseudonimização e guarda de scanners
│   └── ...            # SEO, imagens sociais, máquinas de estado, textos
├── db/                # Migrações e seed público
├── scripts/           # Comandos de linha
├── tests/             # Testes
└── docs/              # Deploy, segurança, privacidade, cache e modelos formais
```

## Estratégias e modos

- **Aleatório** (`random`): números ao acaso
- **Quentes** (`hot_numbers`): os mais sorteados
- **Frios** (`cold_numbers`): os menos sorteados
- **Balanceado** (`balanced`): mistura de quentes e frios
- **Fibonacci** (`fibonacci`): baseado na sequência de Fibonacci

Os modos são `simple_only` (**Apenas Simples** na interface), `multiple_only`, `mixed` e `optimized`. Nenhuma estratégia aumenta a chance de ganhar.

## API

Todas as respostas são JSON com `Cache-Control: no-store`. O limite é de 100 requisições por minuto por endereço IPv4 ou rede IPv6 `/64`.

| Rota | Conteúdo |
| --- | --- |
| `GET /api/health` | Estado do banco, versão e agendador |
| `GET /api/dashboard` | Dados do painel |
| `GET /api/statistics` | Estatísticas; seções extras com `delays`, `decades`, `pairs`, `parity`, `primes`, `sum`, `streaks` e `prize` iguais a `true` |
| `GET /api/trends` | Séries por período |
| `GET /api/draws` | Total, últimos 10 sorteios e resumo por ano |
| `GET /api/draws?year=2026` | Concursos do ano |
| `GET /api/draws?contest=3060` | Um concurso, com premiação e histórico das dezenas |
| `GET /api/draws?view=mega-da-virada` | Edições da Mega da Virada |
| `GET /api/numbers` | Frequência, ranking e atraso dos 60 números |
| `GET /api/numbers?n=10` | Perfil de um número |
| `GET /api/sitemap` | Concursos e anos do sitemap |
| `POST /api/generate-bets` | Gera apostas |

Parâmetros inválidos recebem `400`; concurso ou ano inexistente, `404`.

`/api/health` responde `healthy` quando o banco tem sorteios, mesmo que a atualização diária esteja falhando. O campo `scheduler.lastRefresh` informa a última tentativa; veja [Atualização diária e saúde](docs/DEPLOY.md#atualização-diária-e-saúde).

Exemplo de geração:

```json
{
  "budget": 100,
  "strategy": "balanced",
  "mode": "optimized"
}
```

A resposta traz `success` e `data`, com `bets` (números, custo e tipo de cada aposta), `totalCost`, `remainingBudget`, `budgetUtilization`, `totalNumbers`, `strategy`, `mode` e `summary`.

## Segurança e privacidade

- CSP com nonce por requisição, sem `unsafe-inline`; detalhes em [SECURITY.md](docs/SECURITY.md)
- Endereços guardados só como HMAC-SHA-256 com sal rotativo
- Auditoria por 400 dias e logs por 30 dias
- Política pública em `/privacy` ([fonte](docs/PRIVACY.md)) e direitos do titular em `/privacy/direitos`
- Governança em [LGPD-COMPLIANCE.md](docs/LGPD-COMPLIANCE.md) e [plano de resposta a incidente](docs/INCIDENT-RESPONSE.md)
- Canal de privacidade: `privacidade@megasena-analyzer.com.br`

As regras para crawlers e a medição de citações estão em [CHATGPT-SEARCH.md](docs/CHATGPT-SEARCH.md).

## Deploy

O deploy é manual. Configuração, publicação, atualização dos sorteios, restauração e domínios estão em [DEPLOY.md](docs/DEPLOY.md).

## Contribuindo

1. Use Conventional Commits.
2. Ative o pre-commit uma vez por clone: `git config core.hooksPath .githooks`.
3. Rode `bun run gate` antes de enviar. Mudanças de UI também passam pelo Argent.
4. Atualize a documentação junto com o código. O contrato para agentes está em [AGENTS.md](AGENTS.md).

## Licença

Apache 2.0

## Aviso legal

Esta aplicação é apenas para fins educacionais e de análise estatística. Não garante resultados vencedores. Jogos de loteria são jogos de azar. Jogue com responsabilidade.
