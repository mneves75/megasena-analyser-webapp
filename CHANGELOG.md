# Changelog

Todas as mudanças notáveis neste projeto serão documentadas neste arquivo.

O formato é baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.0.0/),
e este projeto adere ao [Semantic Versioning](https://semver.org/lang/pt-BR/).

## [Unreleased]

## [3.1.2] - 2027-01-02

- **Desempenho (gerador no navegador)**: `optimize` em `src/generator.ts` substitui o DP de objetos em arrays esparsos por programação dinâmica sobre apostas múltiplas (`>= 7`) apenas nos custos alcançáveis em arrays tipados (`Uint32Array`/`Uint16Array`) com fechamento exato em forma fechada para apostas simples (`6`), preservando 100% de equivalência nos 9.999 orçamentos possíveis; `generateBets` troca `Set`/`.filter()`/`shuffle`+sort duplo por máscaras de 60 bits (30+30 Smi) com popcount SWAR, Fisher-Yates parcial in-place e decodificação ordenada por `Math.clz32` (**10×–58×** mais rápido no V8 em benchmark A/B intercalado, eliminando o estouro do frame de 16,67 ms no pior caso Fibonacci de 200 apostas).
- **Desempenho (Worker e API)**: revalidação condicional `304 Not Modified` passa a responder logo após validar existência e parâmetros (com comparação de `ETag` conforme RFC 9110 via `matchesTag`, aceitando `*` e rejeitando prefixos malformados), evitando renderizar HTML, montar os 260 KB do `sitemap.xml`, gerar PNG Open Graph ou consultar `ASSETS` em visitas repetidas (**28×–303×** mais rápido).
- **Desempenho (arquivo, estatísticas e cards)**: `trends` em passagem cronológica única com `Uint32Array(61)` (**15,3×**), `sitemapXml` direto sem 3.203 chamadas a `new URL()` (**5,8×**), `megaDaVirada` sem objetos/arrays descartáveis e memorizada por arquivo (**8,4×** frio / **474×** quente), `parity`/`primes`/`patterns`/`summary`/`years`/`sumStats`/`pairs`/`numberPage` e `src/pages/{year,virada}.tsx` em laços indexados e arrays tipados, além de `src/og.ts` com offsets de glifos pré-computados e `encodePng` em buffer único (**1,9×**, mantendo o PNG byte a byte igual).
- **Corrigido**: rótulo de faixa de atraso em `/dashboard/statistics` restaurado para `Crítico` em relação à `v3.1.1` (commit `222b0bf`, em consonância com a API) e contadores de frequência/companheiras promovidos para `Uint32Array` para eliminar qualquer risco de overflow em arquivos futuros; `years([])` e `trends([], …)` retornam `[]` com segurança.
- **Testes e revisão**: regressões adicionadas para `304` e controles negativos (`tests/app.test.ts`), equivalência de `trends` e precisão de `pairs` em `draws.slice(0, 104)` (`tests/archive.test.ts`) e orçamentos grandes / ordenação de múltiplas (`tests/generator.test.ts`), após revisão independente entre modelos e portão de segurança pré-deploy.

## [3.1.1] - 2027-01-01

- **Dados**: concurso `3100` (Mega da Virada 2026, sorteado em `01/01/2027`: `05, 15, 35, 49, 54, 59`, 7 apostas ganhadoras na sena com R$ 129.299.651,00 cada) incluído em `data/draws.txt`.
- **Corrigido**: ano com um só concurso não repete mais o maior prêmio nem as dezenas mais sorteadas e não escreve mais `0 acumularam` (em anos com vários concursos e zero acúmulos, escreve `nenhum acumulou` / `Nenhum acumulou.`).
- **Corrigido**: máquina de estados explícita em `src/client/clipboard.ts` elimina a corrida assíncrona do botão de copiar após gerar novas apostas ou clicar em dois botões em sequência, com verificação formal em `specs/clipboard.tla.ts` e aviso sem repetição silenciosa para VoiceOver (`\u00a0` em mensagens consecutivas idênticas).
- **Corrigido**: alinhamento vertical de `.facts dt` (`align-items: start`, `line-height: 1.625`) elimina salto de 2 px no carregamento em fontes de sistema Linux (`Liberation Sans`), e `text-rendering: geometricPrecision` nos números tabulares da Archivo elimina largura desigual do dígito `2` sob hinting do FreeType.
- **Desempenho**: `drawSums` pré-calculado em `Uint16Array` com laço indexado em `src/archive.ts`, `pairs` em triângulo superior e `prizes` em passagem única com arrays tipados em `src/stats.ts`, mantendo paridade byte a byte nas 34 respostas verificadas (`sumStats` 3,9× e `prizes` 3,5× mais rápidos em benchmark local).
- **Testes e verificação**: cobertura de testes e checagem ao vivo para `/glass-boot.js` e exclusão da medição em staging; `tests/pages.ts` inclui automaticamente o ano mais recente (`/resultados/2027`).
- **Dependências e segurança**: `hono` `5.0.7`, `@cloudflare/workers-types` `5.20261229.1`, `oxlint` `1.100.0`, `tla` `0.0.37` e override `ws >= 8.23.4` em `pnpm-workspace.yaml` para corrigir 4 vulnerabilidades altas em dependências de desenvolvimento (`pnpm audit` zerado). `hono@5.0.8` ficou retido pela política de 24 h (`minimumReleaseAge: 1440`).
- **Documentação**: o guia dos agentes, a página de segurança e a de busca no ChatGPT descrevem a medição de audiência da 3.1.0. Diziam ainda que o site não media nada e que uma página não podia enviar dados.

## [3.1.0] - 2026-12-30

- **Adicionado**: medição de audiência própria e sem cookies via Dataflare (`/_glass`, projeto `megasena-analyzer`), restrita aos hosts de produção. Sem cookies, sem `localStorage`, sem gravação de sessão, sem captura de cliques e sem feature flags; query/hash são removidos das URLs, referenciadores externos são reduzidos à origem, `distinct_id`/`user_id`/`session_id` são limpos em `beforeSend`, e `fetch`/`sendBeacon` para `/_glass` usam `referrerPolicy: 'no-referrer'`.
- **Atualizado**: política de privacidade (`/privacy`) e registro LGPD (`docs/LGPD-COMPLIANCE.md`).
- **Segurança**: `Content-Security-Policy` passa a incluir `script-src 'self'` (junto aos hashes existentes) e `connect-src 'self'`, mantendo `require-trusted-types-for 'script'` e `trusted-types 'none'`. `bun run deploy:verify` permite apenas `<script defer src="/_glass/s.js">` sem corpo inline.

## [3.0.2] - 2026-12-27

- **Corrigido**: o gerador podia cobrar duas vezes pelo mesmo jogo, com uma aposta simples que já estava dentro de uma múltipla da lista. Acontecia sempre em Fibonacci com R$ 500,00. Agora duas apostas nunca têm seis dezenas em comum, e o gasto continua o mesmo.
- **Corrigido**: a página inicial e o card social chamavam de "Prêmio da sena" o que cada aposta recebeu. A página agora diz quantas dividiram, e o card diz "Prêmio por aposta".
- **Corrigido**: um prêmio acima de R$ 1 bilhão saía da tabela do concurso em celulares com fonte larga.
- **Corrigido**: a página de um ano com um só concurso dizia "do 3101 ao 3101" e "o único concurso do ano".
- **Corrigido**: em Estatísticas, "Abaixo da média" segue o prêmio médio também entre valores que arredondam igual, e o desvio de cada faixa bate com o percentual ao lado.
- **Corrigido**: "Copiado" some quando as apostas copiadas dão lugar a outras.
- **Modificado**: a divisão "só simples" aceita até R$ 1.200,00, o preço das 200 apostas que ela faz no máximo. Acima disso o dinheiro só sobrava.
- **API**: em `/api/statistics`, `streaks.coldNumbers` traz todas as dezenas frias, e não só 15, e os percentis da soma são sempre números inteiros.
- **Desempenho**: os sorteios vão ao lado do código do Worker, e não dentro dele. A memória inicial cai de 4,6 para 2,7 MB, e a partida fica cerca de 5% mais rápida. O arquivo agora é `data/draws.txt`.
- **Dependências**: todas nas versões mais recentes.

## [3.0.1] - 2026-12-24

- **Removido**: `megasena-analyzer.online` e o `www` dele, cujo registro venceu. Já não respondiam, e faziam o deploy terminar com erro. Os outros três domínios alternativos continuam levando ao principal.
- **Corrigido**: a fonte, as imagens, o manifesto e o `security.txt` vinham sem `X-Content-Type-Options: nosniff`, que as páginas já tinham. `bun run deploy:verify` agora confere isso no ar, em cada arquivo.
- **Corrigido**: `bun run deploy:verify` parava no primeiro domínio alternativo que não respondesse, sem dizer o resultado do resto. Agora diz qual não respondeu e julga os outros.

## [3.0.0] - 2026-12-24

Os sorteios agora vão dentro do site. Cada página é montada na hora, em cerca de 1 ms, sem consultar banco, cache ou outro serviço. A primeira visita baixa 68% menos bytes que na 2.1.0 (15,4 KB em vez de 48,7 KB; no gerador, 16,8 KB em vez de 112,4 KB), aparece cerca de 37% mais cedo numa conexão lenta, e nada muda de lugar na tela. O site deixou de gravar quem o visita. Os endereços das páginas são os mesmos.

### Muda para quem usa a API

- **Removido**: `POST /api/generate-bets`. O gerador faz a conta no navegador.
- **Removido**: campos que descreviam o banco. Em `/api/health` saem `uptime`, `database.connected`, `database.minTotalDraws`, `database.dataReady` e `scheduler`, e entra `retention.nextCleanupAt`; nas leituras do arquivo sai `archive.lastModified`; nos erros saem `requestId` e `timestamp`.
- **Modificado**: `lastModified` é o dia do sorteio que mudou a página pela última vez, e não mais a hora em que o banco foi gravado.
- **Removido**: o limite de 100 requisições por minuto e os cabeçalhos `X-RateLimit-*`, `X-Request-Id` e CORS.
- As demais rotas `GET` continuam com os mesmos endereços e dados, e agora aceitam `304` como as páginas.

### Privacidade

- **Modificado**: o site não grava mais endereço, nem como pseudônimo, nem o que foi consultado. O orçamento e as apostas do gerador não saem do navegador. A política de privacidade foi reescrita.
- **Modificado**: os registros gravados até a versão 2 continuam no banco privado até vencer o prazo com que foram coletados (30 ou 400 dias). É só para isso que o banco ainda existe.
- **Removido**: o aviso de armazenamento da primeira visita. O único valor guardado no navegador é o tema, e só se o botão for usado.
- **Corrigido**: a Cloudflare acrescentava às páginas o script de analytics dela, que a política de privacidade dizia não existir. `no-transform` e a nova política de segurança impedem isso.
- **Corrigido**: a Cloudflare guardava por 7 dias o registro de uma em cada dez visitas, com o endereço de quem visitou, e perdia nove em cada dez falhas. Agora guarda todas as falhas e nenhuma visita.
- **Corrigido**: `bun run privacy:subject` só achava os registros gravados desde a 1.18.0. Agora procura os três formatos que o pseudônimo do endereço já teve, também para um IPv4 que o servidor recebeu em forma de IPv6.

### Aparência e uso

- **Modificado**: desenho novo, com títulos em Archivo, linhas finas no lugar de cartões e o campo das sessenta dezenas como marca do site. "Dashboard" virou "Painel".
- **Modificado**: o gerador recalcula enquanto o orçamento é digitado, sem botão de enviar, e funciona sem conexão depois de aberto.
- **Corrigido**: nas estratégias balanceada e Fibonacci, as apostas repetiam dezenas antes de usar todas as da estratégia. Agora cobrem todas as que o orçamento permite, e só saem da estratégia quando ela quase não tem combinação nova.
- **Modificado**: páginas de concurso, ano, número, Mega da Virada e estatísticas foram enxugadas. Saíram repetições: o campo no painel, as tabelas que copiavam os gráficos, os rótulos por linha e a data de "base atualizada". A tabela de prêmios marca ganhador e valor de cada faixa; os sorteios mostram o prêmio ou "Acumulou" sob as dezenas; números seguidos aparecem como "50–55".
- **Modificado**: o botão de tema volta a seguir o sistema quando a escolha é igual à dele.
- **Corrigido**: a página de um concurso dizia que "100%" ou "0%" dos sorteios anteriores tinham soma menor, por arredondamento. Agora conta quantos são. Percentuais pequenos aparecem como "< 0,1%", e não como zero. Um percentual exatamente no meio de dois valores, como 24,15%, sobe em vez de descer.
- **Corrigido**: deslocamentos ao carregar e ao usar. Cada página é conferida cortada em vários pontos, em celular e computador, e depois de cada interação. Um título só aparece quando está inteiro.
- **Corrigido**: prêmios acima de R$ 1 bilhão, textos ampliados a 200% e telas de 320 px não cortam nem empurram mais nada.
- **Corrigido**: no iPhone, links e botões respondem ao toque; o orçamento é selecionado ao tocar no campo; as barras do navegador seguem o tema.
- **Corrigido**: com duas abas abertas, uma podia mostrar um tema diferente do escolhido. O menu do celular ficava aberto ao voltar de uma página ou ao girar um tablet. "Copiado" sumia cedo num segundo toque.

### Endereços

- **Modificado**: um endereço com maiúsculas, zeros à esquerda ou barras a mais leva ao certo com `301`, e os domínios alternativos levam à mesma página no principal.
- **Modificado**: a imagem de compartilhamento padrão é `/og-default.png`, e as dos concursos têm o desenho do site. Os endereços antigos redirecionam.
- **Modificado**: toda página pode ser guardada pelo navegador, que pergunta se mudou e recebe `304` até a versão seguinte.
- **Modificado**: os dados estruturados descrevem só o que a página mostra: a trilha de navegação, o site na home e o conjunto de dados em `/resultados`. Saíram `FAQPage`, `WebApplication`, `Organization`, as datas por página, as palavras-chave e as cópias `twitter:` do título, da descrição e da imagem.

### Interno

- React, TanStack, Tailwind, o cache de borda, as migrações SQL, o limitador, a auditoria e o agendador saíram. O código foi de 27.148 para cerca de 5.450 linhas, com os testes, e as dependências diretas, de 42 para 15. Uma só vai para produção, o Hono.
- Os concursos ficam em `data/draws.jsonl`, uma linha cada. `bun run draws:pull` acrescenta os novos.
- TypeScript 7, oxlint e o testador do Bun. Cada defeito já corrigido no projeto virou um teste de propriedade ou deixou de ser possível, e cada teste mostrou que falha quando o defeito que ele procura é plantado. O CI é um job só, de menos de um minuto.
- `bun run test:formal` verifica o botão de tema, com duas abas, e a limpeza diária dos registros antigos, com falhas.
- Saíram o IndexNow (`seo:indexnow`), os fluxos do Argent, o React Doctor, as regras do Cursor, `docs/learn/`, `docs/perf/`, `docs/formal/` e as cópias em Markdown da política de privacidade e dos termos, que agora só existem nas páginas.

## [2.1.0] - 2026-12-23

As páginas chegam prontas do servidor e não carregam mais React: a primeira visita baixa cerca de 84% menos bytes, sem deslocamento de layout ao carregar. As URLs, os metadados e o contrato da API continuam os mesmos.

- **Modificado**: toda página, menos o gerador, é HTML pronto com um script de 1,6 KB. A primeira visita caiu de 242–261 KB para 39–48 KB; no gerador, a única tela que ainda usa React, de 244 KB para 112 KB. A fonte foi reduzida ao texto do site e vai dentro da folha de estilo.
- **Modificado**: os cards sociais por concurso são PNGs com paleta, menores e mais rápidos de gerar.
- **Modificado**: links em tabelas, trilhas e rodapé têm área de toque de 44 px. Links externos abrem na mesma aba. Estratégia e modo do gerador são botões de opção nativos.
- **Corrigido**: deslocamentos de layout no carregamento, no menu do celular e na cópia do modelo de pedido. Tabelas, gráficos, cabeçalho e aviso de privacidade reservam o espaço do que ainda não chegou; o laboratório de páginas (`bun run perf:pages`) confere isso em cada página cortada em até 300 pontos.
- **Corrigido**: quem passa do limite de requisições recebe uma resposta 429 que diz quando tentar de novo, não um erro 500. Vale também para os cards sociais, o `sitemap.xml` e o `llms.txt`.
- **Corrigido**: o agendador podia ficar sem o próximo alarme quando um alarme disparava durante uma atualização. O defeito foi encontrado por verificação de modelos (TLA+) e tem teste de regressão.
- **Corrigido**: os concursos novos chegam com cada versão. A CAIXA recusa a atualização diária feita pelo Worker (HTTP 403) desde o fim de novembro, e o site parou no concurso 3091. O banco agora recebe os concursos do seed que faltam uma vez por build, e o seed vai até o 3099.
- **Corrigido**: no celular, a página do concurso cortava os prêmios de nove dígitos.
- **Corrigido**: com o armazenamento do navegador bloqueado, o site ignorava o tema escuro do sistema.
- **Corrigido**: a varredura de segredos interrompida por um sinal contava como aprovada.
- **Corrigido**: a auditoria de `/api/trends` guardava um hash das dezenas consultadas, fácil de adivinhar. Guarda agora só a quantidade.
- **Corrigido**: a política de privacidade listava um valor de tema que nunca é gravado e uma permissão de arquivo que não se aplica ao banco atual. O passo a passo do pedido LGPD dizia "receberemos" onde quem recebe é o titular.
- **Adicionado**: `/api/health` informa o resultado da última atualização em `scheduler.lastRefresh`, e `deploy:verify` avisa quando ela falhou.
- **Adicionado**: `bun run gate` roda todas as verificações, as independentes ao mesmo tempo; `bun run test:formal` confere os modelos TLA+ em `docs/formal`.
- **Removido**: o servidor de API em Bun e seu modo local (`dev:bun`). `bun run dev` roda o mesmo Worker de produção. Saíram também os scripts `backup-database.ts` e `fetch-missing.ts` (a cópia do banco de produção é feita com `cf durable-objects export`), `backfill-prizes.ts`, `cloudflare-retained-data.ts` e a limpeza local de auditoria e logs (`audit:prune` e `log:prune`; em produção quem limpa é o próprio banco), os scripts antigos de medição e as variáveis que só eles usavam. O gerador não repete mais o orçamento escolhido abaixo do campo.
- **Interno**: pnpm 12, TypeScript 6, ESLint 10, Vitest 5.1, Miniflare e plugin da Cloudflare estáveis; `semver` e `parse5` com correções de segurança. O código tem cerca de um terço de linhas a menos.

## [2.0.1] - 2026-12-08

- **Modificado**: a API reutiliza o JSON de concursos por versão do aplicativo e revisão dos sorteios, reduzindo reprocessamento em consultas repetidas. Atualizações e correções dos sorteios invalidam as entradas.
- **Modificado**: a configuração de produção define a taxa de amostragem da observabilidade do Worker em 10%.
- **Corrigido**: quando a revisão do cache está indisponível, um concurso legível continua sendo servido. Respostas de concursos inexistentes não são armazenadas.

## [2.0.0] - 2026-12-02

Migração completa do frontend para **TanStack Start** (`@tanstack/react-start` + `@tanstack/react-router` sobre `@cloudflare/vite-plugin`), eliminação de WASM na borda e redução expressiva de CPU e tempo de resposta no Cloudflare Worker, preservando URLs, metadados, contrato da API e privacidade/LGPD.

- **Frontend TanStack Start (`src/`)**: substituição do runtime Next.js/`vinext` e dos caminhos aposentados `app/`, `proxy.ts`, `next.config.js`, `Dockerfile`, `docker-compose.yml` e `standalone` por roteamento em `src/routes/`, server functions em `src/lib/*.server.ts` com isolamento estrito da fronteira cliente/servidor e streaming SSR (`@tanstack/react-start/server-entry`).
- **Open Graph e ícones sem WASM**: geração dinâmica de cards Open Graph/Twitter por concurso (`/concurso/:numero/opengraph-image`) em PNG puro via TypeScript (`lib/og/contest-png.ts`, ~9 ms em `workerd` vs ~145 ms na arquitetura anterior), além de PNGs estáticos pré-renderizados em `public/` (`/opengraph-image`, `/twitter-image`, `/icon`, `/apple-icon`) servidos diretamente por `ASSETS` (~0,6 ms).
- **Injeção de semente e formatadores sob demanda**: `cloudflare/data-object.ts` importa `db/seed/draws.json` apenas quando o banco do Durable Object está vazio (`BOOTSTRAP_PUBLIC_SEED=1`), evitando ~1 MB de parse JSON por cold start; `lib/format.ts` e `src/lib/format.ts` inicializam `Intl.*` sob demanda.
- **Proteção contra sondagens e loader dedicado**: caminhos de scanner conhecidos (`/wp-login.php`, `.env`, etc.) respondem `404` imediato antes do SSR/DO (`lib/security/scanner-guard.ts`); loaders SSR e `Mega da Virada` usam `lib/api/archive-loader.ts` com `redirect: 'manual'` (compatível com `workerd`) e sem `zod` no bundle do navegador.
- **Cache de borda e modelos formais**: suporte a bypass de `x-tsr-*`, gravação serializada do ponteiro no cache do colo (`coloWrites`) e verificação exaustiva em TLA+ (`docs/formal/`) e testes de propriedade (`tests/properties/`).
- **Estabilidade visual e higiene**: redução de CLS interativo no gerador (`0,587` → `0,000172`) com `min-h-[100svh]`, foco pós-commit e largura fixa de resumo, `doctor.config.json` ignorando artefatos gerados, e atualização de overrides em `pnpm-workspace.yaml` sem o patch legado de `braces`.
- **Resultados locais verificados (Miniflare + Chrome headless, 15 execuções)**: `/` de `104,55 ms` → `38,70 ms` MISS (`1,04 ms` warm HIT, 17 → 6 assets), `/dashboard/statistics` `54,20 ms` → `19,08 ms`, `/dashboard/generator` `20,91 ms` → `3,19 ms`, e `/concurso/3065` `40,53 ms` → `10,67 ms` (`0,97 ms` warm HIT).

## [1.23.2] - 2026-11-30

Otimização do `Dockerfile` e do `.dockerignore` para cache de camadas e builds incrementais, sem alterar nenhuma URL, layout, contrato de API ou comportamento de runtime.

- Stage `deps`: instalação de `corepack@0.36.0` movida para antes dos manifestos (`package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `patches/`) e adição de cache mounts BuildKit para `COREPACK_HOME` e `--store-dir=/pnpm/store`.
- Stage `runtime`: atualização de OpenSSL (`libssl3`/`libcrypto3`) e instalação de `curl` combinadas em uma única camada `apk`; `ENV`, `EXPOSE` e `HEALTHCHECK` elevados; `COPY --from=deps --link /deps/node_modules ./node_modules`, configs, `public/`, migrations e scripts posicionados antes das camadas voláteis (`package.json`, `lib/`, `server.ts`, standalone); remoção de `pnpm-lock.yaml`, `pnpm-workspace.yaml` e `patches/` do runtime.
- Isolamento do standalone e contexto menor: `Dockerfile` copia explicitamente `dist/standalone/.next` e `dist/standalone/server.js` (nunca `dist/standalone/node_modules`), protegendo `/app/node_modules` Linux-musl mesmo em builds via tarball sem `.dockerignore`; `.dockerignore` passa a excluir `node_modules/`, `dist/standalone/node_modules/` e `dist/standalone/package.json`.

## [1.23.1] - 2026-11-29

Fechamento dos achados de acompanhamento da auditoria de 1.23.0, sem mudar nenhuma URL, layout ou contrato de resposta da API.

- Cache de borda: adicionado teste de regressão em `tests/lib/cloudflare-edge-cache.test.ts` comprovando que o avanço de `fetchedAt` em `writeColoVersion` atua como barreira temporal contra RPCs atrasados entre isolates concorrentes (documentado em `docs/perf/CACHE.md`).
- Logs da API: caminhos não mapeados em `/api/*` e fora da API passam a ser registrados como `/api/*` e `(non-api)` em `log_events`, evitando persistir segmentos arbitrários da URL enviados pelo visitante sem vínculo com `audit_logs`.
- Privacidade e LGPD: a página `/privacy`, `docs/PRIVACY.md` e `docs/LGPD-COMPLIANCE.md` informam explicitamente os parâmetros técnicos de `/api/generate-bets` retidos na auditoria (`budget`, `mode`, `strategy`, `betsCount`, `totalCost`, `totalNumbers`, 400 dias) e nos logs da aplicação (`remainingBudget` e `budgetUtilization`, 30 dias — nunca as dezenas), sob o mesmo fluxo de acesso/eliminação do Art. 18.
- Procedimento de restauração: `docs/DEPLOY.md`, `docs/perf/CACHE.md`, `AGENTS.md` e `.cursor/rules/megasena-context.mdc` passam a exigir a sequência completa (pausa com override `DAILY_REFRESH_ENABLED=0` verificando `scheduler.enabled=false`/`nextAlarmAt=null` e retenção de `refresh()`/importações → restauração → publicação de nova `APP_VERSION` que nunca serviu dados pré-restauração em 100% do tráfego → retomada de escritas e reabilitação do agendamento).

## [1.23.0] - 2026-11-29

Mais rápido e mais barato no Cloudflare, com as mesmas páginas, URLs, metadados e respostas da API, e as correções de uma auditoria de segurança do repositório inteiro.

- Estatísticas e arquivo: os onze motores de análise e as páginas de arquivo passam a ler uma única cópia dos sorteios em memória (`lib/analytics/draw-snapshot.ts`), em arrays tipados e com a revisão dos sorteios na chave, descartada quando uma transação é desfeita. Localmente, as nove rotas de análise, frias, caíram de 291 ms (63 consultas) para 37 ms (14 consultas); uma página de concurso já aquecida, de 8,4 ms para 0,3 ms; o sitemap, de 112 ms para 5 ms. Os dezesseis cenários de referência dão resultado idêntico, bit a bit, ao da versão anterior, e o código de análise ficou 787 linhas menor.
- Cache de borda: `/about`, `/privacy`, `/privacy/direitos` e `/terms` não leem dados e passam a ser guardadas por versão e ano, sem chamar o Durable Object. As demais páginas guardadas deixam de esperar a consulta da revisão em toda visita: a revisão fica 30 s em memória e no cache do data center e, até 120 s, é renovada em segundo plano por uma única consulta. Depois de um sorteio novo, uma página antiga pode aparecer por até 120 s em cada data center; uma cópia nova sempre é gravada sob a revisão que o Durable Object informou naquela requisição. Depois de restaurar o banco para um ponto anterior, publique uma versão nova antes de qualquer escrita: a revisão restaurada pode repetir um número já usado com outros dados. O contrato está em `docs/perf/CACHE.md`.
- Máquinas de estado explícitas (`lib/state-machines/`) para cache de borda, gerador, requisição da API, consulta à CAIXA, agendamento da ingestão e subprocessos, com invariantes provados por busca exaustiva em `tests/formal/`.
- Aviso de armazenamento: o aviso vem no HTML do servidor, e quem já o leu não o vê nem por um instante; o script de tema esconde o aviso antes da primeira pintura, sem deslocar a página. Formatadores de número, moeda e data são criados uma vez por módulo.
- Segurança (detalhes em `docs/SECURITY.md`): JSON-LD escapa `&`, U+2028 e U+2029; IPv4 mapeado em IPv6 conta como o mesmo IPv4 no limite de requisições; o cliente CAIXA recusa redirecionamentos, limita a resposta a 1 MiB e espera no máximo 5 minutos por `Retry-After`; a ingestão recusa datas fora de ordem ou no futuro; nenhuma resposta comprimida é guardada no cache; `/api/trends` não guarda na auditoria o texto de um período rejeitado.
- `privacy:subject`: `--sql-out` nunca sobrescreve um arquivo existente nem segue link e grava com permissão 0600; sem `--from`, o período cobre a retenção configurada quando ela passa de 400 dias. `docs/LGPD-COMPLIANCE.md` diz a ordem em que o lote roda no banco do Worker.
- Infra local: o perfil `with-proxy` (Caddy), que apontava para um arquivo inexistente, saiu do `docker-compose.yml`; o contexto de build Docker exclui `.scratch/`, `.cloudflare/` e `.wrangler/`; a action de Bun fixado não interpola mais a entrada no script.

## [1.22.0] - 2026-11-11

O cache de borda do Worker passa a cobrir as seis páginas públicas que ele ainda renderizava a cada visita: início, painel, estatísticas, índice de resultados, índice de números e Mega da Virada. O conteúdo delas só muda quando entra um concurso novo, então elas saem do cache até a próxima revisão dos sorteios, sem mudar nenhuma URL, metadado ou resposta da API.

- Uma página só é guardada quando foi montada inteira com dados buscados naquela requisição: ela marca isso com um elemento oculto (`data-edge-cache="complete"`), e o cache exige o marcador exatamente uma vez. Respostas de contingência (o último sorteio vazio da página inicial, as cópias de até 5 minutos do painel e de até 10 minutos das estatísticas), páginas de erro e 404 não levam o marcador e nunca são guardadas. A mesma regra passa a valer para as páginas de concurso, número e ano que já estavam no cache.
- Continuam fora do cache o gerador e qualquer requisição com query string, `_rsc`, cookie, autorização, cabeçalhos do framework, `Range` ou condicionais. Cada resposta servida do cache recebe um nonce de CSP novo nos cabeçalhos e no HTML, e o navegador continua recebendo `no-store`.
- Numa requisição que não encontra a página no cache, o visitante continua recebendo a página em streaming (esqueleto de carregamento primeiro); a cópia guardada só é conferida e gravada depois que a resposta termina.
- Os metadados (título, descrição, Open Graph) passam a ir no `<head>` para todo cliente (`htmlLimitedBots: /.*/`), e não só para robôs que não executam JavaScript. Assim existe uma única versão de cada página, e um robô de prévia de link nunca recebe do cache a versão montada para navegador. Requisições sem `User-Agent` não usam o cache.

## [1.21.0] - 2026-11-11

Segurança, privacidade e custo no Cloudflare, mais a reorganização do código que grava concursos e apaga registros antigos. Nada muda no que o visitante vê, em nenhuma URL, metadado ou resposta da API.

- Direitos do titular: `bun run privacy:subject` exporta ou elimina os registros de uma pessoa a partir do(s) IP(s) e do período que ela informa. O script calcula o pseudônimo de cada janela de 30 dias com o mesmo HMAC das requisições, apaga só as linhas desse titular em `audit_logs` e `log_events` (com `--dry-run` para contar antes) e gera o lote SQL para o banco do Worker. Antes, a eliminação só acontecia por idade, e `docs/LGPD-COMPLIANCE.md` dizia outra coisa; o documento e o modelo de solicitação (que agora pede o IP) descrevem o procedimento real.
- Retenção: o Durable Object apaga por um corte ISO (`timestamp < ?`) em vez de `julianday()`, então usa o índice de `timestamp` e lê só as linhas que vai apagar, não as duas tabelas inteiras todo dia.
- Menos escrita por requisição: cada chamada da API grava um evento de log (`api.request_received` saiu; `api.request_completed` fica) e o registro de auditoria de sempre. Um 429 é registrado só na primeira rejeição de cada janela de limite por titular; as seguintes recebem o mesmo 429 e continuam contando, mas não gravam nada, então uma enxurrada de requisições não vira uma enxurrada de linhas. A migração 011 remove os índices de `audit_logs` e `log_events` que nenhuma consulta lê; ficam os de `timestamp`. A versão 1.20.0 continua compatível com o banco migrado, para rollback.
- Limite de requisições: as chamadas internas do Worker para a API deixam de pular o limite quando chegam sem o IP do visitante, e Bun e Durable Object encerram a janela no mesmo instante.
- Cache de borda: a revisão usada na chave inclui a versão do Durable Object, para que, durante um deploy gradual, uma página montada pelo Worker novo com dados da versão anterior não fique guardada sob a chave nova.
- Ingestão: a CAIXA, o seed público e o `db:import-draws` passam por um único núcleo (`lib/draw-ingestion.ts`). Cada resposta da CAIXA é validada e convertida uma vez no tipo `Draw`; valores monetários negativos e faixas de prêmio malformadas são recusados em todos os caminhos, não só em alguns. O seed rejeita datas com ano abaixo de 0100, como antes.
- Retenção em um módulo (`lib/retention.ts`) e uma CLI (`scripts/prune-retention.ts`) atrás de `audit:prune` e `log:prune`, com os mesmos padrões de 400 e 30 dias. Quem chamava `scripts/prune-audit-logs.ts` ou `scripts/prune-log-events.ts` pelo nome deve usar os comandos do `package.json`.
- Cadeia de suprimentos: saem do `trustPolicyExclude` as versões que não estão mais no lockfile; a imagem Docker de recuperação compila com o Node de `.nvmrc`, fixado por digest, e instala o corepack, que as imagens do Node 26 não trazem mais.
- Repositório público: os IDs de versão do Worker em `docs/perf/` viraram rótulos neutros e um teste reprova IDs desse formato na documentação; `docs/SECURITY.md` descreve a arquitetura atual.

## [1.20.0] - 2026-11-11

O site ganha figuras, uma moldura única e páginas mais curtas, sem mudar nenhuma URL, metadado ou resposta da API. Junto vão uma limpeza de código, correções de eficiência e a atualização das dependências.

- Figuras: `components/figures.tsx` desenha barras e colunas em SVG no servidor, com a geometria em atributos, a cor em classes de token, nenhum atributo `style` (a CSP não tem exceção para ele) e nenhum JavaScript no navegador. Não há biblioteca de gráficos. Cada `<svg>` recebe suas formas como uma única string, sem filhos React: o React envia páginas grandes em pedaços, e um pedaço que começa dentro de um `<svg>` chega embrulhado em `<svg style="display:none">`, que a CSP recusa. A verificação independente encontrou isso na página de estatísticas antes do deploy; as setas dos painéis recolhíveis das páginas de servidor passaram a ser desenhadas em CSS pelo mesmo motivo.
- Estatísticas: a página abre com o achado em uma frase (a dezena mais e a menos sorteada e a média esperada), um gráfico de 60 colunas com a linha da média, listas com barras e os fatos ao lado das figuras. As três seções só de tabela (sequências, correlação com prêmios, padrões) foram para o apêndice "Tabelas complementares", fechado por padrão; os links antigos para `#sequencias`, `#premios` e `#padroes` continuam chegando. Com o arquivo completo, a altura a 1440 px caiu de 9.328 px para cerca de 6.200 px.
- Moldura única: o utilitário `page` alinha marca, título e rodapé na mesma margem em todas as páginas (antes eram três posições). Um só ritmo entre seções e uma só medida de leitura.
- Último sorteio: um componente (`LatestDrawFigure`) substitui as cinco cópias. A home abre com ele: o título diz o que o site oferece ("Resultados e estatísticas da Mega-Sena desde 1996") e o último sorteio aparece inteiro na primeira tela.
- Tabelas: no celular, as colunas de menor prioridade saem e o valor de cada uma vai para uma segunda linha na própria linha da tabela (a data sob o concurso, o resultado sob as dezenas), sem rolagem lateral e sem perder informação; as regiões roláveis têm nome e recebem foco pelo teclado; colunas de medida ficam alinhadas à direita.
- Menos repetição: uma linha de fonte por página, no cabeçalho; três níveis de título; o aviso de armazenamento vira uma linha com os detalhes recolhidos (mesmos fatos e as duas chaves de `localStorage`); o rodapé tem três linhas; home e dashboard deixam de repetir a navegação; erro e 404 usam um único estado alinhado à esquerda; o esqueleto de carregamento tem a forma das páginas.
- Gerador: nenhuma grade vazia antes da primeira geração e seis valores rápidos em uma linha. Apagar o orçamento agora mostra a mensagem de valor mínimo junto ao campo, em vez de só desabilitar o botão. Nenhuma estratégia ou modo mudou.
- Acessibilidade: o link "Pular para o conteúdo principal" mostra o anel de foco e leva o foco para o conteúdo.
- Código sem uso removido: `scripts/start-docker-distroless.ts` (dependia de um binário que nada gera), onze métodos e exportações sem chamador, o plugin `tailwindcss-animate`, as variantes `secondary` e `destructive` do botão e os componentes `ui/input` e `ui/label`.
- `/api/health` responde a partir da contagem de concursos e do último sorteio, sem montar as estatísticas completas, e continua respondendo 503 quando a tabela de frequência está ilegível. O corpo da resposta é o mesmo.
- A chave do limite de requisições (um HMAC) é calculada uma vez por requisição, não duas ou três.
- A reconstrução do cache de frequência usa uma consulta agregada no lugar de 720, com tabela idêntica nos 3.065 concursos do seed. O SQLite do Durable Object aceita no máximo cinco termos em um SELECT composto: a suíte do runtime do Worker pegou a sexta `UNION ALL` antes do deploy, e o limite está registrado no `AGENTS.md`.
- O cache das listagens do arquivo comporta as 169 chaves válidas (guardava 128 e descartava listagens quentes durante uma varredura por ano).
- As rotas da API têm métodos, evento de auditoria e handler em um único registro; as respostas 405 foram fixadas byte a byte antes da mudança. Um teste reprova quando a lista de migrações do Worker deixa um arquivo de `db/migrations/` de fora.
- Dependências: Next.js 16.4.6, Vite 8.3.7, Tailwind CSS 4.3.5, vinext 1.4.4 e ferramentas; e as majors Vitest 5, jsdom 31, `@testing-library/jest-dom` 7, tailwind-merge 3 e lucide-react 1.x. O eslint 10 fica para depois: três plugins ainda exigem o eslint 9 e ele conflita com o override de segurança do `minimatch`. A CLI `cf` segue na 1.0.0-beta.5. As travas de cadeia de suprimentos não mudaram.
- Cobertura: o Vitest 5 mede só `components/` e `lib/`, como o projeto documenta; a versão 4 também contava três arquivos de `app/`.
- Node 26.13.0: `docs/DEPLOY.md`, `AGENTS.md` e `@types/node` acompanham o pin de `.nvmrc`; o teste de supply chain deriva de `.nvmrc` a frase do guia de deploy e a faixa de `engines.node`, para que nenhum dos dois fique para trás. A imagem Docker de recuperação continua em `node:22-alpine` até ter sua própria verificação de digest.
- Medição: resultados do 1.19.3 em `docs/perf/RESULTS.md`, com status de todos os budgets em `docs/perf/budgets.json`. O harness ignora o beacon RUM que o lab bloqueia de propósito, repete falhas da ferramenta Lighthouse (sem amostra) e grava capturas por caminho absoluto, falhando se o arquivo não existir.
- `DESIGN.md` descreve o sistema como ele foi construído, incluindo as figuras e os valores do tema escuro; a documentação deixa de citar shadcn/ui, que o projeto não usa.
- Instruções de agente: `AGENTS.md` e `.cursor/rules/` descrevem o que o código apaga com `DELETE` (retenção de audit/log, também no Durable Object; janelas de rate limit expiradas; o cache de pares reconstruído; o banco de fixture do e2e), o rate limit por rede (`rateLimitSubject`), o Worker do Cloudflare em produção e staging, e a proibição de Playwright como decisão de uma revisão, não regra permanente.
- Regras de agente em `.claude/settings.json`: bloqueia a leitura de `.env*` e gerenciadores de pacote além do pnpm; pede confirmação antes de editar `vitest.config.ts`, copiar bancos `.db` com `scp`/`rsync` e fazer deploy no Cloudflare; o Stop roda lint, ast-grep, typecheck, testes com cobertura, `test:sqlite` e `security:audit-exceptions` quando a árvore mudou.

## [1.19.3] - 2026-10-31

Custo e carregamento, mais a revisão de segurança de 2026-10-31. Nada muda no que o visitante vê ou faz.

- Fontes: a página pré-carrega só o arquivo latin da Archivo (90.096 B). O preload do latin-ext (85.856 B) era desperdício: nenhuma das 16 páginas HTML medidas usa um caractere desse subset. A face continua declarada e carrega por `unicode-range` se algum dia for necessária.
- Medição: `scripts/perf/` mede TTFB por classe de rota (com ruído A/A), peso das páginas, Lighthouse móvel, pixels em 375 px e 1440 px, e as consultas do DO. Uma resposta com status diferente do esperado (403, 429, 5xx, desafio), ou um script, CSS ou fonte que não carregou, invalida a execução em vez de virar amostra. O comparador de pixels conta qualquer canal RGBA e reprova por código de saída. Baseline e plano em `docs/perf/`.
- Segurança: `pnpm audit` volta a passar. O advisory GHSA-g3hv-75wg-m249 atinge `minimatch <11.0.1`, mas o código vulnerável só existe a partir da v7; um teste prova, contra a cópia instalada 3.1.4 (só ferramenta de desenvolvimento), que esse caminho não existe. O gate passa a se chamar `security:audit-exceptions` e cobre `braces` e `minimatch`.
- Pseudonimização: a função que realmente gera `client_id_hash` sai do handler para `lib/security/pseudonymize.ts`, com testes do formato, da janela de 30 dias e do sal aleatório na falta de segredo. A função antiga, sem uso e com fallback SHA-256 sem sal, foi removida. O valor gerado é o mesmo.
- O alarme diário do DO registra sucesso e falha pelo logger estruturado, com a mesma redação dos logs de requisição.
- Gerador: o troco de um orçamento com centavos sai em centavos inteiros no JSON da API (antes, `4.299999999999997`), truncado para nunca passar do que sobrou: um orçamento de R$ 47,999 deixa R$ 5,99, não R$ 6,00. O modo otimizado também deixa de arredondar o orçamento para cima (R$ 47,999999999 comprava uma combinação de R$ 48).
- Resposta a incidentes: procedimento para bloquear um cliente abusivo na borda (lista de IPs + regra WAF), já que o app não tem contas.
- Unidade operacional isolada para desligar staging após aceite de produção e backup/restauração verificados, com resposta `410`, preservação do segredo e exclusão declarativa do namespace.

## [1.19.2] - 2026-10-27

Integra as branches pendentes de cache e dependências, preservando as correções mais recentes de `main`.

- Cache Worker de imagens sociais, sitemap, `llms.txt` e páginas canônicas de concurso, número e ano, invalidado pela versão do aplicativo e pela revisão dos sorteios.
- HTML em cache recebe nonce CSP novo nos headers e no corpo completo, incluindo o texto RSC inline. O cliente continua recebendo `no-store`; headers de tamanho e validação do corpo anterior saem após a reescrita.
- Proteção de variantes de query: páginas HTML com qualquer query string ignoram o cache; páginas sem query continuam elegíveis. Imagens e índices independentes de query mantêm suas chaves por caminho.
- Requisições com cookies, autenticação, seletores de navegação do framework, range/condicionais ou `_rsc` ignoram o cache. HTML comprimido e respostas com variantes `Vary` fora da chave também ficam fora dele.
- A API mantém o cache limitado das listagens compartilhadas e os concursos individuais sem cache; as chaves passam a incluir a versão do aplicativo. O merge de Dependabot preserva `baseline-browser-mapping` em `2.11.30` e os controles do pnpm.
- Staging usa `DAILY_REFRESH_ENABLED=0`, com Crons explicitamente vazios. A ativação cancela alarmes nativos existentes; entregas atrasadas não consultam a CAIXA, não gravam nem reagendam. O RPC privado de refresh manual permanece disponível, sem retries autônomos quando desabilitado.
- `/api/health` no Worker informa somente `scheduler.enabled` e `scheduler.nextAlarmAt`, lendo o alarme nativo a cada consulta (milissegundos Unix ou `null`). O Bun omite o campo; falhas de leitura usam o `503` existente, sanitizado em produção e sem cache. Testes cobrem os limites do contrato e o alarme real no workerd.
- Documentos de resposta a incidentes corrigem o prazo padrão de comunicação à ANPD e aos titulares para três dias úteis, contado do conhecimento de que dados pessoais foram afetados, quando a obrigação for aplicável e ressalvadas regras específicas; a severidade interna não é o único critério.
- Regressões cobrem compressão, headers após reescrita, variantes de navegação, cancelamento de alarmes, entregas atrasadas e refresh manual, preservando as provas de retry e recuperação do agendador de produção.

## [1.19.1] - 2026-10-26

Ferramentas de verificação: os dois alarmes falsos que atrapalharam os releases 1.18 e 1.19.

- `security:csp:edge` reconhece o HTTP 429 de rate limit da borda e pede nova tentativa, em vez de reportar "CSP da página ausente". A borda responde com HTML próprio e nenhum header da aplicação, então julgar a CSP ali acusava uma falha que não existiu.
- O resumo de `security:secrets:history` passa a mostrar `commitsScanned` e renomeia `commits` para `commitsWithFindings`, que era lido como commits varridos.

## [1.19.0] - 2026-10-25

Redesenho completo do site como um anuário estatístico da Mega-Sena.

- Identidade nova: fundo branco frio, uma única tinta (verde-petróleo) e a família Archivo com largura condensada para números e títulos. Fios finos substituem cartões, sombras e brilhos. Todos os pares de cor passam de 4,5:1 nos temas claro e escuro.
- Cada sorteio aparece no volante completo de 60 dezenas, com as seis sorteadas marcadas: na página inicial, no concurso, na Mega da Virada, no dashboard e nas páginas de número, onde a dezena da página aparece circulada ao lado das companheiras.
- Página inicial: o último concurso domina a primeira dobra, com prêmio, link para o rateio e a linha "Fonte: CAIXA Econômica Federal, concursos 1 a N". As funções do site viraram um índice "Neste site".
- Dashboard, estatísticas e gerador refeitos no mesmo vocabulário: listas ranqueadas, tabelas com faixa de cabeçalho, fatos em linhas de tabela e opções do gerador em listas de rádio com a marca do volante. Saem as bolas soltas, os cartões de métrica, os gráficos de barra e rosca e as caixas de dica.
- Rodapé, Sobre, Privacidade, Direitos LGPD e Termos no mesmo vocabulário: o rodapé vira um colofão em linhas (recursos, legal, jogo responsável com CVV 188 e o aviso do ECA, e um único Aviso), e as páginas de leitura perdem as caixas coloridas, os ícones nos títulos, os rótulos em caixa alta e os números em círculo.
- Ícone, ícone da Apple e imagens de compartilhamento (site e cada concurso) trocam as bolas coloridas em degradê pela marca de seis pontos, o volante de 60 e as dezenas marcadas na mesma tinta. O sistema visual está registrado em `DESIGN.md`.
- No celular, a paginação do gerador mantém a mesma altura em todas as páginas: Anterior e Próxima dividem a primeira linha e os números ocupam a linha de baixo.
- Toda tabela e figura do arquivo leva uma linha de fonte; valores em reais ficam alinhados à direita com algarismos tabulares. `/numeros` e a Mega da Virada ganham cartogramas de frequência em quatro tons.
- Acessibilidade: o dashboard deixa de pular de h1 para h3, as opções do gerador seguem como grupo de rádio com navegação por setas, e o texto corrido quebra linhas com `text-wrap: pretty`.
- O teste de "resposta antiga" do gerador não verificava nada: o botão fica desabilitado durante a geração, então o segundo pedido nunca saía. Agora ele afirma que o segundo clique é bloqueado.
- Removidos `LotteryBall`, `NumberBallLink`, `StatsCard`, o `BetCard` em cartão, os componentes de gráfico, a dependência `recharts`, os tokens `--chart-*` e 39 chaves de tradução sem uso. As quatro telas de carregamento compartilham um esqueleto de linhas.
- Segurança: a CSP de produção deixa de liberar `style-src-attr 'unsafe-inline'`. A exceção existia para os atributos de estilo dos gráficos, que saíram; o HTML do servidor não tem `style=` em nenhuma rota e um navegador real não registrou violação em rotas nem interações (com controle positivo). `security:csp:edge` passa a reprovar a exceção se a borda a acrescentar.
- Segurança: `connect-src` e `font-src` aceitam só a própria origem. O navegador nunca falou com a CAIXA e a fonte já era servida pelo site, então os hosts da CAIXA e do Google Fonts saíram da CSP; `interest-cohort` saiu do `Permissions-Policy`.
- Segurança: o gerador registrava uma violação de CSP a cada visita porque os componentes do navegador importavam o zod, que testa `eval` ao carregar. A validação de parâmetros de rota foi para `app/_lib/route-params.ts`, só do servidor, e um teste reprova o zod no grafo de módulos do cliente.
- Acessibilidade: fechar o menu móvel com Esc devolve o foco ao botão do menu em vez de deixá-lo no `<body>`.
- Segurança: `security:secrets:history` varria 0 commits dentro de um worktree e passava. Agora varre o repositório dono do diretório git comum e falha quando o gitleaks não informa commits varridos.
- Cadeia de suprimentos: saem de `trustPolicyExclude` as três exceções de pacotes que deixaram o lockfile com o Recharts; o workflow do React Doctor usa o mesmo `actions/checkout` v6 fixado dos demais.
- A documentação do banco de testes descreve o SQLite real em memória (`node:sqlite`) que substituiu o emulador na 1.18.2.

## [1.18.2] - 2026-10-25

Fecha o gate `Cloudflare Runtime` que estava vermelho desde a 1.18.0 e conclui os itens 101–105 do plano de auditoria.

- O teste de persistência do Durable Object volta a passar: a fixture liga um `IP_HASH_SECRET` estável, como produção faz. Sem ele, o sal aleatório por processo re-chaveava a quota a cada reinício — comportamento correto, premissa errada no teste.
- A suíte roda em SQLite real (`node:sqlite` em memória com as migrações reais) no lugar do emulador de SQL escrito à mão, que respondia `undefined` a consultas que não reconhecia. 737 linhas de máquina de teste saíram de `lib/db.ts`.
- Arquivo público e `lastmod`: testes com SQLite real cobrem `getDrawPage`, `getYearArchive` e `getSitemapData`; a listagem por ano, o índice, a Mega da Virada e o sitemap passam a ser cacheados por revisão de sorteios.
- `db:pull --limit` também recusa uma janela que deixaria buraco interno, exceto no primeiro carregamento sobre base vazia.
- Registros de log e auditoria passam a gravar o estágio real (`DEPLOYMENT_STAGE`), então linhas de staging deixam de se declarar produção.
- Política de privacidade e registro LGPD descrevem a produção em Workers e divulgam a janela de 30 dias de recuperação PITR do Durable Object, encerrando o CMP-06 antes do fim do waiver.
- Revisão de código: removidos `line-chart`, a rota `manifest` (substituída pelo `public/manifest.json`), exports não usados do logger e do gerador, e o agrupamento de presets de orçamento ganhou semântica de grupo acessível.

## [1.18.1] - 2026-10-24

Correções da revisão de release feita em outro modelo sobre a 1.18.0.

- Endereço IPv6 com sufixo IPv4 embutido (`2001:db8::192.0.2.1`) volta a agrupar pelo `/64`; antes o sufixo quebrava a expansão e cada endereço ganhava um balde próprio.
- `--allow-partial` também recusa um intervalo que começaria depois do fim do arquivo já gravado, e não só um buraco dentro do próprio lote.
- Requisição limitada (429) em rota inexistente deixa de ser registrada como leitura de dashboard: só rotas conhecidas entram na auditoria.

## [1.18.0] - 2026-10-24

Auditoria adversarial de correção, segurança e performance. Nenhum achado crítico ou alto.

- O aviso de privacidade saiu da faixa fixa no rodapé e entrou no fluxo da página: a faixa cobria o botão "Gerar Apostas" no desktop e as dezenas do último sorteio no celular.
- Números decimais passam a usar o separador pt-BR em todo o painel (`3,19×`, `28,57%`); prêmios médios aparecem em reais em vez de "R$ 24.90M".
- O selo vermelho de "número quente" saiu: `--destructive` volta a significar erro, e a intensidade virou a métrica principal do cartão.
- O ícone de abertura das perguntas frequentes passou a usar o conjunto de ícones do projeto, no lugar de um glifo Unicode.
- Limite de requisições agrupa por rede: um cliente IPv6 com um `/64` não obtém mais um balde novo a cada endereço. Requisições limitadas (429) passam a ser auditadas.
- Sem `IP_HASH_SECRET`, o identificador de cliente usa HMAC com sal aleatório por processo em vez de SHA-256 sem sal do endereço.
- `method` e `route` gravados em `audit_logs` são limitados a 16 e 200 caracteres.
- `audit:prune` passa a usar os mesmos 400 dias da política publicada e de `AUDIT_RETENTION_DAYS`.
- Orçamento abaixo do mínimo do modo escolhido retorna HTTP 400 com o valor mínimo, em vez de 500 genérico.
- `db:pull` busca os concursos antes de abrir a transação de escrita, para não bloquear os escritores de auditoria e log durante o crawl; `--allow-partial` recusa um arquivo com buraco interno.
- `db:backfill-prizes` retorna código de saída 1 quando sobram concursos sem prêmio.
- O matcher do proxy passou a exigir `/` nos prefixos (`api/`, `_next/static/`), fechando um caminho de página sem CSP.
- Durable Object: `rate_limit_windows.reset_at` ganhou índice e a contagem de escrita deixou de custar uma segunda consulta por comando.
- Removidos o motor `ComplexityScoreEngine`, `getTopPairsForNumber` (sem chamadores e semanticamente errado) e três constantes não usadas.
- CI compila com o Node de `.nvmrc` e verifica isso a partir do arquivo, não de um literal; `package.json` não carrega mais `overrides` que o pnpm ignora.
- Notas privadas de handoff ficam fora do repositório por `.gitignore`.

## [1.17.4] - 2026-10-23

- Dependências atualizadas dentro das versões menores: React e React DOM 19.3.1 (inclui a melhoria de protocolo dos React Server Components de 19.2.9/19.3.1), vinext 1.3.0 e `@vinext/cloudflare` 1.2.0, Vite 8.3.5, Tailwind CSS 4.3.3, Recharts 3.10.1 e ferramentas de desenvolvimento (ast-grep 0.51.0, React Doctor 0.9.18, Prettier, Playwright, tipos). Os pins de `rollup`, `caniuse-lite` e `baseline-browser-mapping` sobem acima dos pisos de segurança; a CLI `cf` e as atualizações major ficam para uma versão própria.

## [1.17.4-beta1] - 2026-10-23

- Candidato de staging da atualização de dependências.

## [1.17.3] - 2026-10-23

- Rotas públicas com número (`/concurso`, `/numeros`, `/resultados`) validam zeros à esquerda em tempo linear; uma URL longa só de zeros não consome mais CPU antes do 404.

- `docs/INCIDENT-RESPONSE.md` cobre dispositivo perdido e credencial vazada: revogação de sessões e tokens do Cloudflare e do GitHub, troca de `IP_HASH_SECRET` por ambiente, revisão dos logs de auditoria e exigência de criptografia de disco e bloqueio de tela.
- `security.txt` renovado até 2027-10-22, dentro do limite de um ano do RFC 9116. Um teste falha quando faltam 90 dias para expirar.

## [1.17.3-beta2] - 2026-10-23

- Candidato de staging com a validação linear dos parâmetros numéricos das rotas.

## [1.17.3-beta1] - 2026-10-23

- Candidato de staging do runbook de incidente e da renovação do `security.txt`.

## [1.17.2] - 2026-10-23

- Dependências corrigidas para `pnpm audit` voltar a passar: Next.js e eslint-config-next 16.4.2 (inclui os críticos GHSA-2464-fhr4-w9xw e GHSA-673q-mjm6-r5xr), Vite 8.1.6 (GHSA-587h-7wmj-h5pm e avisos relacionados), sharp 0.35.5 (GHSA-wq5f-xc86-pv6w), source-map-js 1.2.2 (GHSA-68fv-2mgg-jv7q) e Vitest 4.1.12 (`@vitest/mocker`).
- `engines.node` restrito a Node 22 e `.nvmrc` 22.23.4, a versão em que a suíte foi verificada; `packageManager` mantém o hash de integridade do Corepack.

## [1.17.2-beta1] - 2026-10-23

- Candidato de staging das correções de dependências.

## [1.17.1] - 2026-10-03

- Mitigação local de GHSA-vfj7-8cjw-p6xm em `braces`: limite de profundidade de padrões e validação iterativa de ASTs antes dos caminhos recursivos. A regressão da dependência instalada precede o audit no CI; exceção restrita documentada até existir uma versão oficial corrigida.
- Limpeza autorizada do histórico de branches e tags para remover notas privadas de operação e identidade pessoal; código, dependências, assets e dados públicos das versões preservados. Documentos históricos de operação usam suas versões públicas atuais.

## [1.17.1-beta1] - 2026-10-03

- Candidato de staging da mitigação de segurança e documentação pública atualizada.

## [1.17.0] - 2026-10-02

- Frontend, API e SQLite passam a usar Workers/Durable Objects em produção, com staging separado e redirecionamentos dos aliases para o domínio canônico.
- Atualização diária da CAIXA às 03h de Brasília por alarme persistente, independente de visitas, com transações, idempotência e recuperação de falhas.
- Migração preserva os registros retidos por importação privada e comparação integral, incluindo o delta do snapshot final. Ambiente anterior arquivado e serviços retirados após aceite público, sem apagar os bancos originais.
- Caminho Bun/Docker mantido para desenvolvimento e recuperação. Contas, recibos e backups ficam em armazenamento privado.

## [1.17.0-beta8] - 2026-10-02

- Candidato de corte publicado no domínio de staging, com CSP, exclusão de indexação e geração de apostas verificadas na superfície pública.
- Remoção de notas pessoais e detalhes privados de infraestrutura da documentação pública; procedimentos de implantação usam referências genéricas.

## [1.17.0-beta7] - 2026-10-02

- Atualização diária passa a usar um alarme persistente do Durable Object às 03h de Brasília. A próxima tentativa fica gravada antes da chamada à CAIXA; sucesso e esgotamento das três tentativas mantêm o próximo ciclo diário.
- Testes no workerd verificam execução sem tráfego, reinício durante chamada de rede, preservação do orçamento de tentativas, rollback de falha do alarme, entregas antecipadas e viradas do calendário UTC.
- Falhas de SQLite deixam de ser classificadas como indisponibilidade da CAIXA: continuam registradas e chegam à plataforma, com a recuperação futura preservada.
- Documentação registra a limitação do `cf` beta5 ao remover Crons existentes e exige leitura de confirmação após a retirada explícita. A aceitação remota continua separada dos testes locais.
- Verificação independente do candidato abrange identidade, interface desktop/mobile, API, segurança e execução nativa do alarme; o aceite pelo domínio público permanece um gate separado.
- Procedimento de migração exige importação idempotente, conferência integral dos registros retidos e reconciliação final antes de retirar a origem.

## [1.17.0-beta6] - 2026-10-02

- Página inicial descreve a análise do histórico disponível, sem sugerir que a ingestão ocorre em tempo real. A página Sobre remove a afirmação de hospedagem em servidor próprio, incompatível com a migração Cloudflare.
- Contrato público da API lista os quatro valores de `mode` e sua correspondência com Apenas Simples.

## [1.17.0-beta5] - 2026-10-02

- Atualização da CAIXA usa `servicebus3`, endereço publicado pelo portal oficial, corrigindo a falha do endpoint anterior. A CSP deriva a origem da mesma configuração.
- Base local e seed público atualizados até o concurso 3065, de 01/10/2026, por importação incremental oficial que preserva os 3.064 concursos anteriores e suas premiações.
- Testes reproduzem a falha do endereço antigo e conferem a origem permitida pela CSP. A execução diária remota continua sendo um gate separado da configuração e dos testes locais.

## [1.17.0-beta4] - 2026-10-02

- Preparação do corte DNS: associação de domínios exige opção explícita e separa staging/produção. O Worker preserva os redirects 301 dos cinco aliases, incluindo caminho e query, para permitir retirar o Traefik junto do VPS.
- Contrato de domínios compartilhado em JSON, compatível com o carregamento nativo da configuração `cf` e com o bundle Worker. Testes workerd cobrem os aliases, isolamento de ambiente, header encaminhado e caminho iniciado por `//`.

## [1.17.0-beta3] - 2026-10-02

- Retry de ingestão grava contador e alarme atomicamente e propaga falhas de armazenamento, permitindo a recuperação da plataforma sem consumir uma tentativa não agendada.
- Retenção de auditoria/logs respeita configurações separadas de staging e produção, mantendo 400/30 dias por padrão e preservando registros quando a eliminação está desativada.
- Testes reais workerd cobrem falha de agendamento, recuperação e retenção personalizada. O controle de indisponibilidade agora falha se a operação retornar sucesso indevidamente.
- Frontend, API e SQLite preparados para execução no Cloudflare; aceite público permanece obrigatório antes da promoção final.

- Política pública descreve execução e armazenamento Cloudflare; workflow legado Docker/Playwright passa a execução manual. Gates automáticos completos, incluindo builds staging e produção, permanecem no workflow Cloudflare Runtime.

## [1.17.0-beta2] - 2026-10-02

### Added

- Staging 1.17.0: frontend App Router via vinext/Vite em Cloudflare Worker e SQLite no Durable Object privado `MegaSenaData`. Beta1 publicada e sucedida pela beta2; produção permanece no VPS v1.16.3.
- Cron diário às 06:00 UTC (03:00 Brasília) para ingestão incremental da CAIXA, com validação, gravação atômica de sorteios/caches, idempotência e até três novas tentativas por alarmes persistidos.
- Bootstrap do seed público até o concurso 3064 somente em banco vazio, sem alegar atualização recente da fonte.
- CI sem credenciais de deploy para testes no workerd e build Cloudflare.
- Exportação privada de snapshots para migração dos registros retidos, com lotes atômicos idempotentes, detecção de conflitos e verificação de conteúdo por SHA-256. Teste de persistência após reiniciar o workerd.

### Changed

- Contrato da API compartilhado entre adaptadores Bun e Worker, com transporte server-side por binding privado e contextos de banco/log isolados. Caminho Bun/Next standalone preservado para uso local e rollback.
- Configurações PostCSS e Tailwind usam `.cjs` com o pacote em modo ESM.

### Security

- React e pacotes RSC alinhados em 19.2.8; dependências Cloudflare continuam sujeitas aos gates de auditoria e compatibilidade.
- Staging bloqueia indexação por header e robots; suas origens CORS são explícitas e ficam vazias por padrão, sem herdar a origem de produção.
- Beta2: HSTS aplicado na entrada HTTPS do Worker também em páginas, redirects e erros, sem confiar em headers encaminhados. Correção verificada no staging publicado por contexto independente.

### Documentation

- Staging aprovado em desktop/mobile, headers e controles negativos; CI Cloudflare aprovada. Atualização CAIXA (HTTP 504), execução real do Cron, migração dos registros retidos e produção/DNS permanecem pendentes.

## [1.16.3] - 2026-10-02

### Fixed

- Grade de atrasos com quatro colunas em telas estreitas, evitando sobreposição de bolas e legendas em 320 px.
- Orçamento aceita vírgula decimal e agrupamento de milhares em pt-BR, preservando centavos sem multiplicar o valor informado por 100.
- Erros esperados do gerador atravessam a Server Action como dados e mantêm a mensagem em português em produção; falhas inesperadas mostram uma orientação genérica.
- Encerramento da API aguarda requisições e drena todos os lotes de auditoria e logs antes de fechar o SQLite; falhas de persistência encerram com código diferente de zero.
- Backfill de prêmios consulta a CAIXA fora da transação de escrita, permitindo telemetria concorrente durante a espera da rede.

### Documentation

- Auditoria de descoberta no ChatGPT Search registra público, conteúdo, políticas de crawlers e limites de medição sem adicionar rastreamento de leitores ou alterar a preferência de treinamento.

### Security

- Next.js e eslint-config-next atualizados para 16.3.6, fora do intervalo afetado por GHSA-vcvr-r3jv-pc5j em `next/og` ImageResponse.
- Overrides específicos preservam a API AJV 8 de ajv-formats e alinham css-tree ao peer exigido pelo parser CSS dos testes; audit e peers permanecem gates verificáveis.

## [1.16.2] - 2026-09-30

### Fixed

- Seed público atualizado até o concurso #3064 (29/09/2026), com os dois novos concursos conferidos na CAIXA.
- Gerador balanceado mantém os 60 números disponíveis mesmo quando as frequências empatam. Paginação e resumo de apostas quebram linhas no celular; percentuais usam vírgula e a descrição de múltiplas informa 7–20 números.
- Estatísticas temporais exibem o grupo frio mesmo sem números quentes. Bolas do tema claro usam um gradiente mais escuro para manter contraste com os números brancos.
- Privacidade e termos deixam de publicar FAQ no JSON-LD sem as perguntas visíveis na página.
- Cliente CAIXA mantém a marca de concurso especial após respostas 304, usa a premiação atual quando o array legado está vazio e aplica timeout também à leitura do corpo.
- `fetch-missing.ts` delega à ingestão incremental validada: respeita `DATABASE_PATH` e grava sorteios, premiação, marca especial e caches na mesma transação.
- SQLite grava o identificador de aplicação como inteiro assinado e abre leitores WAL sem reescrevê-lo durante uma transação concorrente.

### Security

- Preparação de fixtures ignora `DATABASE_PATH` herdado e restringe resets a arquivos regulares `.db` em `.tmp/e2e`, rejeitando links simbólicos.
- Comparações de segredos verificam o comprimento em bytes antes de `timingSafeEqual`, evitando exceções com caracteres UTF-8.
- Verificador CSP rejeita diretivas duplicadas e overrides `script-src-elem`/`style-src-elem` que ampliem a política efetiva.
- Overrides de desenvolvimento atualizados para `brace-expansion >=5.0.12` e `fast-uri >=3.1.8`, corrigindo quatro advisories adicionais encontrados no audit completo.

### Added

- Fluxo Argent repetível de geração e paginação em 375 px, com perfil Chromium isolado. O gate desta revisão usa Argent conforme a instrução do responsável.
- Gate `test:sqlite`, local e no CI, executa os 12 casos de atraso com SQLite real; corrige expectativas obsoletas de categorias e rejeição de dezenas repetidas.

## [1.16.1] - 2026-09-26

### Fixed

- A página 404 de endereços que não correspondem a nenhuma rota (`app/global-not-found.tsx`) aparecia sem o CSS, as fontes e o tema do site, porque é um documento próprio, fora do layout raiz. Agora carrega o design system, usa as mesmas fontes do layout (módulo compartilhado `app/_lib/fonts.ts`) e aplica o tema escuro antes da primeira pintura, com o nonce da CSP. Um E2E cobre o status 404, o `noindex` e os estilos.

## [1.16.0] - 2026-09-26

### Added

- `/mega-da-virada` reúne todas as edições da Mega da Virada desde 2009 (17 no arquivo):
  - dezenas, apostas ganhadoras e prêmio por aposta de cada edição, com link para a página do concurso;
  - recordes (maior prêmio por aposta, maior prêmio total da sena, mais apostas ganhadoras);
  - quantas vezes cada dezena saiu na Virada, com o aviso de que 17 sorteios não indicam tendência;
  - as regras oficiais da CAIXA (o prêmio principal não acumula; a reserva vem de 10% do prêmio bruto dos concursos regulares) e a razão de o concurso 1035, de 2008, ficar de fora: o prêmio dele acumulou para o 1036.
  - O `lastmod` e o `dateModified` da página só mudam quando uma edição é carregada ou corrigida, não a cada sorteio.
- As páginas dos concursos da Virada nomeiam a edição no título, no H1, no resumo e no JSON-LD ("Resultado da Mega da Virada 2024 (concurso 2810)") e linkam a página das edições. A edição de 2025, sorteada em 01/01/2026, conta como 2025.
- `GET /api/draws?view=mega-da-virada`. Combinado com `year` ou `contest`, ou com outro valor, responde 400.
- Links para `/mega-da-virada` no rodapé, em `/resultados`, no `llms.txt` e no sitemap. O `seo:indexnow` inclui a página quando o concurso importado é uma edição.

### Fixed

- `db:pull` grava `special_draw` a partir de `indicadorConcursoEspecial` = 2 da CAIXA. Antes usava `tipoJogo`, que é sempre `MEGA_SENA`, e todo concurso ficava com 0. A CAIXA usa essa marca desde 2017 para as Viradas e também para outros concursos especiais, como o Mega 30 Anos (concurso 3010, maio de 2026). Por isso a Virada é identificada pela lista das edições conferidas na API da CAIXA (2009–2025) ou, nas próximas, pela marca num concurso de final 0 ou 5 sorteado na virada do ano. Linhas já gravadas não mudam; um `db:pull` completo passa a marcá-las, e o `db:import-draws` só relata essa diferença.

## [1.15.0] - 2026-09-25

### Added

- `bun run db:import-draws <seed.json>` acrescenta a um banco vivo só os concursos que faltam, dentro do contêiner em execução. Não troca o arquivo, não tem downtime e preserva `audit_logs`/`log_events`.
  - Valida cada entrada: datas reais do calendário, seis dezenas distintas entre 1 e 60, contagens não negativas.
  - Aborta sem gravar nada se um concurso existente divergir em data ou dezenas, se a sequência ficar com lacuna ou se as datas saírem de ordem.
  - Diferenças de premiação só são relatadas, nunca reescritas.
  - Recalcula os caches na mesma transação, e o `--dry-run` dá o mesmo veredito da execução real.
  - Vai na imagem Docker; o fluxo está em `docs/DEPLOY.md`.
- Banco local atualizado até o concurso #3062 (24/09/2026) e seed público `db/seed/draws.json` reexportado com datas ISO, como o banco usa desde a migration 008.
- IndexNow:
  - `/indexnow-key.txt` serve a chave definida em `INDEXNOW_KEY` e responde 404 sem ela.
  - `bun run seo:indexnow -- --contests N` avisa Bing e parceiros de exatamente as páginas que mudaram, com timeout, sem imprimir a chave.
- `/resultados` ganha o bloco "Próximo concurso", com o prêmio estimado e o acumulado informados pela CAIXA, rotulados como tal e sem data inventada.
- `/numeros` ganha as listas "Números mais sorteados" e "Números mais atrasados", com posições compartilhadas em empate (como na página de cada número). Números nunca sorteados vêm primeiro entre os atrasados. Uma nota lembra que o atraso não muda a chance do próximo sorteio.
- O resumo de cada concurso destaca a dezena que voltou depois de mais tempo sem sair.
- Sinais de confiança:
  - No rodapé: aviso de que apostas em loterias são proibidas para menores de 18 anos (ECA, art. 81) e link para a página "Jogo Responsável" do governo federal.
  - Em `/about`: política de correções e a parcela de 43,79% da arrecadação destinada a prêmios, com a fonte da CAIXA.
  - A linha de atualização mostra a data da última carga no horário de Brasília e agora aparece também em `/resultados`.

### Changed

- `robots.txt`, `sitemap.xml` e `llms.txt` enviam `Cloudflare-CDN-Cache-Control: max-age=600`. A borda guardava esses arquivos por 4 h, o que escondeu por horas a correção do `robots.txt` e esconderia concursos novos. O sitemap virou route handler e, como o `llms.txt`, só envia o header em respostas de sucesso, para que um 500 nunca fique em cache. Verificado após o deploy: a zona do Cloudflare ainda aplica 4 h e ignora o header (a sonda continuou HIT com `age` acima de 600 s), provavelmente por uma regra de cache com Edge TTL fixo. Até ajustar essa regra, purgue os três arquivos depois de cada atualização de dados.
- O gate de cobertura agora mede de verdade. O padrão `app/**` no `exclude` casava com todos os caminhos, porque a pasta do checkout termina em `...webapp/`, e o gate de 80% media 0/0. Os thresholds sobem a partir do patamar medido (linhas 71, funções 72, ramos 67, instruções 71), e o CI roda `--coverage`.
- Textos de privacidade (`docs/PRIVACY.md`, `docs/LGPD-COMPLIANCE.md` e a página de privacidade) descrevem com precisão a auditoria das chamadas à API.

## [1.14.0] - 2026-09-25

### Security

- Imagem Docker: `libssl3`/`libcrypto3` sobem para 3.5.8-r0 no estágio de runtime, fechando o CVE-2026-14456 (OpenSSL, HIGH), que derrubava o gate bloqueante do Trivy. O digest pinado do `oven/bun:1.4.2-alpine` continua igual no upstream (reverificado em 25/09) e ainda traz o 3.5.7. A restrição de versão no `apk` faz o build falhar se o pacote corrigido sumir. Sem impacto prático conhecido, porque a aplicação não expõe servidor QUIC via OpenSSL do sistema, mas o gate é obrigatório.

### Added

- Arquivo público de resultados para busca orgânica, com uma página por concurso (`/concurso/{número}`, ~3.060), por ano (`/resultados/{ano}`) e por número de 1 a 60 (`/numeros/{número}`), além dos índices `/resultados` e `/numeros`. Cada página abre com um parágrafo que responde à consulta (dezenas, data, ganhadores, frequência) e traz dados próprios. As páginas de concurso mostram premiação por faixa, características do sorteio, posição da soma entre os concursos anteriores e o histórico de cada dezena até aquele sorteio, com link para a aparição anterior. Esses dados não mudam quando entram sorteios novos. A metodologia está descrita em `/about`.
- Rotas somente leitura na API Bun: `GET /api/draws` (índice, `?year=`, `?contest=`), `GET /api/numbers` (índice, `?n=`) e `GET /api/sitemap`. A validação estrita na fronteira responde `400` para entrada malformada, ambígua ou fora do intervalo e `404` para concurso ou ano inexistente. O cache fica limitado às visões de números, com no máximo 61 chaves validadas. Rate limit por visitante e auditoria seguem iguais às demais rotas.
- Imagem social por concurso (`/concurso/{número}/opengraph-image` e `twitter-image`) com as seis dezenas e o resultado da sena.
- `llms.txt` com o resumo do site e o concurso mais recente do arquivo.
- JSON-LD encadeado por `@id`: Organization com logo de 180 px, WebSite e WebApplication no layout, e WebPage/CollectionPage em todas as páginas indexáveis (`PageJsonLd`). O BreadcrumbList espelha a trilha visível nas páginas do arquivo. O Dataset (Google Dataset Search) fica em `/resultados`.
- As páginas de números e os índices mostram "Dados até o concurso N (data)": a base é atualizada periodicamente, não em tempo real.

### Changed

- `robots.txt` deixa de bloquear `/_next/`, onde estão o JS e o CSS de que o Googlebot precisa para renderizar as páginas. `/api/` continua fora do rastreamento.
- `sitemap.xml` passa a ser gerado do banco e inclui todos os concursos, anos e números, além de `/privacy/direitos`, que faltava.
- O `lastmod` do sitemap e o `dateModified` do JSON-LD passam a vir das datas de carga no banco (`created_at`/`updated_at`), não da data do sorteio. A página de um concurso muda quando ela ou qualquer concurso anterior é carregado ou corrigido, já que o histórico das dezenas e a comparação da soma dependem deles. Muda de novo quando o concurso seguinte entra e adiciona o link "Próximo concurso". A página de um ano muda com os próprios concursos e quando o ano seguinte começa. O `dateModified` do Dataset usa a última alteração dos dados, não a data do último sorteio. A carga atrasa dias em relação ao sorteio (#3058–#3060 entraram em 23/09), então a data do sorteio subestimaria a mudança. As páginas editoriais saem sem `lastmod` em vez de levar datas inventadas.
- Cada página indexável declara o próprio canonical absoluto, `og:url` igual ao canonical e imagem social explícita, via `buildPageMetadata`. O layout raiz não define mais canonical nem `og:url`: antes, qualquer página que esquecesse o seu herdava o da home.
- Títulos e descrições reescritos para a intenção de busca. Páginas programáticas usam títulos com os dados da própria página, sem o sufixo da marca. A descrição do painel deixa de prometer "estatísticas em tempo real": a base é atualizada periodicamente.
- Navegação principal e rodapé ganham "Resultados" e "Números". A home, o painel e as bolas de números passam a linkar as páginas de concurso e de número. O menu completo aparece a partir de `lg`.
- O estado de carregamento da home foi para o grupo de rotas `app/(home)/`. Na raiz, ele envolvia todas as rotas em Suspense e fazia o HTTP 200 sair antes de `notFound()`/`permanentRedirect()`: concursos inexistentes viravam soft 404 e aliases com zero à esquerda viravam redirect client-side. Agora respondem 404 e 308 reais para Googlebot, navegadores e crawlers de IA.
- `LoadingState` deixa de renderizar o título de carregamento como `<h1>`: no HTML transmitido que crawlers sem JavaScript leem, o placeholder era o primeiro `h1` da página.
- `LotteryBall` deixa de ser client component: não tinha estado nem eventos, e cada bola era hidratada à toa.
- Acessibilidade nas páginas novas: listas `dl` válidas (dicas em `dd`), links dentro de texto sempre sublinhados, nome acessível das bolas contendo o número visível, tabelas com `caption` e `scope`, e contagens "300x" com equivalente por extenso para leitores de tela.
- Novas perguntas no FAQ da home sobre onde ver resultados e qual número mais saiu.
- `docs/DEPLOY.md` e `AGENTS.md` descrevem o fluxo de publicação atual. Desde 23/09, produção e staging rodam como Services do Coolify: imagem com tag nova, tag trocada no compose do Service e update com health gate. O cutover antigo do `deploy.sh` não se aplica mais.

### Fixed

- Links para o arquivo não fazem mais prefetch automático. As páginas do arquivo não têm loading boundary, então o prefetch de viewport renderizava cada página linkada e gastava uma chamada da cota de 100 req/min do visitante: uma visita a `/numeros` custava mais de 60 chamadas à API.
- Nenhuma página publicava `og:image`: o `openGraph` da página substituía o do layout, e o arquivo `opengraph-image` da raiz não era reaplicado.

## [1.13.2] - 2026-09-15

### Security

- Next.js `16.3.2` → `16.3.5`, fechando GHSA-2xp9-vwfh-vxw4 (RCE no otimizador de imagens AVIF) e GHSA-p293-qw3h-jr36 (servidores Windows). Nenhum dos dois era alcançável nesta implantação — não há `next/image` com fontes remotas e a produção é Linux —, mas ambos derrubavam o gate `pnpm audit --prod`. O 16.3.5 também traz nonce CSP nos scripts de `loading`/`template`.
- Overrides transitivos corrigidos: `sharp` ≥ 0.35.4, `baseline-browser-mapping` 2.11.23, `js-yaml` ≥ 4.3.2, `fast-uri` ≥ 3.1.7, `@humanfs/node` ≥ 0.16.8 e `vitest`/`@vitest/coverage-v8` 4.1.11. `pnpm audit --prod` e o audit completo voltam a zero. As exceções de `minimumReleaseAge` do lote `next@16.3.2` foram removidas; todas as versões novas têm mais de 24 h.
- Rate limit por visitante também nas chamadas server-side. As páginas SSR e a server action do gerador chamavam a API Bun a partir de loopback sem o IP do visitante: sem `INTERNAL_API_SECRET` (caso da produção), todos os visitantes dividiam um único bucket de `127.0.0.1`, e um cliente recarregando `/dashboard` cerca de duas vezes por segundo esgotava a cota de todos; com o segredo, a geração de apostas via server action não tinha limite nenhum. Agora essas chamadas repassam os headers de IP de cliente da requisição da página (mesma confiança do rewrite `/api/*`) e são cobradas do bucket do visitante. O segredo interno só isenta chamadas que não trazem header de IP algum — um `CF-Connecting-IP: 127.0.0.1` forjado não compra a isenção.
- Documentos HTML pré-carregados (`Purpose: prefetch`) deixam de ser servidos sem CSP: o matcher do `proxy.ts` pulava o middleware para esse header. Prefetches RSC do router continuam fora do middleware.

### Fixed

- `GET /api/trends` sem `period` respondia `400`: `URLSearchParams.get` devolve `null` para parâmetro ausente e o enum opcional do zod rejeita `null`. O parâmetro agora assume `yearly`; períodos inválidos continuam rejeitados.

### Changed

- Runtime Docker Bun `1.4.0` → `1.4.2` estável, pinado por digest imutável (`oven/bun:1.4.2-alpine@sha256:d888c0a…`, verificado em 2026-09-15). O 1.4.2 corrige um crash/travamento na thread de GC em `splice`/`shift` de arrays sobre musl — a libc desta imagem Alpine — e o 1.4.1 reduz a memória ociosa de SSR do Next.js. `.bun-ci-version`, `engines.bun` e `@types/bun` sobem para 1.4.2.
- Base de dados atualizada até o concurso #3057 (2026-09-13), conferida contra a API da CAIXA.

## [1.13.1] - 2026-08-22

### Changed

- Deploy convergido em um script canônico com health gate (`<private-deployment-repository>/<application>/deploy.sh`); `deploy-docker.sh` e `sync-database.ts` removidos do repositório privado por estarem absorvidos. Atualização de banco usa snapshot consistente via `VACUUM INTO` dentro do contêiner em execução (cópia `scp` de SQLite vivo pode perder transações do `-wal`).
- `docs/DEPLOY.md` aponta o script canônico; passos manuais mantidos como referência.

### Security

- Revisão de segurança completa pré-produção sem achados acionáveis no código: CSP nonce + strict-dynamic, HSTS preload, headers da API deny-by-default, rate limit e validação zod confirmados contra produção; `gitleaks` (incl. histórico) limpo; queries parametrizadas; `dangerouslySetInnerHTML` apenas com JSON-LD escapado (`<` → `u003c`) e script de tema estático.

## [1.13.0] - 2026-08-22

### Changed

- Bump do Bun canary de runtime em Docker para `1.4.0-canary.1+1dd66afde` (digest `518322ba…`), verificado em 2026-08-17; `.bun-canary-revision` atualizado junto.
- Runtime Docker migra do canary para o Bun **1.4.0 estável**, pinado por digest imutável (`oven/bun:1.4.0-alpine@sha256:0723557…`, verificado em 2026-08-21); `.bun-canary-revision` removido por redundante.
- CI: `.bun-ci-version` e `engines.bun` sobem para `1.4.0` (baseline testado com SQLite nativo).
- Next.js `16.3.0` → `16.3.2` (última estável).
- Fato-checagem do crash de build: o SIGSEGV do Bun 1.3.14 ao compilar Next.js 16.3.0 no Linux era um use-after-free de napi thread-safe function (`next-swc`), corrigido no Bun 1.4.0 via oven-sh/bun#34067 (issue #36866, fechada em 2026-08-13). O build continua no Node 22.23.2 até `next build` sob Bun ser revalidado no CI; o servidor standalone Next.js já roda sob Bun em produção (`bun --bun ./server.js`).

## [1.12.0] - 2026-08-04

### Added

- Migração `010_draws_cache_revision.sql`: uma revisão monotônica, atualizada por triggers, invalida os caches analíticos em qualquer `INSERT`, `UPDATE` ou `DELETE` de sorteios.
- Validação compartilhada dos argumentos inteiros positivos dos CLIs de ingestão e backfill, incluindo rejeição de valores ausentes, fracionários, negativos e fora do intervalo seguro.

### Fixed

- O cache de dashboard, estatísticas e tendências não depende mais de contagem, `rowid` ou timestamp com resolução de um segundo; correções de dados no mesmo segundo agora invalidam as respostas. Em Docker, a cópia de migrations pertencente à imagem é a fonte canônica, evitando que um volume antigo oculte a migration nova.
- A análise de sequências trata banco vazio, usa o tamanho real da janela disponível e reporta o último concurso global de cada número, mesmo quando ele ficou fora da janela recente.
- O `ThemeProvider` preserva o snapshot SSR, lê a preferência persistida após a hidratação, reage a mudanças de storage e atualiza imediatamente a preferência do sistema ao voltar ao modo `system`.
- Botões com `asChild` deixam de repassar propriedades internas como `variant`, `size` e `type` ao elemento filho.
- O gerador mantém a hierarquia sequencial de headings e as bolas deixam de aplicar `aria-label` a elementos sem papel semântico.
- O backfill de prêmios reutiliza o cliente CAIXA validado e os CLIs rejeitam faixas invertidas; a estratégia inexistente `custom` foi removida do contrato, da UI e da documentação.
- O build do Next.js passa a usar Node 22 pinado no CI, evitando o `SIGSEGV` reproduzível do Bun 1.3.14 no Linux sem alterar o runtime Bun da aplicação.

### Security

- Produção passa a falhar fechada quando `IP_HASH_SECRET` está ausente ou curto; o caminho de geração efêmera foi removido e o E2E injeta somente um valor público de teste.
- Código e dependências da imagem Docker ficam root-owned; somente estado persistente e cache do Next.js permanecem graváveis pelo usuário não-root, e o compose remove todas as capabilities Linux.
- O CI passa a escanear também todo o histórico Git alcançável com Gitleaks, além da árvore fonte; ambos usam a mesma imagem imutável e sem rede.
- Overrides transitivos fixam `fast-uri` 3.1.5+, `brace-expansion` 5.0.9+ e `postcss` 8.5.23+, eliminando os advisories abertos também no audit completo de dependências de desenvolvimento.

### Changed

- Next.js e `eslint-config-next` atualizados de 16.2.11 para 16.3.0, mantendo `minimumReleaseAge` e `trustPolicy` do pnpm.

## [1.11.1] - 2026-07-28

### Security

- O pipeline de imagens agora constrói e envia ao GHCR apenas o digest canônico, faz o Trivy escanear esse mesmo artefato com falha bloqueante para vulnerabilidades `HIGH`/`CRITICAL` e só então promove o digest aprovado para as tags finais. Isso elimina a janela em que uma imagem era publicada antes do scan e evita analisar um `:latest` antigo.
- React Doctor passa a executar exclusivamente a versão resolvida pelo `pnpm-lock.yaml`. Os scanners Gitleaks compartilham um único pin OCI imutável e rodam sem rede; ast-grep bloqueia a reintrodução de uma imagem Gitleaks baseada somente em tag no CI e no pre-commit.

### Added

- Cinco testes de contrato cobrem a identidade da imagem entre build, scan e publicação, o comportamento bloqueante do Trivy e os pins imutáveis das ferramentas de segurança.

## [1.11.0] - 2026-07-28

### Fixed

- Contraste WCAG AA nos tokens `--primary` e `--destructive`. O Lighthouse apontava três nós abaixo de 4,5:1 (CTA do hero, botão do aviso de privacidade e a nota do rodapé). Os dois tokens são usados tanto como **superfície** (`bg-primary`/`bg-destructive` com texto claro) quanto como **texto** (`text-primary` em cards, `text-destructive` no rodapé), exigências que puxam em direções opostas — escurecer o token corrigia os botões e quebrava o texto. Resolvido por tema: no claro `--primary` 38% → 34% (4,81 sobre texto branco); no escuro `--primary` 44% → 52% e `--destructive` 44% → 60%, ambos pareados com foreground escuro (6,42 e 5,08 como texto; 6,73 e 4,83 como superfície). Acessibilidade medida: 96 → 100, com `color-contrast` aprovado nos dois esquemas de cor.

### Notes

- Auditoria Lighthouse do build de produção, servido localmente sem CDN: performance 95 / acessibilidade 100 / boas práticas 100 / SEO 100 (tema claro) e 93 / 100 / 100 / 100 (escuro). Servido através da Cloudflare, o mesmo build mede 61 / 96 / 81 / 100: o script `/cdn-cgi/challenge-platform/.../main.js` (JavaScript Detections) consome ~4,3 s de execução — contra 0,2 s de todo o JavaScript da aplicação — e é a origem das três APIs depreciadas que derrubam "boas práticas". Elevar a produção acima de 95 depende de desativar esse recurso no painel da Cloudflare, não de mudanças no código.

## [1.10.0] - 2026-07-28

### Added

- Script `scripts/backfill-prizes.ts` (`bun run db:backfill-prizes`): reidrata as colunas de premiação dos sorteios já armazenados, em lotes commitados e de forma retomável, sem reescrever as demais colunas como um `db:pull` completo faria.

### Fixed

- **Premiação histórica ausente no banco.** Apenas 10 dos 3.036 sorteios tinham `prize_sena` e 65 tinham `prize_quina`: a carga histórica é anterior ao tratamento atual de `listaRateioPremio`/`faixa` e nunca foi refeita. Toda a seção "Prêmios" de `/dashboard/statistics` exibia `R$ 0,00M` e correlação `0x`. Após o backfill: 657 sorteios com prêmio de sena e 3.036 com prêmio de quina.
- `PrizeCorrelationEngine` passa a expor `prizeDrawCount` e a excluir das listas os números que nunca apareceram em um sorteio premiado — média indefinida não é média baixa e não deve ser classificada como "abaixo da média".
- `lib/analytics/pair-analysis.ts`: a frequência esperada de um par usava probabilidades por posição (`(freq/(sorteios*6))² * sorteios * 15`) e subestimava a expectativa em ~2,03x, inflando toda correlação exibida. Agora usa as marginais por sorteio com correção de amostragem sem reposição, reduzindo-se exatamente ao valor hipergeométrico `sorteios * (6/60) * (5/59)` sob histórico uniforme.
- `getStreakSets` ordenava os números frios pela intensidade decrescente, devolvendo os *menos* frios sob o título "Baixa Intensidade".
- Estratégias "Quentes"/"Frias" viravam aleatórias após a primeira aposta: a seleção era determinística (`slice(0, n)`), toda tentativa seguinte colidia na deduplicação e o fallback caía nos 60 números — mantendo o rótulo original. A seleção agora varia dentro do pool escolhido e o rótulo `_fallback` deixou de ser ocultado pela UI.
- Apostas do modo Otimizado agora preferem números ainda não usados no plano, fazendo a cobertura real coincidir com a planejada (R$100 balanceado: 40 → 60 dezenas distintas).
- Gerador: o formulário oferecia até R$ 100.000 enquanto a API recusa o modo Otimizado acima de R$ 20.000, e `actions.ts` descartava a mensagem do servidor em favor de `response.statusText` — o usuário via "Bad Request". O teto agora acompanha o modo selecionado, a mensagem pt-BR do servidor é preservada e os seletores de estratégia/modo continuam clicáveis com orçamento inválido (antes ficavam desabilitados junto com o botão, contradizendo a instrução de trocar de modo).
- `lib/db.ts`: uma migração registrada como `failed` era reexecutada e o `INSERT` de sucesso violava a restrição `UNIQUE(name)`, deixando o banco preso permanentemente. O sucesso agora é gravado por upsert dentro da mesma transação.
- `lib/api/api-fetch.ts`: a checagem que deveria impedir o envio de `INTERNAL_API_SECRET` para fora da máquina comparava a origem do destino com a origem derivada do mesmo `API_HOST`, sendo sempre verdadeira. O segredo agora só acompanha destinos loopback; destinos externos geram `security.internal_secret_target_rejected`.
- `lib/api/caixa-client.ts`: respostas da CAIXA passam por validação de schema (concurso, data, seis dezenas distintas entre 1 e 60, valores finitos não negativos) e exigem `numero === concurso solicitado`; falhas de validação não entram no retry.
- `scripts/pull-draws.ts`: os caches derivados são reconstruídos antes do `COMMIT`, dentro da transação externa. Antes os sorteios eram commitados primeiro e uma falha na reconstrução deixava dados novos com caches antigos, com `/api/health` ainda saudável.
- `scripts/backup-database.ts`: retenção padrão de 30 para 7 dias, alinhando o script à promessa pública de `docs/PRIVACY.md` e `docs/LGPD-COMPLIANCE.md`; variáveis validadas como inteiros positivos (`BACKUP_MAX_COUNT=-1` apagava até o backup recém-criado e ainda saía com sucesso); `DATABASE_PATH` passa a ser respeitado.
- `components/theme-provider.tsx`: acessos ao `localStorage` protegidos por `try/catch` e valor persistido validado — em contextos que lançam `SecurityError` a exceção podia derrubar a raiz React.
- `lib/api/caixa-client.ts`: o atraso progressivo entre requisições crescia 500ms a cada 100 sucessos sem teto, chegando a ~15s por requisição perto do concurso 3.000 e tornando uma recarga completa do histórico um trabalho de ~7 horas. Limitado por `PROGRESSIVE_DELAY_MAX`.

### Security

- `script-src-elem` passa a incluir `'strict-dynamic'`. Pela CSP3 a diretiva substitui `script-src` para elementos `<script>` sem fallback, então o `'self'` isolado admitia qualquer script same-origin sem nonce — estritamente mais permissivo que a política principal.
- Nova variável `TRUSTED_CLIENT_IP_HEADER` fixa um único header de IP de cliente. Um header apenas repassado pelo edge é controlado pelo cliente e vira a chave do rate limit; com a origem alcançável fora da Cloudflare, valores forjados em `CF-Connecting-IP` criam um bucket novo por requisição. A invariante operacional está documentada em `docs/SECURITY.md`.
- Todas as GitHub Actions externas fixadas por SHA de commit (com a tag em comentário) e o estágio `deps` do `Dockerfile` fixado pelo digest de `node:22-alpine`.

### Changed

- O programa dinâmico do modo Otimizado deixou de usar a quantidade de apostas como dimensão de estado, passando a minimizá-la dentro de um estado `(cobertura, custo)` em arrays tipados. No teto de R$ 20.000 o custo caiu de ~106 MB e ~75 ms para ~1 MB e ~1 ms por requisição — o limite do contêiner de produção é 384 MB, então duas requisições simultâneas podiam derrubá-lo. Os planos gerados permanecem idênticos em 3.199 dos 3.200 orçamentos testados; o único caso divergente é um empate com mesma cobertura, custo, número de apostas e total de dezenas.
- Hook pre-commit unificado em `.githooks/pre-commit` (gitleaks + React Doctor). Havia dois diretórios de hooks concorrentes: `core.hooksPath` apontava para `.husky/_`, de modo que o scan de segredos versionado em `.githooks/` nunca rodava, e o wrapper do React Doctor engolia o código de saída. `.husky/` foi removido; ative com `git config core.hooksPath .githooks`.
- Documentação de agentes corrigida: `AGENTS.md` descreve `app/dashboard/statistics/` e `app/dashboard/generator/` (antes listados como rotas de topo), registra que `/api/*` vive em `server.ts` (não há `app/api/`) e documenta `proxy.ts` como middleware do Next 16.
- `.cursor/rules/*.mdc` reescritas: descreviam Supabase, `better-sqlite3`, Next.js 15, `bun install`, `sqlite/migrations` e docs `PROMPT*.md` inexistentes.

## [1.9.0-beta.1] - 2026-07-28

### Added

- Runtime Bun canary para imagem Docker de produção, pinado por digest imutável (`oven/bun:canary-alpine@sha256:...`) e acompanhado do arquivo `.bun-canary-revision`.
- Action composta `.github/actions/setup-bun-pinned/action.yml` e arquivo `.bun-ci-version` para pinar a versão estável do Bun no CI (1.3.14); workflows `ci-cd.yml` e `cli-smoke.yml` atualizados para usá-la.
- Integração com React Doctor (`react-doctor@0.9.2`): script `bun run doctor`, workflow `.github/workflows/react-doctor.yml` pinado por SHA e versão, e hook pre-commit bloqueando apenas erros (não warnings).
- Hardening do pnpm: `pnpm-workspace.yaml` agora define `minimumReleaseAge: 1440` e `trustPolicy: no-downgrade`, com exceções documentadas para pacotes cujos metadados de confiança mudaram no registry.
- Variável de ambiente `DATABASE_PATH` nos workflows de CI para isolar o banco de testes.

### Fixed

- `server.ts` (`/api/trends`): o callback do cache não faz mais `JSON.stringify` duplo, corrigindo erro 500 em toda requisição; teste E2E ajustado para refletir a ordem solicitada pelo chamador.
- `lib/analytics/bet-generator.ts`: orçamento do modo `optimized` limitado a R$ 20.000 (`BET_GENERATION_LIMITS.OPTIMIZED_MAX_BUDGET`) para evitar vetor de negação de serviço pela DP de custos alcançáveis; `server.ts` retorna 400 com mensagem pt-BR para valores maiores.
- `buildOptimizedBetSizes` reescrito com programação dinâmica de custos alcançáveis (sparse reachable-cost DP), corrigindo planos subótimos em orçamentos como R$ 672 (agora retorna 10 apostas: 8×7 + 2×8).
- `PrizeCorrelationEngine` usa `COALESCE(AVG(...), 0)` para médias condicionais, evitando NULL quando um número só aparece em sorteios sem premiação.
- `components/statistics/section-nav.tsx`: cleanup explícito do `IntersectionObserver` sem retornos antecipados no `useEffect`, eliminando o falso-positivo do React Doctor.
- Adicionada dependência `ajv@^8.17.1` e override específico `conf>ajv` para compatibilidade com `react-doctor/conf`, mantendo `ajv@6.14.0` para ESLint via override geral.

### Changed

- Workflows de CI passam a usar a action composta de setup do Bun em vez de `oven-sh/setup-bun@v2` diretamente.
- Hook pre-commit do React Doctor usa `--blocking error`, permitindo que warnings sejam tratados de forma advisory.

## [1.8.0] - 2026-07-16

### Added

- Redesign 2026 de todas as páginas: novo app-shell com header fixo (`components/site-header.tsx`, indicador de rota ativa, menu mobile acessível, theme toggle), home data-forward com painel do último sorteio real via `/api/dashboard` (prêmio acumulado exibe "Acumulou", nunca "R$ 0,00"), navegação de seções com scrollspy na página de estatísticas (`components/statistics/section-nav.tsx`), radiogroups ARIA reais no gerador (roving tabindex) e páginas de conteúdo em prosa de 70ch. Brief de design registrado em `PRODUCT.md`.
- Cache de respostas em memória por concurso para `/api/statistics` e `/api/dashboard` (`lib/api/response-cache.ts`): chave construída apenas das opções validadas do handler, invalidação por `MAX(contest_number)` e TTL defensivo de 10 minutos. Mitiga exaustão de CPU por requisições repetidas (bun:sqlite é síncrono).
- Hook pre-commit versionado em `.githooks/pre-commit` com scan de segredos via gitleaks (fail-open sem a ferramenta; ativação: `git config core.hooksPath .githooks`).
- Suítes de teste com banco real para time-series, pares, compute-once e agregações; testes de unidade para `toIsoDate`/`formatDate`, lógica de rota ativa do header e asserts exatos do otimizador DP de apostas.
- Script `typecheck` (`tsc --noEmit`) no `package.json`.

### Fixed

- Datas de sorteio normalizadas para ISO 8601 no banco e no wire (migrations `008`/`009` + conversão na ingestão): corrige `/api/trends`, que retornava um único bucket nulo (`strftime` não entende `DD/MM/YYYY`), e o "visto pela última vez" dos padrões, que usava `MAX` lexical e reportava datas erradas. A UI formata para pt-BR via `formatDate` (parse estrito ISO, timezone UTC).
- Tabela `number_pair_frequency` agora é reconstruída em toda ingestão (`pull-draws` e `fetch-missing`); os dados de pares estavam congelados 111 concursos atrás. O rebuild lazy foi removido do caminho de leitura (GET não segura mais write-lock); cache vazio retorna lista vazia com log de aviso.
- Rebuild de pares calcula frequências individuais diretamente de `draws` (não depende mais do estado da tabela cache `number_frequency`).
- Engines de análise não repetem mais agregações caras: prize-correlation, streaks e delay-distribution computam uma vez por resposta; decade/prime/pair usam uma única query `GROUP BY` em vez de centenas de `COUNT(*)` por chamada.

### Changed

- Gerenciamento de dependências migrado de Bun para pnpm 11 (corepack): `pnpm-lock.yaml` substitui `bun.lock`, overrides de segurança vivem em `pnpm-workspace.yaml` (com `nodeLinker: hoisted`), CI usa cache do store pnpm e o Dockerfile instala deps de produção no stage `deps` com `pnpm install --prod --frozen-lockfile`. Bun segue como runtime obrigatório.
- Override de `@babel/core` restrito a `>=7.29.1 <8` (o range aberto resolvia para Babel 8, major breaking ESM-only).
- Dependências mortas removidas (`framer-motion`, `date-fns`); motion é 100% tokens CSS.
- Docs alinhadas ao fluxo real (README, CLAUDE.md, AGENTS.md, docs/DEPLOY.md, docs/SECURITY.md, docs/learn/04-data-flow.md).

## [1.7.17] - 2026-06-09

### Added

- Reduced-motion support: a global `@media (prefers-reduced-motion: reduce)` guard in `app/globals.css` neutralizes all transitions and animations (forces near-zero `transition-duration`/`animation-duration` and disables the hover-lift transform). This is the first accessibility handling of the OS "reduce motion" preference in the app. Verified via Playwright `reducedMotion: 'reduce'` (computed `transition-duration` drops to `1e-05s`).
- Curated easing-curve tokens grounded in Emil Kowalski's "Animations on the Web" principles (the `animate` skill): `--ease-out-quint`, `--ease-out-cubic`, `--ease-in-out-cubic`, `--ease-out-back` as CSS custom properties in `app/globals.css` and matching Tailwind `transitionTimingFunction` keys (`ease-out-quint`, etc.) in `tailwind.config.js`.
- `.hover-lift` utility (`app/globals.css`): GPU-friendly hover elevation animating only `transform: translateY(-2px)` + `box-shadow` with the quint easing.

### Changed

- Buttons now have tactile press feedback: `active:scale-[0.98]` added to the `buttonVariants` base (`components/ui/button.tsx`), so every button and `asChild` button-styled link reacts to press.
- `components/stats-card.tsx` uses the new `.hover-lift` (transform + elevation) instead of the shadow-only `hover:shadow-glow`.
- `components/lottery-ball.tsx` hover scale now uses the `ease-out-quint` curve for a more premium feel (motion unchanged otherwise).
- Animation approach decision recorded: the project animates exclusively via CSS tokens + Tailwind utilities, not `framer-motion` (which remains a dead, unused dependency in `package.json`).

## [1.7.16] - 2026-06-09

### Fixed

- Theme flash (FOUC): the page no longer paints white before switching to the resolved theme. `ThemeProvider` only applied the `dark`/`light` class in a post-hydration effect, so the first paint used the light `:root` tokens. Added `components/theme-script.tsx`, a blocking pre-paint inline script (rendered as the first child of `<body>` with the CSP nonce) that reads the stored theme with a `prefers-color-scheme` fallback and sets the class on `<html>` during HTML parse, before first paint. Mirrors the ThemeProvider storage key and matches Vercel's `rendering-hydration-no-flicker` guidance. Regression test in `tests/app/theme-flash.spec.ts`.

## [1.7.15] - 2026-06-09

### Fixed

- `/api/*` responses now send `Cache-Control: no-store` via the shared `buildApiSecurityHeaders` (`lib/security/csp.ts`). This is the root-cause fix for the stale `/api/health` served by the Cloudflare edge across deploys (1.7.14 cache-busted the verifier; this stops the endpoint from being cached at all). All API responses are dynamic JSON and must never be stored in a shared/CDN cache. Test added in `tests/lib/security/csp.test.ts`. Note: if a Cloudflare "Cache Everything" rule explicitly ignores origin headers, a CDN-side bypass for `/api/*` is still required.

## [1.7.14] - 2026-06-09

### Fixed

- `bun run deploy:verify` (`scripts/check-production-freshness.ts`) now bypasses the CDN/edge cache: the health request carries a unique `cb=` cache-buster plus `Cache-Control: no-cache` / `Pragma: no-cache` and `cache: 'no-store'`. This removes the false "produção desatualizada" negatives caused by Cloudflare serving a cached `/api/health`. The displayed health URL stays canonical (no query); only the request carries the buster. Regression test added in `tests/scripts/check-production-freshness.test.ts`.

## [1.7.13] - 2026-06-09

### Fixed

- Lottery ball styling moved to a semantic `--shadow-ball` token (light + dark) and a `boxShadow.ball` Tailwind utility, replacing the hardcoded `ring-white/20` and inline hsl() shadow in `components/lottery-ball.tsx`. Resolves a closeout review finding against the project's "semantic tokens only, never hardcode colors" rule. Light rendering is unchanged (token values are byte-identical); the dark-mode drop shadow is now theme-adaptive instead of a fixed teal.

## [1.7.12] - 2026-06-09

### Changed

- UI redesign across all screens (home, dashboard, statistics, generator, about, privacy, rights, terms, and error/loading states). Audited with the design-taste skill in redesign-preserve mode; information architecture, routes, and copy unchanged.
- Design tokens recalibrated in `app/globals.css`: primary recolored from oversaturated cyan (`191 95% 50%`) to a deep desaturated teal (`192 72% 38%`) so white-on-primary text now meets WCAG AA contrast; surfaces moved from pure `#fff`/near-black to tinted off-white/off-black for depth; the 40px neon `--shadow-glow` halo replaced by a subtle tinted elevation; destructive/secondary/muted/chart tokens re-harmonized to a single cool hue family. Recolor propagates to all pages that consumed these tokens.
- Lottery balls (`components/lottery-ball.tsx`) rebuilt as real spheres (top-light to bottom-dark gradient, inset highlight, tight shadow, tabular figures) instead of the neon-glow gradient; hover softened to `scale-105`.
- Hero headlines on home and generator changed from gradient-clipped text to solid foreground with tighter tracking; data-page headings aligned to the same scale.

### Added

- Workflow rules in `CLAUDE.md` and `AGENTS.md`: verify every change with the agent-browser, reproduce bugs with a failing test before fixing, and close out with the autoreview skill.

## [1.7.11] - 2026-06-08

### Added

- `bun run db:export-draws` exports the public CAIXA draw history to a versionable, PII-free JSON seed at `db/seed/draws.json` (draws table only; internal id and local timestamps dropped for stable diffs). Telemetry tables are never included.
- Seed integrity test (`tests/scripts/export-draws.test.ts`) asserting contiguous contests, six unique numbers per draw in 1-60, well-formed dates/fields, and no telemetry/internal columns.

## [1.7.10] - 2026-06-08

### Added

- Health/deploy verification now includes data readiness and draw freshness gates, and E2E covers standalone CSS delivery plus mobile overflow on core routes.
- Database migration `007_draw_number_integrity.sql` adds draw-number integrity guards.

### Changed

- CAIXA ingestion now fails full-range pulls on partial failures by default; `--allow-partial` is the explicit opt-in.
- Production startup syncs `.next/static` into the standalone runtime before launch, and Docker installs Linux production dependencies inside the image build.
- Proxy trust now requires explicit `TRUSTED_PROXY_IPS` for non-loopback peers.
- `assert-standalone-clean` now scans the whole `.next/standalone` tree (skipping `node_modules`) instead of only `db/`, so a database under a non-default `DATABASE_PATH` cannot ship undetected.

### Security

- Internal server-side API rate-limit bypass now requires a strong `INTERNAL_API_SECRET` and loopback peer; spoofed public headers remain rate-limited.
- CSP docs/tests now distinguish blocked `unsafe-inline` in `script-src`/`style-src` from the narrow `style-src-attr 'unsafe-inline'` chart-style exception.
- CI includes `bun audit`, and mobile icon-only navigation keeps accessible labels.
- Time-series period SQL formats are now a frozen allowlist (`PERIOD_FORMATS`), making the raw-interpolated period expression safe-by-construction regardless of the caller-supplied period value.

### Fixed

- Fixed JSON-LD hydration warnings, generator error announcement/focus behavior, duplicate draw-number acceptance, mobile legal-template overflow, and compact recent-draw row overflow.

## [1.7.9] - 2026-05-24

### Added

- `bun run security:csp:edge` agora imprime ações de remediação públicas para o dono provável da sobrescrita de CSP, incluindo a ordem segura para `shared_response_headers`: correlacionar fingerprint, verificar Response Header Transform Rules, remover apenas o header CSP e revalidar home/API.

### Security

- Documentado que as ações impressas pelo verificador não autorizam publicar IDs de regras, hosts privados, caminhos reais, tokens ou URLs de origem.

## [1.7.8] - 2026-05-24

### Added

- `bun run security:csp:edge` agora infere um dono provável para a sobrescrita pública de CSP (`shared_response_headers`, `cloudflare_client_side_security`, `origin_or_app` ou `inconclusive`) e imprime a próxima ação recomendada sem expor IDs, hosts privados ou tokens.

### Security

- Documentado que `shared_response_headers` é o diagnóstico esperado quando HTML e `/api/health` compartilham a mesma CSP não-app enquanto o HTML ainda contém nonce da aplicação; nesse caso, investigue Cloudflare Response Header Transform Rules ou middleware de headers do proxy antes de Page Shield.

## [1.7.7] - 2026-05-24

### Added

- `bun run security:csp:edge` agora aceita `ORIGIN_BASE_URL` para comparar a borda pública com uma origem direta opt-in, sem imprimir a URL privada, e classificar se a substituição de CSP acontece depois da aplicação.

### Security

- Documentado que `ORIGIN_BASE_URL` deve ficar fora do repositório e ser usado apenas como diagnóstico local/operacional; hosts, IPs, caminhos privados e detalhes do servidor continuam proibidos em commits e logs públicos.

## [1.7.6] - 2026-05-24

### Added

- `bun run security:csp:edge` agora imprime um fingerprint curto (`sha256:<16 hex>`) e resumo de diretivas/fontes suspeitas quando a mesma CSP não-app aparece na home e em `/api/health`, facilitando correlacionar a política pública com regras no Cloudflare/Traefik sem publicar IDs privados.

### Security

- Documentado que o fingerprint público de CSP deve ser usado como evidência de correlação, não como autorização para registrar IDs de regras, hosts, caminhos reais ou detalhes privados do deploy.

## [1.7.5] - 2026-05-24

### Added

- Cloudflare Trace no `bun run security:csp:edge` agora aceita headers customizados e opções `skip_response`/`skip_challenge` para reproduzir melhor a avaliação da borda sem alterar a configuração remota.

### Security

- Headers de Trace são lidos de JSON opt-in e valores não-string são ignorados, evitando interpolação acidental de objetos ou segredos em logs públicos.

## [1.7.4] - 2026-05-24

### Added

- `bun run security:csp:edge` agora pode executar Cloudflare Request Trace quando `CLOUDFLARE_ACCOUNT_ID` está disponível, destacando passos matched que citam `Content-Security-Policy` sem imprimir tokens ou IDs.

### Security

- Documentado o uso de token read-only com permissão `Allow Request Tracer Read` para identificar a regra Cloudflare ativa quando a borda substitui a CSP nonce-based da aplicação.

## [1.7.3] - 2026-05-24

### Changed

- `bun run security:csp:edge` agora diferencia zona Cloudflare inacessível, falha parcial de leitura e zona acessível sem regra CSP candidata, evitando o diagnóstico ambíguo de lista vazia.

### Security

- Documentado que o lookup Cloudflare read-only deve confirmar acesso real à zona antes de concluir que não existem Response Header Transform Rules ou políticas Page Shield candidatas.

## [1.7.2] - 2026-05-24

### Changed

- `bun run security:csp:edge` agora lê uma amostra HTML limitada para confirmar nonces emitidos pela aplicação, detectar Cloudflare JavaScript Detections e priorizar o diagnóstico de regra global quando a mesma CSP não-app aparece em HTML e `/api/health`.

### Security

- Documentado o padrão observado em produção: HTML com nonce da aplicação, CSP pública ampla em HTML e API, headers obsoletos e script JSD do Cloudflare indicam sobrescrita por camada compartilhada de response headers antes de tratar como problema LGPD ou bug do App Router.

## [1.7.1] - 2026-05-23

### Added

- Adicionado `bun run security:csp:edge` para detectar quando Cloudflare/Traefik substituem a CSP nonce-based pública por uma política ampla com `unsafe-inline`.
- O verificador de CSP pode usar `CLOUDFLARE_API_TOKEN` com `CLOUDFLARE_ZONE_ID`/`CLOUDFLARE_ZONE_NAME` para listar Response Header Transform Rules e políticas Client-side security/Page Shield candidatas sem imprimir segredos.
- Documentado o limite de staging: deploy de staging exige alvo remoto explícito e health check real, não apenas tarball, imagem local ou CI verde.

### Security

- Documentado o diagnóstico da CSP de borda, incluindo checks para Cloudflare Response Header Transform Rules, Client-Side Security/Page Shield, Snippets/Workers e middleware de headers do Traefik.
- Adicionado override temporário de `ws` para manter `bun audit` limpo contra `GHSA-58qx-3vcg-4xpx` via `jsdom`.

## [1.7.0] - 2026-05-21

### Added

- LGPD: política de privacidade reescrita (`docs/PRIVACY.md`, `/privacy`) com controlador, encarregado (`privacidade@megasena-analyzer.com.br`), bases legais, retenção, transferência internacional, direitos e segurança.
- LGPD: nova página `/privacy/direitos` com modelo de requisição, mailto pré-preenchido, lista de direitos do Art. 18 e canal único.
- LGPD: banner não-bloqueante de transparência de armazenamento local (`components/storage-disclosure.tsx`), persistido em `megasena-privacy-ack`.
- LGPD: documentos de governança `docs/LGPD-COMPLIANCE.md` (RoPA, bases legais, fail-closed, RoPA) e `docs/INCIDENT-RESPONSE.md` + `docs/INCIDENT-RESPONSE-TEMPLATE.md` (Art. 48).
- Link "Direitos LGPD" no rodapé de todas as páginas.

### Changed

- Pseudonimização de IP migrada de SHA-256 cru para HMAC-SHA256 com salt rotativo (`lib/security/pseudonymize.ts`) usando `IP_HASH_SECRET` (mínimo 32 caracteres).
- Auditoria armazena pseudônimo `hmac-sha256:v1:<windowId>:<digest>` em vez de `sha256:<digest>`.
- `scripts/dev.ts` e `scripts/start-prod.ts` declaram `NODE_ENV` explicitamente para o subprocesso da API.

### Security

- Produção (`NODE_ENV=production`) é **fail-closed** quando `IP_HASH_SECRET` está ausente ou tem menos de 32 caracteres. A validação ocorre antes das migrations, impedindo side effects em deploy mal configurado.
- Escape hatch explícita `IP_HASH_SECRET_AUTOGENERATE=true` para E2E (configurada em `playwright.config.ts`); não habilitar em produção real.
- `docker-compose.yml` exige `IP_HASH_SECRET` via `${IP_HASH_SECRET:?...}`.
- `bun run security:secrets:history` agora inclui resumo de alcance por branch/tag para cada commit com achados redigidos.

## [1.6.21] - 2026-05-14

### Security

- Excluídos bancos SQLite, WAL/SHM, backups e artefatos `.bak` do output tracing do Next.js standalone.
- `bun run build` agora falha se `.next/standalone` contiver artefatos SQLite locais, evitando publicar banco de produção/desenvolvimento embutido no bundle.

## [1.6.20] - 2026-05-14

### Added

- Adicionado `bun run security:secrets:history` para varrer histórico Git com Gitleaks em modo redigido e falhar quando houver achados.

### Security

- Documentado o limite entre varredura da árvore atual e varredura de histórico, incluindo a regra de não publicar relatórios brutos de possíveis segredos.

## [1.6.19] - 2026-05-14

### Added

- Adicionado `bun run deploy:verify` para validar que a produção pública em `/api/health` está saudável e retorna a mesma versão de `package.json`.
- Cobertura unitária para o verificador de frescor da produção.

### Security

- O fluxo documentado de deploy agora inclui `bun.lock` no tarball e usa `bun install --frozen-lockfile`, evitando resolução nova de dependências no servidor durante o deploy.

## [1.6.18] - 2026-05-14

### Segurança

- `POST /api/generate-bets` agora exige `Content-Type` JSON e responde `415` para `text/plain` ou header ausente, reduzindo abuso cross-site por requisições simples sem preflight CORS.

### Testes

- Cobertura unitária adicionada para detecção de media type JSON e cobertura Playwright para rejeição de `text/plain` no endpoint de geração.

## [1.6.17] - 2026-05-14

### Operação

- Supervisão de runtime em Bun agora aguarda `process.exited` depois de `SIGTERM` e escala para `SIGKILL` após o período de graça, evitando que o shutdown Docker/local declare sucesso apenas porque o sinal foi enviado.
- `Dockerfile` passa a executar `scripts/start-docker.ts` preservando a estrutura de diretórios, mantendo imports compartilhados testáveis no runtime.

### Testes

- Cobertura unitária adicionada para shutdown gracioso e fallback forçado de subprocessos.

## [1.6.16] - 2026-05-14

### Segurança

- Resolução de IP confiado agora prefere `CF-Connecting-IP` e `X-Real-IP` antes de `X-Forwarded-For`, reduzindo risco de spoofing quando proxies preservam cadeias encaminhadas.
- `nginx.conf.example` agora sobrescreve `X-Forwarded-For` com `$remote_addr` em vez de anexar cadeias recebidas do cliente.

### Testes

- Cobertura unitária adicionada para precedência segura de headers de IP encaminhados por proxy confiável.

## [1.6.15] - 2026-05-14

### Segurança

- Preflights CORS em `/api/*` agora consomem o mesmo rate limit dos demais endpoints, fechando bypass de abuso por `OPTIONS` ilimitado.

### Testes

- Cobertura Playwright adicionada para validar `429` após exceder o limite de preflights CORS de um mesmo cliente.

## [1.6.14] - 2026-05-14

### Dados

- Base atualizada com 21 novos sorteios (#2987 a #3007), último concurso #3007 de 12/05/2026. Total de 3006 sorteios no banco.

### Documentação

- `nginx.conf.example` alinhado ao modelo atual de TLS no reverse proxy: HSTS no bloco HTTPS, sem sobrescrever CSP da aplicação e sem `X-XSS-Protection` obsoleto.
- `docs/DEPLOY.md` agora explicita que HSTS deve ser aplicado pelo proxy reverso que termina TLS.

### Build

- `bun run dist:standalone` agora bloqueia artefatos Docker com rewrite de API para porta temporária de E2E, evitando publicar imagem apontando para `localhost` incorreto.

## [1.6.13] - 2026-05-14

### Segurança

- `proxy.ts` deixou de emitir HSTS e `upgrade-insecure-requests`, porque o standalone do Next pode reconstruir `request.url` a partir de `X-Forwarded-Proto` antes do middleware validar qualquer peer. HSTS de páginas TLS deve ser aplicado no reverse proxy.

### Testes

- Cobertura unitária e Playwright adicionada para garantir que `X-Forwarded-Proto: https` não força HSTS/CSP de HTTPS em páginas servidas pelo Next.

## [1.6.12] - 2026-05-14

### Segurança

- API Bun agora ignora `X-Forwarded-Proto` para cálculo de requisição segura quando o peer de socket não é um proxy confiável, evitando que headers spoofados influenciem HSTS/upgrade logic.
- `X-Forwarded-For`, `X-Real-IP` e `CF-Connecting-IP` agora precisam conter IP válido antes de serem usados em rate limit/auditoria.

### Testes

- Cobertura unitária adicionada para spoofing de `X-Forwarded-Proto` e IPs encaminhados malformados.

## [1.6.11] - 2026-05-14

### Segurança

- `/api/health` passou a participar do mesmo rate limit da API pública, reduzindo abuso de leituras de banco por health checks externos.
- Endpoints públicos agora rejeitam métodos HTTP não suportados com `405` e header `Allow`, antes de executar handlers analíticos.

### Testes

- Cobertura E2E adicionada para rate limit headers em `/api/health` e rejeição de métodos inválidos na API Bun.

## [1.6.10] - 2026-05-14

### Segurança

- `/api/trends` agora rejeita listas de números fora do domínio 1-60 ou maiores que o domínio completo da Mega-Sena, evitando trabalho analítico desnecessário em entrada pública.
- `docker-compose.yml` passa a publicar portas locais apenas em `127.0.0.1`, reduzindo exposição acidental da API Bun e do proxy local na rede.

### Testes

- Cobertura adicionada para parsing defensivo dos números usados pela análise de tendências.

## [1.6.9] - 2026-05-14

### Segurança

- Superfície `/api/*` em Bun agora aplica headers defensivos próprios em todas as respostas, incluindo CSP deny-by-default para JSON, `nosniff`, `DENY` em frame e `no-referrer`.
- CORS da API foi reduzido para aceitar apenas `Content-Type` em preflights, removendo `Authorization` da lista permitida enquanto a API pública não usa autenticação por esse header.
- Logs estruturados e auditoria passaram a usar sanitização recursiva compartilhada para redigir chaves sensíveis aninhadas, limitar profundidade/arrays e tratar ciclos.
- Baseline legado de secret scanning foi removido do repositório, e o CI passou a escanear a árvore atual com Gitleaks.
- Headers de proxy para rate limiting/auditoria agora só são aceitos quando `TRUST_PROXY_HEADERS=true` e o peer de socket é local ou privado.

### Corrigido

- Mensagens públicas de erro retornadas pela API e pelo gerador foram alinhadas ao pt-BR com acentos.
- Workflow de build Docker agora expõe o digest a partir do step correto.

### Infraestrutura

- GitHub Actions de checkout, cache, Bun, Docker, upload de artefato, SBOM e CodeQL foram atualizadas para tags atuais verificadas via GitHub API.
- Dependências diretas de baixo risco foram atualizadas em patches/minors compatíveis, preservando majors que exigem migração dedicada.
- Dockerfile runtime agora copia artefatos com ownership do usuário `bun` e executa a aplicação como usuário não-root.

### Testes

- Cobertura adicionada para headers defensivos da API Bun, CORS mínimo e sanitização recursiva em logs/auditoria.

## [1.6.8] - 2026-05-14

### Corrigido

- Corrigida a resolução da versão no job de SBOM do CI/CD para produzir artefatos com nome versionado.
- O upload de SBOM agora falha explicitamente quando o arquivo esperado não existe.

## [1.6.7] - 2026-05-14

### Corrigido

- Corrigido o workflow de CI/CD para gerar tags Docker válidas em builds disparados por tags Git.
- Atualizado o pin do `aquasecurity/trivy-action` para uma tag publicada, restaurando a etapa de varredura de segurança.

## [1.6.6] - 2026-05-14

### Testes

- E2E do Playwright agora prepara um banco SQLite determinístico em `.tmp/e2e/`, evitando falha em CI quando o runner não possui dados reais de sorteios.

## [1.6.5] - 2026-05-14

### Infraestrutura

- Baseline Bun elevado para 1.3.14 em `package.json`, Docker, CI e documentação.
- `bunfig.toml` passa a habilitar `run.noOrphans = true` para evitar processos Bun órfãos quando o processo pai morre.
- Workflow de SBOM deixa de depender de `node -p` e resolve a versão do pacote com `bun -p`.
- Chamadas auxiliares de Playwright/Vitest foram padronizadas para `bun x` nos pontos documentados e no CI.

## [1.6.4] - 2026-05-14

### Segurança

- Next.js atualizado para 16.2.6 e cadeia de testes/estilos atualizada para remover vulnerabilidades reportadas por `bun audit`.
- CSP de produção consolidada no modelo com nonce por request, `strict-dynamic` e sem `unsafe-inline` em `script-src` ou `style-src`.
- JSON-LD agora recebe nonce e escapa `<` na serialização para evitar fechamento prematuro de `<script>`.
- A alternativa CSP estática/SRI foi validada, mas rejeitada porque quebra a hidratação do App Router com scripts inline de streaming; páginas protegidas por nonce passam a renderizar dinamicamente conforme requisito do Next.js para CSP nonce-based.
- Overrides de dependências vulneráveis foram atualizados para `brace-expansion`, `flatted`, `picomatch` e `postcss`.

### Testes

- Cobertura adicionada para CSP com nonce, proxy, serialização segura de JSON-LD e E2E de headers/violações CSP no navegador.

## [1.6.3] - 2026-03-20

### Alterado

- A página de estatísticas detalhadas agora mostra explicitamente o concurso, a data e o total de sorteios usados como base da análise.

## [1.6.2] - 2026-03-20

### Alterado

- Fluxo de `dev` e `build` alinhado ao padrão do Next.js 16 com Bun, removendo o opt-out explícito de Webpack dos scripts principais.
- `proxy.ts` simplificado para o caminho sem nonce morto, mantendo CSP compatível com App Router/standalone sem cabeçalhos de request desnecessários.

### Adicionado

- Novo comando `bun run dist:standalone` para sincronizar `dist/standalone` a partir de `.next/standalone` e `.next/static` sem depender de globs frágeis de shell.
- Novos testes para endurecer a migração: `tests/proxy.test.ts` e `tests/scripts/sync-standalone-dist.test.ts`.

### Documentação

- `README.md`, `CLAUDE.md`, `docs/DEPLOY.md` e `docs/learn/chapter-06-nextjs-rsc.md` alinhados ao fluxo real do projeto: frontend Next.js standalone, superfície `/api/*` em `server.ts` com Bun e deploy self-hosted sem `deploy.sh`.

### Segurança

- O artefato `dist/standalone` agora descarta bancos SQLite e backups locais traçados pelo build, evitando deploy acidental com snapshot embutido.

## [1.6.1] - 2026-03-19

### Corrigido

- Fluxo de produção local corrigido com `bun run start` real para `standalone` + API Bun.
- Bootstrap de desenvolvimento endurecido para aguardar saúde da API antes de liberar páginas SSR dependentes.
- Rota `/dashboard/generator` voltou a hidratar corretamente em produção com CSP compatível com App Router/standalone.
- `manifest.webmanifest` adicionado para eliminar 404 e ruído de runtime no navegador.
- Script morto `db:sync` removido do `package.json`.

### CI/CD

- Pipeline agora executa E2E antes do build de imagem.
- Gate falso de cobertura vazio removido do CI; a suíte continua obrigatória, mas sem publicar artefato enganoso.
- Toolchain fixada em versões compatíveis com o fluxo validado do projeto.

### Documentação

- `README.md`, `CLAUDE.md`, `docs/DEPLOY.md`, `docs/PRIVACY.md` e `docs/learn/chapter-08-testing.md` alinhados ao fluxo real de produção, aos comandos atuais e ao fato de este ser um repositório público.

### Segurança

- Rate limiting passou a confiar apenas em `requestIP()` por padrão, com `TRUST_PROXY_HEADERS=true` exigido para confiar em headers de proxy.
- Limite de payload do `POST /api/generate-bets` agora é aplicado por leitura stream-based, não apenas por `Content-Length`.

## [1.6.0] - 2026-03-18

### SEO

- **[CRITICAL] Removed fake aggregateRating** from Schema.org structured data (manual action risk)
- **[CRITICAL] Removed `force-dynamic` from root layout** -- home, privacy, terms, generator, about now statically prerendered (was forcing SSR on every page)
- **[CRITICAL] Centralized BASE_URL** -- consolidated 12 inline `process.env.NEXT_PUBLIC_BASE_URL` definitions into single `lib/constants.ts` export
- **Fixed sitemap.xml** -- removed `changeFrequency`/`priority` (Google ignores), added meaningful `lastModified` dates
- **Fixed heading hierarchy** on statistics page -- added H2 section headers, changed orphaned H4s to H3s
- **Activated breadcrumb schema** on all dashboard pages with `BreadcrumbList` structured data
- **Updated MultiJsonLd to @graph structure** -- single `<script>` with proper `@graph` array
- **Removed empty `sameAs`** from Organization schema
- **Added FAQ schema** to home page with 5 FAQs (featured snippet targets)
- **Fixed Portuguese accents** in all user-facing content (SEO-critical for pt-BR indexing)

### Adicionado

- **Pagina Sobre** (`/about`) -- projeto, fonte de dados (API CAIXA), metodologia, disclaimer, contato
- **Conteudo educacional na home** -- secao "O que e o Mega-Sena Analyzer?" + FAQ accordion
- **Conteudo educacional no gerador** -- explicacao das 4 estrategias (Balanceada, Otimizada, Quentes/Frios, Fibonacci)
- **Link "Sobre o Projeto"** no footer

### Acessibilidade

- Adicionado `aria-label` em todos os `<nav>` do dashboard (5 paginas)

### Corrigido

- `security.txt` -- removida URL de Policy inexistente
- `manifest.json` -- adicionados acentos corretos no campo description
- `CLAUDE.md` -- atualizada URL de producao para `megasena-analyzer.com.br`

## [1.5.9] - 2026-03-18

### Dados

- **Atualização de sorteios**: 40 novos concursos adicionados
  - Antes: Concurso #2945 (Dez 2025), 2944 sorteios
  - Depois: Concurso #2985 (17/03/2026), 2984 sorteios

### Corrigido

- Titulo SEO encurtado e adicionado skip link para acessibilidade

### Alterado

- Workflow de build agora gera saida standalone do Next.js antes do build da imagem Docker.
- Regras de docker ignore agora permitem dist/standalone no contexto de build.
- Etapa SBOM do CI agora usa anchore/sbom-action para substituir a action syft faltante.

### Corrigido

- Requisicoes retry para API CAIXA em respostas transitorias 5xx/429, respeitando Retry-After quando presente, e adicionada cobertura para comportamento de retry.

### Documentacao

- Documentada correcao de aspas `GITHUB_OUTPUT` no GitHub Actions para a etapa de versao SBOM.
- Adicionadas secoes de SEO e deployment ao CLAUDE.md.

## [1.5.8] - 2025-12-29

### Adicionado

- **Documentação Educacional Completa (`docs/learn/`)**: Tutorial de 8 capítulos em pt-BR para desenvolvedores juniores
  - Capítulo 1: Introdução ao Mega-Sena Analyzer (probabilidade, stack tecnológica, arquitetura)
  - Capítulo 2: Combinatória - matemática de contagem e combinações (C(n,k), preços exponenciais)
  - Capítulo 3: Análise Estatística de Dados Históricos (análise de frequência, padrões, descritiva vs inferencial)
  - Capítulo 4: Algoritmos - Fisher-Yates shuffle, programação dinâmica, MDC, estratégias de geração de apostas
  - Capítulo 5: Banco de Dados - padrões SQLite, transações, prepared statements, otimização
  - Capítulo 6: Next.js e RSC - arquitetura Server Components, Server Actions, fronteiras cliente-servidor
  - Capítulo 7: Sistema de Geração de Apostas - arquitetura completa, modos, estratégias, otimização
  - Capítulo 8: Testes com Vitest - mocks, cobertura, padrões de teste
  - 4.573 linhas de conteúdo educacional usando técnica Feynman
  - 20+ exercícios práticos com soluções
  - Referências diretas ao código em `lib/analytics/`, `lib/constants.ts`, etc.
- Melhorias na documentação CLAUDE.md com rastreamento de versão (v1.5.7)
- **Padrão de Teste com Banco em Memória**
  - Banco de dados em memória com normalização SQL para testes unitários rápidos
  - Extraído da implementação lib/db.ts:116-475
  - Fornece testes unitários 100-1000x mais rápidos eliminando I/O de arquivo
- Seção de Estratégia de Testes documentando padrão de Banco em Memória para testes unitários rápidos
- Seção de Padrões Importantes documentando padrões arquiteturais chave:
  - Banco em Memória (`lib/db.ts:116-475`) para testes rápidos e confiáveis sem I/O de arquivo
  - Otimização de apostas com Programação Dinâmica (`lib/analytics/bet-generator.ts:157-268`)
  - Retenção de log de auditoria com pruning de hard-delete para workflows de compliance

### Alterado

- Atualizada documentação com guidelines de infraestrutura e operações
- Migrado Tailwind para v4 (CSS import + @tailwindcss/postcss) e renomeado config para `tailwind.config.js`
- Normalizado tratamento de esquema de rewrite API_HOST; documentada exceção cacheComponents e restauradas rotas force-dynamic
- Substituída ingestão de sorteios por UPSERT para preservar created_at e evitar semântica de delete
- Habilitado noImplicitReturns/noUnusedLocals/noUnusedParameters e ignorados artefatos de cobertura no ESLint
- Adicionado sink SQLite durável log_events com flushes enfileirados para logs estruturados
- Registrado sink de log via módulo server-only para evitar que bundles cliente puxem dependências SQLite
- Adicionado agendador de retenção de logs + CLI (scripts/prune-log-events.ts) com default de 30 dias
- Adicionado LOG_RETENTION_DAYS ao .env.example e entrada de script log:prune
- Atualizado toolchain Vite/Vitest e dados do browserslist para remover avisos de depreciação e staleness
- Alterada retenção de audit/log para hard deletes conforme exceção no-soft-delete
- Adicionada migração 006 para remover colunas deleted_at de audit_logs e log_events

### Documentação

- CLAUDE.md agora inclui estratégia de testes abrangente e padrões arquiteturais
- Exclusões de cobertura documentadas (app/, components/charts/, lib/analytics/\*)
- Padrão de banco em memória documentado com detalhes de normalização SQL
- Algoritmo DP de otimização de apostas documentado com referências de número de linha
- Atualizado exec spec de engenharia com marcos, exceções e evidências de verificação

## [1.5.7] - 2025-12-28

### Adicionado

- Adicionada exibição de versão no footer.

### Alterado

- Atualizada documentação para refletir cobertura Playwright E2E e status atual da suite de testes.

## [1.5.6] - 2025-12-28

### Adicionado

- Adicionado helper compartilhado de fetch API com timeouts e resolução de URL base para chamadas server-side.
- Adicionado cache de fallback SSR para dados de dashboard e estatísticas em falhas de API.
- Adicionado agendador de retenção de auditoria + comando CLI de pruning com exemplo `AUDIT_RETENTION_DAYS`.
- Adicionado config Playwright e scaffolding de testes e2e.
- Adicionado job de geração SBOM no CI e ignorados artefatos de saída.
- Adicionada localização de migrações de backup e tooling de sincronização.

### Alterado

- Server action do gerador agora usa helper compartilhado de fetch API com logging de erro estruturado.
- Config Vitest agora enforce thresholds de cobertura de 80% e exclui artefatos e2e/build.
- Adaptador de teste de BD em memória agora respeita timestamp de retenção de auditoria e queries de lookup de log de auditoria.

### Corrigido

- Corrigidos erros da tabela audit_logs em produção causados por mounts de volume Docker escondendo migrações.
- Corrigida reconstrução de plano de dimensionamento de apostas otimizado sob verificações de índice estritas.
- Corrigido relatório de retenção de auditoria sob exactOptionalPropertyTypes.
- Corrigido acesso a env do Playwright CI para satisfazer assinaturas de índice TypeScript estritas.

## [1.5.5] - 2025-12-28

### Alterado

- Bump de versão para alinhamento de metadados de release e documentação.

## [1.5.4] - 2025-12-28

### Adicionado

- Adicionado otimizador de programação dinâmica para dimensionamento de apostas com limite máximo de apostas e tie-breaks de cobertura explícitos.
- Adicionada suite de testes de otimização e cobertura de aposta múltipla de 20 números.
- Adicionado log estruturado de sucesso para geração de apostas.

### Alterado

- Atualizado Next.js para 16.1.1 e eslint-config-next para 16.1.1.
- Elevado requisito de engine Bun para >=1.3.2.
- Estendida tabela de combinações de apostas para cobrir 16-20 números.
- Limitadas apostas máximas geradas por requisição para evitar geração descontrolada.

### Corrigido

- Alinhados loops de seleção de apostas múltiplas com limite oficial de 20 números.
- Corrigidos caminhos de ícones do manifesto PWA para corresponder a rotas de ícone dinâmico Next.js.

## [1.5.3] - 2025-12-28

### Alterado

- Alinhado o fetch de estatísticas ao padrão de API_HOST/API_PORT no SSR, removendo dependência de NEXT_PUBLIC_API_URL.
- Mantida compatibilidade client-side via NEXT_PUBLIC_BASE_URL quando necessário.

## [1.5.2] - 2025-12-28

### Adicionado

- Adicionado `env.d.ts` para tipar `process.env` para `NEXT_PUBLIC_BASE_URL`, `API_HOST` e `API_PORT`.

### Alterado

- Padronizado acesso a `NEXT_PUBLIC_BASE_URL` para notação de ponto para metadata, sitemap e robots.
- Atualizada cópia de imagem Open Graph/Twitter e ação not-found para pt-BR com acentuação.
- Atualizada dependência dev `baseline-browser-mapping` para versão mais recente para reduzir avisos de build.
- Adicionado `metadataBase` a exports de metadata em nível de rota para silenciar avisos de URL base Open Graph/Twitter.

### Corrigido

- Adicionado metadata `metadataBase` para handlers global/not-found para parar aviso de build e garantir que URLs OG/Twitter resolvam corretamente.

## [1.5.1] - 2025-12-28

### Adicionado

- Skeleton de loading compartilhado (`components/loading-state.tsx`) com UI de loading em nível de rota para root, dashboard, gerador e estatísticas.
- Rotas de erro e not-found para boundaries de app e globais (`app/error.tsx`, `app/global-error.tsx`, `app/not-found.tsx`, `app/global-not-found.tsx`).
- Expandida cópia pt-BR (acentos) e novos blocos de conteúdo para estatísticas, termos, privacidade, erros e loading.

### Alterado

- Adotado Geist + Space Grotesk via `next/font`, com tokens de tipografia aplicados globalmente.
- Padronizados alerts em termos e privacidade para tokens de design semânticos (removidas classes hardcoded red/green/yellow).
- Substituídos logs `console.*` no cliente API Caixa por eventos de logger estruturado.
- Endurecida inicialização SQLite com PRAGMAs recomendados (WAL, busy timeout, cache size, trusted schema, etc.).
- Otimizadas atualizações de frequência de estatísticas reusando prepared statements.
- Habilitadas flags mais estritas do compilador TypeScript (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noPropertyAccessFromIndexSignature`, `useUnknownInCatchVariables`, `moduleDetection`, `verbatimModuleSyntax`).

### Corrigido

- Strings pt-BR agora usam acentuação consistente em dashboard, estatísticas, gerador, termos e privacidade.

## [1.5.0] - 2025-12-27

### Corrigido

**Correções de Bugs Críticos:**

- **Bug de Desperdício de Orçamento**: Corrigido loop de deduplicação que incorretamente debitava R$6 sem gerar aposta
  - Antes: Após 2 tentativas falhas de deduplicação, código descartava R$6
  - Depois: Saída limpa antecipada, sem desperdício de orçamento
  - Impacto: Utilização de orçamento melhorada de ~85% para 96%
  - Localização: `lib/analytics/bet-generator.ts:350-352`

- **Determinismo de Números Quentes/Frios**: Removido shuffle das estratégias hot_numbers e cold_numbers
  - Antes: Usuário selecionando "números quentes" obtinha 6 aleatórios dos top 30 (não-determinístico)
  - Depois: Usuário obtém OS 6 números mais quentes (determinístico, previsível)
  - Impacto: Estratégias agora correspondem a expectativas do usuário e são explicáveis
  - Localizações: `lib/analytics/bet-generator.ts:428-430, 445-447`

### Adicionado

- **Aviso Estatístico**: Adicionado aviso ético proeminente na página do gerador de apostas
  - Declara aleatoriedade da loteria e independência de eventos
  - Esclarece que nenhuma estratégia pode prever sorteios futuros
  - Nota valor esperado negativo devido a margem da casa
  - Estilizado com cores destructive para visibilidade
  - Localização: `app/dashboard/generator/page.tsx:53-60`

### Alterado

- **Limpeza de Logging**: Removido console.log/console.error de componentes cliente user-facing
  - `app/dashboard/generator/generator-form.tsx:59`: Removido console.error
  - `components/bet-generator/bet-card.tsx:34-36`: Falha silenciosa de clipboard
  - console.error server-side mantido (apropriado para Server Components)

### Verificado

**Resultados de Teste Runtime:**

```
Otimização de Orçamento:
  Orçamento: R$ 100,00
  Custo Total: R$ 96,00 (96% utilização)
  Restante: R$ 4,00 (desperdício mínimo)
  Números Únicos: 43/60 (71,7% cobertura)
  PASSOU

Determinismo:
  Números quentes: Idênticos em múltiplas execuções
  Números frios: Idênticos em múltiplas execuções
  PASSOU

Deduplicação:
  100 apostas geradas
  0 duplicatas detectadas
  PASSOU
```

### Documentação

- Adicionada auditoria completa de qualidade de código (`docs/CODE_QUALITY_AUDIT_2025-12-27.md`)
- Criado exec spec de engenharia (`docs/EXECPLAN_2025-12-27_Code_Quality_Fixes.md`)
- Gerado plano de implementação de 19 tarefas (`docs/TODO_2025-12-27_Implementation_Plan.md`)

---

## [1.4.3] - 2025-12-18

### Corrigido

- **Docker Runtime**: Adicionado flag `--bun` no spawn do API server em `scripts/start-docker.ts`
  - Antes: `spawn(['bun', 'server.ts'])` - Bun usava polyfills Node.js para algumas APIs
  - Depois: `spawn(['bun', '--bun', 'server.ts'])` - Bun runtime nativo completo (crypto, fetch, fs)
  - Impacto: Melhor performance e consistência com build local

### Alterado

- **CLAUDE.md**: Refatorado com seção "Development Guidelines"
  - Tamanho otimizado: ~940 linhas -> ~230 linhas (75% redução)
  - Diretrizes de desenvolvimento consolidadas

## [1.4.2] - 2025-12-17

### Correções de Deploy

- **Dockerfile**: Adicionado `COPY tsconfig.json` para resolver aliases de path (`@/lib/*`)
- **deploy.sh**: Corrigido bug de arquivos ocultos - alterado de `cp -r dir/*` para `cp -r dir/.`
  - Bug fazia com que pasta `.next` (oculta) não fosse copiada, causando erro "Could not find production build"
- **Traefik Config**: Documentada configuração de roteamento para produção

### Documentação

- **CLAUDE.md**: Adicionada seção "Production Deployment" com comandos e troubleshooting

## [1.4.1] - 2025-12-17

### Observabilidade e Auditoria

- **Logs estruturados (JSON)**: `server.ts` agora emite logs com `requestId`, `route`, `statusCode` e `durationMs`, com redação de chaves sensíveis e sem stack traces em produção.
- **Trilha de auditoria (SQLite)**: adicionado `audit_logs` (append-only) para eventos significativos (`api.dashboard_read`, `api.statistics_read`, `api.trends_read`, `bets.generate_requested`) com identificador do cliente em hash (sem IP bruto).
- **Retenção (hard delete)**: adicionado `bun run audit:prune` para aplicar política de retenção por remoção definitiva (idempotente, sem soft delete).

### Infraestrutura

- **Saúde**: `/api/health` agora reporta `version` a partir de `package.json` (com fallback por `APP_VERSION`).
- **Docker**: imagem de runtime mantida como `oven/bun:1.3.4-alpine` (runtime-only) para evitar problemas operacionais observados em imagens distroless.

## [1.4.0] - 2025-12-17

### Infraestrutura

- **Docker Distroless**: Migrado para `oven/bun:1.3.4-distroless` como imagem de produção
  - Superfície de ataque reduzida (sem shell, sem package manager)
  - Builder alterado de Alpine para Debian para compatibilidade glibc
  - Bundles pré-compilados para ambiente sem shell
  - Health checks usando `bun -e` ao invés de shell scripts

- **Bun Runtime Completo**: Flag `--bun` adicionado em todos os comandos Next.js
  - `bun --bun next build` - Bun runtime durante build
  - `bun --bun next start` - Bun runtime em produção
  - `bun --bun next dev` - Bun runtime em desenvolvimento
  - Sem `--bun`, Next.js usa Node.js internamente

- **Next.js 16 Standalone**: Output simplificado
  - Arquivos agora em `.next/standalone/` diretamente
  - Removida estrutura aninhada de versões anteriores

### Adicionado

- `scripts/start-docker-distroless.ts`: Orquestrador de startup sem shell
  - Inicia API server e Next.js em sequência
  - Graceful shutdown via SIGTERM/SIGINT
  - Monitoramento de processos filhos

### Alterado

- `Dockerfile`: Reescrito para distroless
  - Stage 1: `oven/bun:1.3.4-debian` (builder com glibc)
  - Stage 2: `oven/bun:1.3.4-distroless` (runner minimal)
  - Bundles compilados: `server-bundle`, `start-bundle`

- `package.json`: Scripts atualizados com `--bun`
- `scripts/dev.ts`: Next.js spawn com `--bun`
- `next.config.js`: Adicionado `output: 'standalone'`
- `docker-compose.*.yml`: Porta interna alterada para 80

### Métricas

- Tamanho da imagem: 392MB
- Limite de memória: 384MB (antes: 512MB)
- Tempo de startup: ~8 segundos
- Testes: 83 passando

### Documentação

- `docs/BUN_RUNTIME_FIX.md`: Atualizado com lições aprendidas
  - Incompatibilidade glibc/musl documentada
  - Next.js 16 standalone output explicado
  - Flag `--bun` requirement detalhado
- `AGENTS.md`: Reforçado como entrypoint de regras do repo (mindset, pre-action protocol, stack)

---

## [1.3.2] - 2025-12-10

### Corrigido

- **Produção offline**: Corrigida configuração de container Docker
  - Adicionado overlay docker-compose para labels Traefik
  - Suporte HTTPS com Let's Encrypt
  - Redirect automático HTTP -> HTTPS

---

## [1.3.1] - 2025-12-05

### Adicionado

- **Domínios de produção configurados**: Traefik routing para três domínios
  - `megasena-analyzer.com.br` (primário, TLD brasileiro)
  - `megasena-analyzer.com` (internacional)
  - `megasena-analyzer.online` (alternativo)
  - Let's Encrypt SSL automático via Traefik

- **Fonte de dados alternativa**: API Heroku para contornar bloqueio da CAIXA
  - API oficial CAIXA bloqueada por CDN Azion (geo-restrição ou bot protection)
  - Nova fonte: `loteriascaixa-api.herokuapp.com/api/megasena`
  - Suporta busca por concurso específico: `/api/megasena/{numero}`
  - Documentação em `docs/CAIXA_API_ALTERNATIVE.md`

### Corrigido

- **Apostas duplicadas no gerador**: Reescrita completa do algoritmo de deduplicação
  - Bug crítico: orçamento era debitado mesmo quando aposta não era adicionada
  - Pools de candidatos pré-carregados (top 30 hot/cold) para eficiência
  - Fisher-Yates shuffle para seleção aleatória verdadeira
  - Fallback automático para random após 10 tentativas falhas
  - Limite de 50 tentativas de deduplicação por aposta
  - Cálculo de orçamento agora 100% preciso

### Alterado

- **CLAUDE.md**: Adicionado Structured Reasoning & Planning Protocol
  - 9 regras sistemáticas para tomada de decisão
  - Análise de dependências, riscos, hipóteses
  - Protocolo de persistência e precisão

### Dados

- **Atualização de sorteios**: 27 novos concursos adicionados
  - Antes: Concurso #2920 (27/09/2025), 150 sorteios
  - Depois: Concurso #2947 (04/12/2025), 177 sorteios
  - Período: 30/09/2025 a 04/12/2025

---

## [1.3.0] - 2025-12-03

### Alterado

- **Upgrade para Next.js 16**: Major upgrade do framework
  - Next.js 15.5.4 -> 16.0.7
  - React 19.1.1 -> 19.2.1
  - Turbopack agora padrão para builds
  - Middleware renomeado para proxy (requisito do Next.js 16)
  - ESLint migrado para flat config (eslint.config.mjs)

### Adicionado

- **Ambiente de staging**: Infraestrutura para testes pré-produção
  - docker-compose.staging.yml (portas 3100/3401)
  - Scripts de deploy automatizado para staging
  - Observação atual: esses artefatos não existem no estado atual do repositório; o contrato vigente de staging está documentado em `docs/DEPLOY.md` e exige alvo remoto explícito.

### Corrigido

- **CSP para HTTP**: Headers de segurança agora detectam protocolo
  - `upgrade-insecure-requests` apenas em HTTPS
  - HSTS apenas em conexões seguras
  - Permite acesso via HTTP direto para testes

---

## [1.2.6] - 2025-12-03

### Adicionado

- **Novo favicon**: Design de bola de loteria com número 6
  - Gradiente cyan (cores primárias do app)
  - Bola principal branca com número 6
  - Bolas decorativas coloridas (amarelo, verde, rosa)
  - Apple Touch Icon (180x180) para iOS

---

## [1.2.5] - 2025-12-03

### Corrigido

- **Acentuação em português**: Corrigidos todos os acentos nas páginas legais
  - Privacy: Todos os acentos adicionados (Política, você, informações, etc.)
  - Terms: Todos os acentos adicionados (Última, aleatório, decisões, etc.)
  - Home disclaimer: Acentos corrigidos (NÃO, aleatória)

- **Footer duplicado**: Removido Footer das páginas Privacy e Terms
  - Footer já renderizado pelo layout.tsx global
  - Evita duplicação visual no rodapé

### Removido

- **REPOSITORY de APP_INFO**: URL do GitHub removida de constants.ts

---

## [1.2.4] - 2025-12-03

### Alterado

- **Privacy e Terms reescritos**: Abordagem minimalista e honesta
  - Privacy: 6 seções claras, foco em "não coletamos dados pessoais"
  - Terms: 7 seções com disclaimer agressivo sobre loteria ser aleatória
  - Isenção de responsabilidade reforçada
  - Removida falsa alegação de "assessoria jurídica"

- **Disclaimer na home page**: Aviso visível antes do botão de acesso
  - "Esta ferramenta NÃO aumenta suas chances de ganhar"
  - Link para termos de uso

### Removido

- **Google Analytics removido**: Decisão de privacidade
  - Removido GA4 do layout.tsx
  - Removidas constantes GA do CSP
  - Zero cookies de rastreamento = política de privacidade simples

---

## [1.2.2] - 2025-12-03

### Alterado

- **Rebranding**: Alterado nome do projeto de "Analyser" para "Analyzer" (padrão americano)
  - Atualizado em todas as telas (home, dashboard, generator, statistics, terms, privacy)
  - Atualizado metadados (title, OG tags, authors)
  - Atualizado constantes (APP_INFO.NAME, AUTHOR)
  - Atualizado docker startup logs
  - Atualizado testes unitários

---

## [1.2.1] - 2025-12-02

### Infraestrutura

- **Configuração Multi-Domínio**: Suporte para três domínios simultâneos
  - `megasena-analyzer.com.br` (domínio principal, TLD brasileiro)
  - `megasena-analyzer.com` (TLD genérico internacional)
  - `megasena-analyzer.online` (TLD moderno)
  - Traefik labels atualizados com regra `Host()` para todos os domínios
  - CORS configurado para aceitar origens de todos os domínios

- **Preparação para Cloudflare**: Arquivos de configuração para proxy reverso Cloudflare
  - `traefik-cloudflare.yaml`: Middleware para IPs confiáveis do Cloudflare
  - `traefik-cloudflare-tls.yaml`: Configuração de certificado de origem
  - `scripts/setup-cloudflare-firewall.sh`: Script UFW para restringir acesso a IPs Cloudflare
  - Proteção DDoS, WAF e CDN via Cloudflare (configuração manual necessária)

### Modificado

- **docker-compose**: Atualizado para multi-domínio
  - Labels Traefik para HTTP->HTTPS redirect
  - Configuração TLS SAN para certificado único
  - Variável `ALLOWED_ORIGINS` com lista de origens permitidas

- **app/layout.tsx**: Adicionado `metadataBase` para SEO
  - URLs canônicas geradas corretamente
  - OpenGraph e Twitter Cards com URLs absolutas
  - Suporte a alternates para SEO multi-domínio

- **.env.example**: Atualizado `ALLOWED_ORIGIN` para `ALLOWED_ORIGINS` (plural)
  - Alinhado com server.ts que já esperava lista separada por vírgulas

### Documentação

- Atualizado docs de deploy com instruções Cloudflare
- Adicionados scripts de automação para firewall

---

## [1.2.0] - 2025-12-02

### Corrigido

- **Fórmula de Atraso Médio** (`delay-analysis.ts`): Corrigida fórmula matemática incorreta
  - **Problema**: `(latestContest - 1) / totalOccurrences` não representava o espaçamento correto
  - **Solução**: Fórmula correta `latestContest / totalOccurrences` para calcular atraso esperado
  - **Impacto**: Estatísticas de atraso agora refletem valores matematicamente corretos

- **Violação de Regra no-emoji** (`statistics/page.tsx`): Emojis removidos da página de estatísticas
  - Substituídos emojis de fogo/gelo por ícones Lucide (`Flame`, `Snowflake`)
  - Alinhado com regra CLAUDE.md "Never use emojis!"

- **Edge case banco vazio** (`delay-analysis.ts`): Tratamento para banco de dados vazio
  - Retorna array vazio ao invés de erro quando não há sorteios
  - Previne crash em inicialização limpa

### Adicionado

- **Avisos estatísticos** (`statistics/page.tsx`): Disclaimers educativos
  - Seção Hot/Cold: Alerta sobre Falácia do Jogador e independência de eventos
  - Correlação de Prêmios: Explicação que valores dependem de acumulado/ganhadores, não números
  - Referência: [Lottery Number Frequency Analysis](https://pickitz.ai/articles/frequency-analysis.html)

- **Testes para DelayAnalysisEngine** (`tests/lib/analytics/delay-analysis.test.ts`, 12 testes)
  - Cobertura de fórmula de atraso, categorização, edge cases
  - Skip automático em ambiente in-memory (Vitest sem Bun)

### Modificado

- **Padronização de arredondamento**: Uso consistente de `roundTo()` em analytics
  - `prime-analysis.ts`: `Math.round(x * 100) / 100` -> `roundTo(x)`
  - `decade-analysis.ts`: Três instâncias migradas para `roundTo()`
  - `complexity-score.ts`: Padronizado para usar `roundTo()`

### Removido

- **Página de Changelog** (`/changelog`): Removida página web de changelog em favor do CHANGELOG.md no repositório
- **Link de Changelog no Footer**: Removido do menu Legal para simplificar navegação
- **Emails de contato nas páginas legais**: Removidos de Terms e Privacy para privacidade

### UI/UX

- **Páginas Terms e Privacy**: Layout redesenhado para consistência com dashboard
  - Adicionada barra de navegação superior com links para Estatísticas e Gerador
  - Aplicado background gradiente consistente (`bg-gradient-to-br from-background via-background to-primary/5`)
  - Adicionado Footer component para navegação e disclaimers
  - Estrutura flexbox para layout responsivo (`min-h-screen flex flex-col`)

### Testes

- **Novos testes para Footer** (`tests/components/footer.test.tsx`, 11 testes)
  - Validação de ausência do link changelog
  - Validação de presença de links Terms/Privacy/Dashboard
  - Cobertura de seções principais e links externos
  - **Total**: 95 testes (83 passando + 12 skipped para delay-analysis em ambiente in-memory)

## [1.1.3] - 2025-12-02

### Segurança

- CSP migrado para nonces via `proxy.ts` com `strict-dynamic`, `object-src 'none'`, COOP/COEP/CORP e HSTS preload em produção.
- Removido header estático com `'unsafe-inline'` do `next.config.js`; nonces propagados pelo layout.
- Adicionado `public/.well-known/security.txt` (RFC 9116) para canal de disclosure.
- Workflow `update-draws.yml` agora usa usuário `deploy` e caminho configurável, evitando acesso root.

### Testes

- Novos testes unitários para `buildCsp`/`buildSecurityHeaders` garantindo ausência de `unsafe-inline` em produção e presença de HSTS/COOP/COEP.

### Corrigido

- **CRÍTICO**: Eliminado anti-pattern de useEffect em paginação de apostas (`bet-list.tsx`)
  - **Problema**: Componente usava `useEffect` para resetar paginação quando resultado mudava, causando renderizações duplas
  - **Solução**: Implementado padrão de `key` prop recomendado pelo React para reset de estado
  - **Impacto**: Renderização única ao invés de dupla (effect), código mais idiomático
  - **Referência**: [React: You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect#resetting-all-state-when-a-prop-changes)

### Adicionado

- **Suite de Testes para Componentes React** (34 novos testes)
  - `tests/components/bet-list.test.tsx` (11 testes): Paginação, key prop pattern, regression
  - `tests/components/generator-form.test.tsx` (9 testes): Cleanup de AbortController, prevenção de memory leaks
  - `tests/components/theme-provider.test.tsx` (14 testes): localStorage persistence, media query cleanup, DOM manipulation
  - **Cobertura**: Todos os padrões críticos de useEffect e cleanup testados
  - **Resultado**: 52/52 testes passando (18 existentes + 34 novos)

- **Biblioteca @testing-library/jest-dom** para matchers do React Testing Library
  - Configurado em `tests/setup.ts` para todos os testes de componentes
  - Adiciona matchers como `toBeInTheDocument`, `toBeDisabled`, etc.

### Modificado

- **Otimização de dependency arrays em `theme-provider.tsx`**
  - Removido `storageKey` dos arrays de dependências (constante nunca muda)
  - Documentado trade-off com comentários explicativos e `eslint-disable`
  - **Justificativa**: `storageKey` sempre usa valor default 'megasena-theme', nunca passado como prop

- **Documentação expandida em CLAUDE.md e AGENTS.md**
  - Adicionadas diretrizes completas de useEffect best practices
  - Seção sobre ExecPlans e metodologia PLANS.md
  - Guidelines sobre ast-grep, concisão, e critical thinking

### Documentação

- **Comentários de código em padrões complexos**
  - `bet-list.tsx`: Explicação do padrão key prop vs useEffect
  - `generator-form.tsx`: Documentação do AbortController cleanup pattern
  - `theme-provider.tsx`: Justificativa para omissão de storageKey em deps
  - **Objetivo**: Facilitar manutenção futura e code reviews

## [1.1.2] - 2025-10-26

## [1.1.1] - 2025-10-01

### Corrigido

- **CRÍTICO**: Corrigido erro `SQLITE_IOERR_VNODE` (disk I/O error) no script de ingestão de dados
  - **Problema**: Script `pull-draws.ts` fazia 2921 commits individuais sem transação, causando I/O excessivo e falhas quando disco próximo da capacidade (>95%)
  - **Solução**: Implementado batch insert com transação única (`BEGIN TRANSACTION` / `COMMIT`)
  - **Impacto**: Redução de 99.9% em operações de disco (1 sync ao invés de 2921)
  - **Performance**: Ingestão de dados ~100-1000x mais rápida

### Adicionado

- **Modo Incremental no `pull-draws.ts`** (`--incremental` flag)
  - Permite adicionar apenas sorteios novos sem sobrescrever dados existentes
  - Usa `INSERT OR IGNORE` ao invés de `INSERT OR REPLACE`
  - Estatísticas detalhadas: mostra quantos sorteios foram adicionados vs ignorados
  - Casos de uso:
    - Atualizações diárias/semanais para adicionar apenas novos sorteios
    - Preservar modificações manuais em sorteios existentes
    - Reduzir tempo de processamento em atualizações frequentes
  - Exemplo: `bun scripts/pull-draws.ts --limit 50 --incremental`

- **Script de Otimização de Banco** (`scripts/optimize-db.ts`)
  - Checkpoint automático do WAL (Write-Ahead Log) com `PRAGMA wal_checkpoint(TRUNCATE)`
  - Recuperação de espaço em disco via `VACUUM`
  - Análise de índices para otimização de queries via `ANALYZE`
  - Estatísticas de tamanho do banco de dados
  - Uso recomendado: Executar após grandes ingestões de dados ou semanalmente

### Modificado

- **Transações no `pull-draws.ts`** (linhas 104-147, 174-180)
  - Todos os inserts agora executam dentro de uma única transação
  - Rollback automático em caso de erro para prevenir estado inconsistente
  - Tratamento de erro melhorado para operações de transação
  - Contadores de estatísticas para novos vs existentes
  - Função `saveDraw` agora retorna boolean indicando se foi inserido

### Documentação

- Documentado novo script `optimize-db.ts` em README.md e CLAUDE.md
- Adicionadas best practices para operações de banco de dados
- Alertas sobre requisitos de espaço em disco para SQLite WAL mode

### Performance

- **Batch Inserts**: 99.9% menos operações de I/O (2921 -> 1)
- **WAL Checkpoint**: Libera espaço do arquivo WAL de volta para o disco
- **VACUUM**: Compacta banco e recupera páginas não utilizadas
- **ANALYZE**: Melhora planos de execução de queries ao atualizar estatísticas

### Notas Importantes

- **Espaço em Disco**: SQLite WAL mode requer espaço temporário durante writes. Recomendado manter pelo menos 15-20% de espaço livre no disco.
- **Manutenção**: Execute `bun scripts/optimize-db.ts` após ingestões grandes ou semanalmente para manter performance.

---

## [1.1.0] - 2025-10-01

### Adicionado - Docker e DevOps

- **Dockerização Completa**: Multi-stage Dockerfile otimizado para produção
  - Imagem Alpine-based (~200-250 MB comprimida)
  - Execução como usuário não-root para segurança
  - Health checks integrados
  - Suporte a dumb-init para graceful shutdown
- **Docker Compose**: Configurações para desenvolvimento e produção
  - `docker-compose.yml` para ambiente local
  - `docker-compose.prod.yml` com overrides de produção
  - Volumes persistentes para SQLite
  - Resource limits configuráveis
- **CI/CD Automatizado**: Pipeline completo via GitHub Actions
  - Linting e type checking automáticos
  - Testes unitários com cobertura
  - Build e push de imagens Docker para GHCR
  - Security scanning com Trivy
  - Deploy automático em push para main
  - Workflow de rollback manual
- **Backup Automatizado de Banco de Dados** (`scripts/backup-database.ts`)
  - Backups timestamped com verificação de integridade
  - Política de retenção configurável (30 dias / 50 backups)
  - Limpeza automática de backups antigos
  - Suporte a agendamento via cron
  - Estatísticas detalhadas de backup

### Adicionado - Funcionalidades

- **CORS (Cross-Origin Resource Sharing)**: Configuração completa no API server
  - Whitelist configurável de origens permitidas via `ALLOWED_ORIGIN`
  - Suporte a preflight requests (OPTIONS)
  - Headers CORS em todas as respostas da API
  - Logs de tentativas de acesso não autorizadas
- **Graceful Shutdown**: Script Docker com gerenciamento avançado de sinais
  - Tratamento correto de SIGTERM/SIGINT
  - Shutdown ordenado (Next.js -> API -> cleanup)
  - Logs de uptime e status
  - Prevenção de múltiplos shutdowns simultâneos

### Corrigido

- **CRÍTICO**: Configuração de API rewrite em `next.config.js`
  - **Problema**: URL hardcoded (`http://localhost:3201`) não funcionava em Docker ou deployments distribuídos
  - **Solução**: Implementadas variáveis de ambiente `API_HOST` e `API_PORT`
  - **Impacto**: Suporte completo para containers Docker e arquiteturas multi-servidor
- **Linting**: Removida função `importBunSqlite` não utilizada em `lib/db.ts`
  - Corrige erro de linting que bloqueava CI/CD
  - Build agora passa com `--max-warnings=0`

### Documentação

- **Guia Completo de Deployment Docker**
  - Quick start para desenvolvimento local
  - Instruções detalhadas de deployment
  - Configuração de environment variables
  - Gerenciamento de banco de dados
  - Troubleshooting completo
  - Procedimentos de rollback
  - Migração de PM2 para Docker
  - Best practices de segurança e performance
- **Plano de Implementação** (`docs/IMPLEMENTATION_PLAN.md`)
  - Roadmap detalhado de todas as fases
  - Métricas de sucesso
  - Estratégias de mitigação de riscos
  - Timeline de implementação
- **Análise de Deployment** (`docs/DOCKER_DEPLOYMENT_PLAN.md`)
  - Comparação Docker vs PM2
  - Arquitetura de containers
  - Estratégias de CI/CD

### Segurança

- **Execução como usuário não-root** em containers Docker
- **Security scanning automático** via Trivy no CI/CD
- **CORS configurável** para prevenir ataques cross-origin
- **Resource limits** para prevenir DoS
- **Secrets via environment variables** (nunca commitados)

### Performance

- **Multi-stage Docker builds**: Redução de ~70% no tamanho da imagem
- **BuildKit caching**: Builds ~80% mais rápidos após primeira execução
- **Layer optimization**: Camadas ordenadas por frequência de mudança
- **Production-ready**: Configuração otimizada para produção

### Alterações de Infraestrutura

- **Novo método de deployment primário**: Docker (PM2 mantido como fallback)
- **CI/CD totalmente automatizado**: Push to deploy
- **Backup automatizado**: Agendável via cron
- **Health monitoring**: Endpoints e Docker health checks

### Notas de Migração

#### De PM2 para Docker

1. **Backup obrigatório** do banco de dados antes da migração
2. **Testar localmente** com `docker compose up` antes de produção
3. **Manter PM2 configurado** como fallback durante período de transição
4. **Monitorar por 24-48h** após migração para Docker
5. Ver documentação de deployment seção "Migration from PM2"

#### Variáveis de Ambiente Novas

```bash
# Obrigatórias para Docker
API_HOST=localhost          # Nome do host do API server
API_PORT=3201              # Porta do API server

# Opcionais
ALLOWED_ORIGIN=http://localhost:3000,https://seu-dominio.com
BACKUP_RETENTION_DAYS=30   # Dias de retenção de backup
BACKUP_MAX_COUNT=50        # Número máximo de backups
```

Ver `.env.example` atualizado para lista completa.

### Breaking Changes

Nenhuma breaking change nesta versão. Totalmente retrocompatível com v1.0.x.

### Próximos Passos (v1.2.0)

- Playwright E2E tests
- Kubernetes support (Helm charts)
- Database read replicas
- Redis caching layer
- Prometheus + Grafana monitoring

---

## [1.0.3] - 2025-10-01

### Corrigido

- Corrigido erro React "does not recognize the `asChild` prop on a DOM element" no componente Button ao remover a propagação não intencional da prop para o elemento DOM nativo.

### Refatorado

- Página de estatísticas (`app/dashboard/statistics/page.tsx`) agora busca dados da API Bun ao invés de computar diretamente no servidor Next.js, resolvendo problemas de compilação com `bun:sqlite` no ambiente Next.js.
- Melhorada a lógica de inicialização do banco de dados (`lib/db.ts`) para lidar com requisitos de runtime Bun de forma mais eficaz, incluindo verificações de ambiente e tratamento de erros aprimorado.

### Documentação

- Reorganizada estrutura de documentação técnica: movidos arquivos de revisão e planos de agentes para o subdiretório `docs/AGENTS_PLAN/` para melhor organização.
- Adicionada revisão "Fresh Eyes Review" (2025-10-01) documentando a análise técnica da arquitetura e melhorias prioritárias.

## [1.0.2] - 2025-09-30

### Corrigido

- Ajustado o endpoint `POST /api/generate-bets` para validar o orçamento recebido e utilizar `generateOptimizedBets`, evitando exceções em runtime quando o payload vinha no formato incorreto.
- Eliminados avisos de `implicit any` nas páginas do dashboard ao tipar as respostas das APIs, garantindo compatibilidade com o TypeScript estrito.

### Adicionado

- Ambiente de banco de dados em memória para a suite do Vitest, permitindo executar os testes automatizados em contextos Node (como o runner do Vitest) sem depender de `bun:sqlite`.
- Arquivo `.env.example` documentando as variáveis `NEXT_PUBLIC_BASE_URL`, `API_PORT` e `ALLOWED_ORIGIN`.
- Dependências de teste `jsdom`, `@types/jsdom` e `@testing-library/react` para suportar o ambiente JSDOM configurado no Vitest.

### Documentação

- Atualizado o README com as novas variáveis de ambiente, o corpo esperado do endpoint de geração de apostas e instruções sobre a camada em memória usada nos testes.
- Registrada no `docs/BUN_RUNTIME_FIX.md` a estratégia de fallback em memória para o Vitest.

## [1.0.1] - 2025-09-30

### Modificado

- **BREAKING CHANGE**: Migrado de `better-sqlite3` para `bun:sqlite` (SQLite nativo do Bun)
  - Resolve problemas de compatibilidade ABI com módulos nativos do Node.js
  - Melhor performance e integração com runtime Bun
  - Não requer compilação de binários nativos
  - **Nota**: Projeto agora requer Bun como runtime (não funciona com Node.js)

### Corrigido

- **CRÍTICO**: Corrigido bug grave no cálculo de frequências de números (lib/analytics/statistics.ts:62-79)
  - Frequências estavam sendo calculadas incorretamente devido a uso de LIMIT 1 em query SQL
  - Agora conta todas as ocorrências corretamente através de COUNT(\*)
  - Todas as estatísticas de frequência agora refletem dados reais históricos
- **CRÍTICO**: Corrigidos timeouts na busca de dados históricos da API CAIXA
  - Timeout aumentado de 10s para 30s para lidar com respostas lentas
  - Número máximo de tentativas aumentado de 3 para 5
  - Backoff exponencial aprimorado: 2s, 4s, 8s, 16s, 32s (antes: 1s, 2s, 4s)
  - Adicionado delay de 3x após erros para evitar rate limiting
  - Busca de dados agora continua em caso de erro individual ao invés de abortar completamente

### Adicionado

- Classes CSS utilitárias para shadows (shadow-glow, shadow-elegant, hover:shadow-glow)
- Arquivo .env.example para documentação de variáveis de ambiente
- Implementação de exponential backoff no cliente da API CAIXA
- Cache ETag para requisições HTTP otimizadas (reduz bandwidth e latência)
- Sistema de retry robusto com backoff exponencial (2s, 4s, 8s, 16s, 32s)
- Rate limiting progressivo após 50+ requisições bem-sucedidas (previne sobrecarga da API)
- Constantes para valores "mágicos" em BET_ALLOCATION e STATISTICS_DISPLAY
- Tipos de retorno explícitos em todas as funções exportadas
- Suite completa de testes para StatisticsEngine (12 casos de teste)
- Índices de performance no banco de dados (migrations/002_add_performance_indexes.sql)
  - Índices em todas as colunas number_1 a number_6
  - Índice para consultas de sorteios acumulados
  - Índice parcial para consultas de prêmios

### Modificado

- Refatorado: Removidos valores hardcoded, substituídos por constantes semânticas
- Melhorado: Error handling com try-catch em updateNumberFrequencies()
- Otimizado: Queries SQL para frequências agora usam COUNT() ao invés de .all().length
- Aprimorado: Tipo de retorno Promise<NextResponse> nas rotas da API

### Documentação

- Adicionado CODE_REVIEW_PLAN.md com análise completa de bugs e melhorias
- Documentadas todas as correções críticas e suas justificativas técnicas
- Adicionados comentários inline explicando algoritmos de frequência

### Performance

- Queries de frequência ~60x mais rápidas com novos índices de banco de dados
- Cache HTTP reduz latência em até 95% para dados já buscados
- Exponential backoff previne sobrecarga da API CAIXA em caso de falhas

## [1.0.0] - 2025-09-30

### Adicionado

- Dashboard principal com navegação intuitiva
- Módulo de estatísticas avançadas da Mega-Sena
  - Análise de frequência de números
  - Padrões de números pares/ímpares
  - Distribuição por dezenas
  - Análise de sequências
- Gerador inteligente de apostas
  - Geração baseada em análise estatística
  - Suporte a apostas simples e múltiplas
  - Otimização de orçamento
  - Seletor de estratégias
- Integração com API oficial da CAIXA
- Sistema de armazenamento local com SQLite
- Testes automatizados (Vitest)
- Documentação completa do projeto

### Segurança

- Implementação de Content Security Policy (CSP)
- Proteção contra XSS e CSRF
- Rate limiting nas chamadas de API
- Validação rigorosa de entrada de dados

---

## Formato do Versionamento

- **MAJOR**: Mudanças incompatíveis na API
- **MINOR**: Funcionalidades adicionadas de forma retrocompatível
- **PATCH**: Correções de bugs retrocompatíveis

---

## Tipos de Mudanças

- `Adicionado` para novas funcionalidades
- `Modificado` para mudanças em funcionalidades existentes
- `Depreciado` para funcionalidades que serão removidas
- `Removido` para funcionalidades removidas
- `Corrigido` para correções de bugs
- `Segurança` para correções de vulnerabilidades
