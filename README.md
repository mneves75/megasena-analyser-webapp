# Mega-Sena Analyzer

Análise estatística avançada da Mega-Sena com gerador inteligente de apostas baseado em ciência de dados.

## Hospedagem e atualização diária

A partir da versão 2.0.0, o aplicativo executa frontend TanStack Start (`@tanstack/react-start` + `@tanstack/react-router` sobre `@cloudflare/vite-plugin`), API e banco SQLite em Workers/Durable Objects na Cloudflare, com atualização diária da CAIXA em produção, e apresenta o site como um anuário estatístico: cada sorteio aparece no volante completo de 60 dezenas com as seis sorteadas marcadas, e números, prêmios e frequências viram tabelas com fio fino e figuras SVG, com uma linha de fonte da CAIXA por página. Pedidos de acesso ou eliminação de dados (LGPD) são atendidos por titular com `bun run privacy:subject`. Produção e staging usam ambientes separados; staging bloqueia indexação e não agenda trabalho autônomo. O caminho legado Next.js/`vinext`/`standalone`/Docker foi aposentado na `2.0.0`. Veja os requisitos em [docs/DEPLOY.md](docs/DEPLOY.md). Contas, inventários e evidências de implantação ficam fora deste repositório público.

- `cloudflare/worker.ts` atende as páginas como HTML pronto, sem hidratação (`src/server.tsx`; React só roda no navegador no gerador), descarta sondagens de scanners (`lib/security/scanner-guard.ts`) antes do SSR/DO, serve PNGs estáticos via `ASSETS` com fallback PNG puro em TypeScript (`lib/og/contest-png.ts`, zero WASM) e encaminha `/api/*` ao Durable Object SQLite `MegaSenaData` pelo binding privado `DATA`.
- `lib/api/handler.ts` contém o contrato compartilhado da API; `server.ts` é o adaptador Bun local para scripts/testes. Contextos de banco e log isolam operações concorrentes.
- `cloudflare.config.ts` define staging/produção, o segredo `IP_HASH_SECRET` e habilita o agendador persistente somente em produção. O Durable Object agenda a atualização diária às **06:00 UTC (03:00 Brasília)**, sem depender de visitas ao site. Staging cancela alarmes existentes e permite refresh manual por RPC privado, sem retries autônomos.
- O cache de borda usa versão do aplicativo e revisão dos sorteios para imagens sociais, índices e páginas canônicas de concurso, número e ano sem query string. Cada HTML servido do cache recebe um nonce CSP novo em headers e corpo; o navegador continua recebendo `no-store`. Queries, cookies, autenticação, headers `x-tsr-*` e respostas comprimidas não entram no cache HTML.
- O seed público até o concurso **3065** inicializa somente um banco vazio (via import dinâmico sob demanda). Isso não comprova atualização recente da CAIXA.
- Após o aceite de produção e backup/restauração verificados, `cloudflare/staging-off/` desativa staging com resposta `410` e exclui seu namespace. O próximo release provisiona um banco novo; veja [o procedimento e suas condições](docs/DEPLOY.md#desligamento-isolado-de-staging).
- A ingestão consulta a CAIXA antes da transação, valida concursos e acrescenta sorteios/caches atomicamente, com idempotência e até três novas tentativas por alarmes persistidos.
- A próxima tentativa é persistida antes da chamada de rede. Sucesso ou esgotamento das três tentativas preservam o próximo ciclo diário; reinícios mantêm o horário e o orçamento. Falhas de armazenamento permanecem visíveis à plataforma. A retenção é configurável por ambiente, preservando os prazos da origem e os padrões 400/30 dias. Decisões e alternativas estão no [guia de deploy](docs/DEPLOY.md#decisão-reavaliada-operação-e-manutenção).

Use `bun run dev:cloudflare` para desenvolvimento Worker; `bun run build:cloudflare` para staging, `bun run build:cloudflare:production` para o artefato de produção e `bun run test:cloudflare` para a verificação local do runtime SQLite Durable Object. Esses checks somam evidência aos gates de cobertura, SQLite Bun e `react-doctor`. Argent Chromium verifica o candidato (`bun run test:argent` e `qa-generator-ptbr-budget`); deploy, backup e DNS seguem [docs/DEPLOY.md](docs/DEPLOY.md).

## Funcionalidades

- **Arquivo Público de Resultados**: Uma página por concurso (`/concurso/{número}`), por ano (`/resultados/{ano}`) e por número de 1 a 60 (`/numeros/{número}`), com análise própria de cada sorteio e links entre concursos, anos e números
- **Mega da Virada**: Todas as edições desde 2009 em `/mega-da-virada`, com prêmios, recordes, frequência das dezenas na Virada e as regras oficiais da CAIXA
- **SEO Técnico**: Sitemap gerado a partir do banco com `lastmod` fiel, canonical e Open Graph por página, JSON-LD encadeado (Organization, WebSite, WebPage, BreadcrumbList, Dataset), imagem social por concurso, `llms.txt` e respostas 404/308 reais para URLs inválidas ou com zeros à esquerda
- **Análise Estatística Completa**: Frequências, padrões e tendências históricas
- **Referência de Atualização Visível**: A página de estatísticas detalhadas informa claramente o concurso e a data-base exibidos
- **Números Quentes e Frios**: Identificação de números mais e menos sorteados
- **Gerador Inteligente de Apostas**: Múltiplas estratégias (aleatório, balanceado, Fibonacci, etc.)
- **Orçamento em pt-BR**: Valores como `50,50` e `1.200,50` preservam reais e centavos; erros esperados da geração permanecem legíveis em produção
- **Dashboard Interativo**: Visualização clara e moderna dos dados
- **Banco de Dados Local**: SQLite com dados históricos completos da CAIXA
- **Integração com API**: Conexão com a API oficial do Portal de Loterias da CAIXA
- **Segurança Reforçada**: CSP baseada em nonce por requisição na borda do Worker, CORS estrito, rate limiting e validação Zod no servidor

## Stack Tecnológica

- **Frontend**: TanStack Start (`@tanstack/react-start` + `@tanstack/react-router`), React 19.3.1 sobre `@cloudflare/vite-plugin`
- **Runtime**: Cloudflare Worker (`nodejs_compat`) em produção; Bun >=1.4.2 e Node 26 (`.nvmrc`) no desenvolvimento e CI
- **Banco de Dados**: SQLite Durable Object em produção; `bun:sqlite` em scripts locais e análises
- **Estilização**: Tailwind CSS 4.3.5 com tokens semânticos (`src/styles/globals.css`); sem biblioteca de componentes nem de gráficos
- **TypeScript**: Tipagem estrita em todo o projeto
- **Analytics**: Motor estatístico customizado + geração pure-TS de PNG Open Graph sem WASM

## Primeiros Passos

### Pré-requisitos

- **Bun >=1.4.2** (runtime obrigatório para SQLite nativo)
- **pnpm >=12** (gerenciador de dependências; ative com `corepack enable`)

### Instalação

1. Instalar dependências:

```bash
pnpm install
```

2. Executar migrações do banco de dados:

```bash
bun run db:migrate
```

3. Baixar dados de sorteios (opcional - baixa os últimos 100 sorteios):

```bash
bun run db:pull -- --limit 100
```

Ou baixar todo o histórico (pode levar vários minutos):

```bash
bun run db:pull
```

4. Iniciar servidor de desenvolvimento:

```bash
bun run dev
```

Acesse `http://localhost:3000` para ver a aplicação.

Para validar o runtime de produção local:

```bash
bun run build
bun run start
```

O repositório usa `bunfig.toml` com `run.noOrphans = true`, disponível no baseline Bun 1.4.2 (`.bun-ci-version`), para encerrar processos Bun filhos quando o processo pai morre. Os scripts de build Cloudflare (`build:cloudflare` / `build:cloudflare:production`) compilam via `cf` sobre `@cloudflare/vite-plugin` com a versão de Node definida em `.nvmrc`. Os scripts de supervisão esperam `process.exited` após `SIGTERM` e escalam para `SIGKILL` depois do período de graça; não use `proc.killed` como prova de encerramento.

## Comandos Disponíveis

- `bun run dev` - Iniciar servidor de desenvolvimento local (TanStack Start + API Bun)
- `bun run dev:cloudflare` - Iniciar Worker local via `cf dev`
- `bun run build` - Build Vite/TanStack Start (`vite build`)
- `bun run build:cloudflare` - Build de staging do Worker Cloudflare
- `bun run build:cloudflare:production` - Build de produção do Worker Cloudflare
- `bun run test:cloudflare` - Verificar runtime `workerd` + SQLite Durable Object (`MegaSenaData`)
- `bun run deploy:verify` - Validar que a produção pública em `/api/health` está saudável e na mesma versão de `package.json`
- `bun run security:csp:edge` - Validar que a borda pública não substitui a CSP nonce-based da aplicação e classificar o dono provável da sobrescrita; quando a CSP é compartilhada por home/API, imprime fingerprint curto, resumo de fontes e ações de remediação públicas; com `ORIGIN_BASE_URL`, compara uma origem direta sem imprimir a URL privada; com token read-only, diferencia zona inacessível de zona acessível sem regra candidata e pode executar Cloudflare Trace com simulação opt-in
- `bun run lint` - Executar ESLint (falha em warnings)
- `bun run lint:ast` - Executar regras estruturais de supply chain com ast-grep
- `bun run typecheck` - Verificar os tipos TypeScript sem emitir arquivos
- `bun run lint:fix` - Corrigir problemas de lint automaticamente
- `bun run format` - Formatar código com Prettier
- `bun run test` - Executar testes com Vitest (usa fallback de banco em memória)
- `bun run test:sqlite` - Executar os testes de atraso no `bun:sqlite` em arquivo; limpa apenas a fixture descartável `.tmp/e2e/delay-analysis-test.db`
- `bun run test:argent` - Reproduzir a geração de 200 apostas e a página 4 em Chromium de 375 px, usando Argent
- O fluxo `.argent/flows/qa-generator-ptbr-budget.yaml` verifica `50,50` como R$ 50,50 e oito apostas, sem inflar o orçamento. Reproduza-o com `argent flow run qa-generator-ptbr-budget --platform chromium`.
- `bun run doctor -- -y --no-telemetry --blocking error` - Executar o React Doctor instalado pelo lockfile
- `bun run security:secrets` - Escanear a árvore fonte limpa com Gitleaks via Docker
- `bun run security:secrets:history` - Escanear o histórico Git com relatório redigido em `.tmp/` e resumo de alcance por branch/tag
- `bun run db:migrate` - Executar migrações do banco de dados
- `bun run db:pull` - Baixar dados de sorteios da API CAIXA
- `bun run db:backfill-prizes` - Reidratar apenas as colunas de premiação dos sorteios já armazenados
- `bun run db:export-draws` - Atualizar o seed público versionado `db/seed/draws.json` a partir do banco local
- `bun run db:import-draws <seed.json> [--dry-run]` - Acrescentar a um banco vivo só os concursos que faltam, sem trocar o arquivo (ver `docs/DEPLOY.md`)
- `bun run seo:indexnow -- --contests N[,M] [--dry-run]` - Avisar o IndexNow (Bing e parceiros) das páginas que mudaram; exige `INDEXNOW_KEY`
- `bun run audit:prune` - Hard delete de logs de auditoria antigos (retenção)
- `bun run log:prune` - Hard delete de eventos de log antigos (retenção)
- `bun run privacy:subject -- --ip <ip> (--export | --erase) [--dry-run] [--sql-out <arquivo>]` - Exportar ou eliminar os registros de um titular (LGPD; exige `IP_HASH_SECRET`, ver `docs/LGPD-COMPLIANCE.md`)
- `bun scripts/optimize-db.ts` - Otimizar banco de dados (checkpoint WAL + VACUUM + ANALYZE)

## Scripts de Banco de Dados

O seed versionado inclui 3.065 concursos, até #3065 (01/10/2026). Para atualizar
somente os concursos posteriores ao último armazenado, o entry point legado
`bun run scripts/fetch-missing.ts` usa a mesma ingestão incremental, validação,
`DATABASE_PATH` e transação de `db:pull`.

### Opções de Download de Dados

```bash
# Baixar últimos N sorteios (substitui existentes)
bun run db:pull -- --limit 100

# Baixar últimos N sorteios (incremental - apenas novos)
bun run db:pull -- --limit 100 --incremental

# Baixar faixa específica
bun run db:pull -- --start 1 --end 500

# Baixar todos os sorteios (sem flags)
bun run db:pull

# Baixar todos incrementalmente (pula existentes)
bun run db:pull -- --incremental

# Aceitar explicitamente lacunas da CAIXA quando uma faixa parcial for aceitável
bun run db:pull -- --incremental --allow-partial
```

### Reidratação de premiação

`db:pull` reescreve todas as colunas de todos os concursos em uma transação única e
longa. Quando faltam apenas os dados de premiação — o caso de um banco carregado antes
do tratamento atual de `listaRateioPremio`/`faixa`, que faz a seção "Prêmios" exibir
`R$ 0,00` — use o backfill dedicado, que altera só as colunas de prêmio, commita em
lotes e é retomável:

As consultas HTTP e pausas acontecem fora da transação de escrita. Cada lote
já recebido é aplicado numa transação curta, permitindo logs/auditoria de outra
conexão durante a espera da CAIXA. Falhas de banco revertem o lote; falhas
sustentadas de rede preservam o progresso já recebido para retomada.

```bash
# Somente concursos sem dados de premiação
bun run db:backfill-prizes

# Refazer todos os concursos armazenados
bun run db:backfill-prizes -- --all

# Limitar a quantidade e ajustar o espaçamento entre requisições
bun run db:backfill-prizes -- --limit 100 --delay 500
```

**Modos:**

- **Padrão (Completo)**: Usa UPSERT com `ON CONFLICT ... DO UPDATE` - atualiza sorteios existentes preservando a linha
- **Incremental** (`--incremental`): Usa `ON CONFLICT ... DO NOTHING` - apenas adiciona novos sorteios, pula existentes
- **Parcial explícito** (`--allow-partial`): mantém sorteios baixados mesmo quando alguns concursos falham; sem essa flag, downloads de faixa falham fechados para evitar bases incompletas tratadas como sucesso

**Quando usar modo incremental:**

- Atualizações diárias/semanais para adicionar apenas novos sorteios
- Quando deseja preservar modificações manuais em sorteios existentes
- Para reduzir chamadas de API e tempo de processamento

### Otimização do Banco de Dados

Após baixar grandes quantidades de dados, otimize o banco para recuperar espaço e melhorar performance:

```bash
# Otimizar banco de dados (recomendado após grandes ingestões)
bun scripts/optimize-db.ts
```

Este script executa:

- **WAL Checkpoint**: Mescla Write-Ahead Log de volta ao arquivo principal do banco
- **VACUUM**: Recupera espaço não utilizado e compacta o banco
- **ANALYZE**: Atualiza estatísticas do otimizador de queries para melhor performance

**Quando executar:**

- Após download inicial de dados (`bun run db:pull`)
- Após baixar 100+ novos sorteios
- Semanalmente em ambientes de produção (via cron)
- Quando experimentar problemas de performance

## Build e Empacotamento

### Verificação de UI com Argent

Com Argent e Google Chrome instalados no macOS, sirva o build Worker via Miniflare (ou `cf dev`) na porta 3117 e execute `bun run test:argent` duas vezes sem alterar o YAML, além de `argent flow run qa-generator-ptbr-budget --platform chromium`. Cada execução abre um perfil novo em `.tmp/` e produz um relatório por etapa. O fluxo confirma 200 apostas e a faixa 61–80; contraste, tema claro/escuro, avisos LGPD/aleatoriedade, largura efetiva e console/CSP devem ser inspecionados em desktop e celular.

## Estrutura do Projeto

```
├── src/                    # Aplicação TanStack Start
│   ├── routes/            # Rotas de página e endpoints XML/TXT/OG
│   │   ├── index.tsx      # Página inicial
│   │   ├── dashboard/     # Dashboard, estatísticas e gerador de apostas
│   │   ├── resultados/    # Arquivo de resultados e páginas por ano
│   │   ├── concurso/      # Página e imagem OG PNG por concurso
│   │   ├── numeros/       # Frequência e atraso de cada número (1 a 60)
│   │   ├── mega-da-virada/# Todas as edições da Mega da Virada
│   │   └── *.ts(x)        # Sobre, privacidade, termos, sitemap.xml, robots.txt, llms.txt
│   ├── components/, lib/  # UI do arquivo, gerador, loaders *.server.ts e nonce CSP
│   ├── styles/globals.css # Design tokens Tailwind v4
│   ├── router.tsx, start.ts # Configuração do TanStack Router e Start
├── components/            # Componentes React compartilhados
│   ├── ui/               # `Button` escrito à mão
│   ├── figures.tsx       # Figuras SVG renderizadas no servidor
│   └── *.tsx             # Componentes customizados
├── lib/                   # Bibliotecas principais
│   ├── analytics/        # Estatísticas e geração de apostas
│   ├── og/               # Gerador PNG puro de imagens Open Graph (sem WASM)
│   ├── api/              # Cliente CAIXA, loader, contrato HTTP (`handler.ts`) e cache
│   ├── security/         # CSP, headers defensivos, guard de scanner e pseudonimização
│   ├── db.ts             # Utilitários do banco de dados
│   ├── constants.ts      # Constantes compartilhadas
│   └── utils.ts          # Funções auxiliares
├── cloudflare/            # Worker TanStack Start e Durable Object SQLite (`MegaSenaData`)
├── db/                    # Migrações SQLite e seed público (`db/seed/draws.json`)
├── docs/                  # DEPLOY, SECURITY, PRIVACY, LGPD, formal TLA+ e perf
├── server.ts              # Adaptador `/api/*` local em Bun (scripts/testes)
└── scripts/               # Scripts CLI (pull-draws, migrate, privacy, segurança)
```

## Estratégias de Geração de Apostas

1. **Aleatório (Random)**: Números completamente aleatórios
2. **Números Quentes (Hot Numbers)**: Baseado nos números mais sorteados
3. **Números Frios (Cold Numbers)**: Baseado nos números menos sorteados
4. **Balanceado (Balanced)**: Mix inteligente de números quentes e frios
5. **Fibonacci**: Baseado na sequência matemática de Fibonacci

## Schema do Banco de Dados

### Tabela `draws`

Armazena histórico completo de sorteios com:

- Número do concurso, data e números sorteados (1-6)
- Informações de prêmios para Sena, Quina e Quadra
- Dados de acumulação
- Flags de sorteios especiais

### Tabela `number_frequency`

Análise de frequência em cache para todos os números (1-60):

- Total de ocorrências
- Último concurso e data de sorteio

### Tabela `user_bets`

Rastreamento opcional de apostas geradas para análise futura.

## Configuração

Copie `.env.example` para `.env.local` e personalize:

```bash
# URL base usada pelas páginas do App Router para fetches server-side
NEXT_PUBLIC_BASE_URL=http://localhost:3000

# Porta exposta pelo servidor Bun (`server.ts`)
API_PORT=3201

# CORS: lista de origens permitidas (separadas por vírgula)
ALLOWED_ORIGINS=http://localhost:3000,http://localhost:3002

# Confie em headers de proxy apenas quando o peer for loopback ou estiver em TRUSTED_PROXY_IPS
TRUST_PROXY_HEADERS=false
# TRUSTED_PROXY_IPS=172.18.0.10

# Segredo opcional para chamadas server-side internas escaparem do rate limit público.
# Deve ter no mínimo 32 caracteres e nunca ser exposto ao navegador.
# INTERNAL_API_SECRET=

# LGPD: segredo HMAC para pseudonimização de IP (mínimo 32 caracteres).
# Obrigatório em produção (NODE_ENV=production). Gere com: openssl rand -hex 32
IP_HASH_SECRET=

# O E2E injeta um valor público de teste no próprio playwright.config.ts.
# Produção nunca gera esse segredo automaticamente.
```

> Os testes executados via `bun run test` simulam o banco de dados usando um driver em memória quando a variável `VITEST` está definida, permitindo rodar a suite sem o `bun:sqlite` real.

## Privacidade e LGPD

O projeto cumpre a Lei nº 13.709/2018 (LGPD):

- Política de privacidade pública em `/privacy` (fonte: `docs/PRIVACY.md`).
- Página dedicada de direitos do titular em `/privacy/direitos` com modelo de solicitação.
- Documento de governança em `docs/LGPD-COMPLIANCE.md` (RoPA, bases legais, retenção, segurança).
- Plano de resposta a incidente em `docs/INCIDENT-RESPONSE.md` (Art. 48).
- Banner não-bloqueante de transparência sobre `localStorage`.
- Pseudonimização de IP com HMAC-SHA256 e salt rotativo (`lib/security/pseudonymize.ts`).
- Canal de privacidade: `privacidade@megasena-analyzer.com.br`.

## Design System

A aplicação segue um design limpo e minimalista inspirado em Apple/Linear/Mercury com:

- **Tipografia**: Fonte Archivo, com o eixo de largura para títulos e numerais
- **Paleta de Cores**: Base neutra + destaque cyan elétrico
- **Micro-interações**: Transições suaves e estados de hover
- **Responsivo**: Abordagem mobile-first

Todos os design tokens estão definidos em `app/globals.css` e `tailwind.config.cjs`.

## Endpoints da API

### `/api/health` (GET)

No Worker, inclui `scheduler: { enabled, nextAlarmAt }`: habilitação do agendador e
próximo alarme nativo em milissegundos Unix, ou `null`. O Bun omite `scheduler`.
Falhas de leitura retornam `503`; em produção, a mensagem é sanitizada. A resposta
mantém `no-store` e os critérios existentes de saúde dos dados. É um retrato do
instante, sem comprovar ausência de escritas anteriores; a própria consulta grava
auditoria/log. Veja os limites em [docs/DEPLOY.md](docs/DEPLOY.md#dados-e-atualização-diária).

### Arquivo de resultados (GET, somente leitura)

Usados pelas páginas `/resultados`, `/concurso`, `/numeros` e `/mega-da-virada`. Parâmetros inválidos,
ambíguos ou fora do intervalo respondem `400`; concurso ou ano inexistente, `404`.
Seguem o mesmo rate limit por visitante e a mesma auditoria das demais rotas. A API reutiliza internamente o JSON de concursos por versão do aplicativo e revisão dos sorteios. Se a revisão estiver indisponível, a consulta segue e a resposta sai com `Cache-Control: no-store`.

- `GET /api/draws` — índice: total de concursos, últimos 10 sorteios e resumo por ano.
- `GET /api/draws?year=2026` — todos os concursos do ano (1996–2100).
- `GET /api/draws?contest=3060` — um concurso com premiação por faixa, concursos vizinhos, histórico de cada dezena até aquele sorteio e posição da soma.
- `GET /api/draws?view=mega-da-virada` — as edições da Mega da Virada, da mais recente para a mais antiga.
- `GET /api/numbers` — frequência, ranking e atraso dos 60 números.
- `GET /api/numbers?n=10` — perfil de um número: aparições, intervalo médio, maior sequência sem sair e dezenas parceiras.
- `GET /api/sitemap` — lista mínima de concursos e anos para o `sitemap.xml`.

### `/api/generate-bets` (POST)

Gera apostas baseadas em orçamento, estratégia e modo.

Modos aceitos: `simple_only`, `multiple_only`, `mixed` e `optimized`.
O valor `simple_only` corresponde a **Apenas Simples** na interface.

**Corpo da Requisição:**

```json
{
  "budget": 100,
  "strategy": "balanced",
  "mode": "optimized"
}
```

**Resposta:**

```json
{
  "success": true,
  "data": {
    "bets": [
      {
        "id": "bet_1727711234567_n1m2o3p4q",
        "numbers": [5, 12, 23, 34, 45, 56],
        "cost": 6,
        "type": "simple",
        "numberCount": 6,
        "strategy": "balanced"
      }
    ],
    "totalCost": 6,
    "remainingBudget": 94,
    "budgetUtilization": 6,
    "totalNumbers": 6,
    "strategy": "balanced",
    "mode": "optimized",
    "summary": {
      "simpleBets": 1,
      "multipleBets": 0,
      "averageCost": 6
    }
  }
}
```

## Segurança

A descoberta no ChatGPT Search, as políticas de crawlers e os limites de
medição de citações/referrals estão documentados em [CHATGPT-SEARCH.md](docs/CHATGPT-SEARCH.md).
O site mantém telemetria operacional, sem analytics de aquisição.

Esta aplicação implementa medidas de segurança seguindo OWASP e melhores práticas atuais:

### Content Security Policy (CSP)

- **CSP aplicada na borda do Worker**: política restritiva por origem, tipos de recurso e headers gerados em `cloudflare/worker.ts` + `lib/security/csp.ts`
- **Nonce por request**: scripts de produção usam `nonce` (`src/lib/csp-nonce.ts`) + `strict-dynamic`, sem `unsafe-inline` em `script-src`
- **Estilos com nonce**: produção remove `unsafe-inline` de `style-src`; a fonte `Archivo` vai embutida na própria folha de estilo (`src/styles/archivo.woff2`). Não há exceção para atributos `style`: o HTML do servidor não usa `style=`.
- **Cache HTML com reescrita de nonce**: respostas elegíveis em cache (`MISS -> HIT`) têm o nonce reescrito nos headers e no HTML em cada resposta sem jamais reutilizar nonces antigos.
- **JSON-LD seguro**: dados estruturados recebem nonce e escapam `<`, `>`, `&`, U+2028 e U+2029 antes da injeção no `<script>`
- **Proteção de Frame**: `frame-src` e `frame-ancestors` definidos como `'none'`
- **Bloqueio rápido de sondagens**: rotas de scanner conhecidas (`lib/security/scanner-guard.ts`) recebem `404` antes do SSR e do Durable Object.

### Headers de Segurança

| Header                       | Valor                                                                         |
| ---------------------------- | ----------------------------------------------------------------------------- |
| Content-Security-Policy      | Restritivo por origem e tipos de recurso                                      |
| Cross-Origin-Embedder-Policy | require-corp                                                                  |
| Cross-Origin-Opener-Policy   | same-origin                                                                   |
| Cross-Origin-Resource-Policy | same-origin                                                                   |
| Strict-Transport-Security    | Aplicado pela API Bun em HTTPS confiável e pelo reverse proxy nas páginas TLS |
| X-Content-Type-Options       | nosniff                                                                       |
| X-Frame-Options              | DENY                                                                          |

### Segurança da API

- **Validação de Input**: Schemas Zod em todos os endpoints
- **Rate Limiting**: 100 requisições/minuto por identificador de cliente derivado do IP em toda a superfície `/api/*`, incluindo `/api/health` e preflights CORS
- **Métodos HTTP restritos**: endpoints públicos rejeitam métodos não suportados com `405` e header `Allow`
- **JSON estrito em POST**: endpoints JSON rejeitam `Content-Type` ausente ou não JSON com `415`, evitando requisições simples cross-site sem preflight em operações de custo computacional
- **Headers defensivos próprios**: a superfície `/api/*` em Bun também aplica CSP deny-by-default para JSON, `nosniff`, `DENY` em frame e `no-referrer`
- **CORS mínimo**: validação estrita de origem, sem wildcards em produção, preflight limitado a `Content-Type` e sujeito ao mesmo rate limit da API
### Infraestrutura e API Local

- **CORS e proxy trust**: CORS restrito a allowlist configurada e validação estrita de `Content-Type` em `POST`; no adaptador Bun local (`server.ts`), bypass interno exige `INTERNAL_API_SECRET` em loopback
- **SQL Injection**: queries parametrizadas em `bun:sqlite` e no SQLite Durable Object
- **Limite real de payload**: `POST` JSON é rejeitado acima do teto configurado mesmo sem `Content-Length`
- **Segredos**: arquivos de ambiente fora do VCS; Gitleaks fixado por digest imutável escaneia a árvore atual no CI e o histórico sob demanda

### Telemetria Operacional

- **Logs estruturados**: request ID, rota, status e contexto técnico mínimo
- **Identificador pseudônimo de cliente**: hash derivado do IP para rate limit/auditoria
- **User-Agent sanitizado**: armazenado com limite de tamanho para investigação operacional
- **Redação recursiva**: metadados de logs e auditoria redigem chaves sensíveis aninhadas e limitam profundidade, arrays e tamanho de strings

## Deploy em Produção

Build e checagem para produção Cloudflare:

```bash
bun run build:cloudflare:production
bun x cf workers check --prebuilt
bun x cf deploy --prebuilt --mode production
```

Veja `docs/DEPLOY.md` para variáveis obrigatórias (`IP_HASH_SECRET`), bindings de domínios (`CLOUDFLARE_BIND_CUSTOM_DOMAINS=1`), rollback por versão e verificação pós-deploy.

## Contribuindo

1. Siga o formato Conventional Commits
2. Execute `bun run lint:fix` e `bun run format` antes de commitar
3. Garanta que todos os testes passam com `bun run test -- --run`
4. Atualize a documentação para novas funcionalidades

Antes de publicar uma release, execute `bun run lint`, `bun run lint:ast`, `bun run typecheck`, `bun run test -- --run --coverage`, `bun run test:sqlite`, `bun run test:cloudflare`, `bun run security:audit-exceptions`, `pnpm audit`, `bun run doctor -- -y --no-telemetry --blocking error` e `bun run build:cloudflare:production`; verifique mudanças de UI com Argent conforme o fluxo acima. A exceção de audit de desenvolvimento é documentada em [SECURITY.md](docs/SECURITY.md).

Depois do deploy, execute `bun run deploy:verify`; produção com versão antiga em `/api/health` deve ser tratada como release não concluída. Depois de mudanças em Cloudflare/Traefik, execute também `bun run security:csp:edge`; a borda não deve trocar a CSP nonce-based por uma política com `unsafe-inline` em `script-src` ou `style-src`. A aplicação não usa `unsafe-inline` em nenhuma diretiva de produção. Quando a mesma CSP ampla aparecer na home e em `/api/health`, o verificador deve apontar `shared_response_headers` como diagnóstico provável; investigue primeiro regras globais de response headers ou middleware do proxy. Se o lookup Cloudflare disser que a zona está inacessível ao token, não conclua que a zona não tem regras candidatas.

## Licença

Apache 2.0

## Aviso Legal

Esta aplicação é apenas para fins educacionais e de análise estatística. Não garante resultados vencedores. Jogos de loteria são jogos de azar. Jogue com responsabilidade.
