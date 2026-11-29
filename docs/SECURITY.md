# Segurança

## Superfícies de execução

Produção e staging rodam num Worker Cloudflare (vinext) cuja API vive no Durable Object SQLite privado `MegaSenaData`; o caminho Next.js standalone + API Bun em Docker continua disponível apenas para uso local e recuperação. As seções Bun/proxy abaixo valem para esse caminho de recuperação, e versão pública, CSP e hidratação são verificadas no Worker depois de cada deploy.

No Worker, `lib/api/handler.ts` mantém validação, CORS, pseudonimização e headers defensivos. `cloudflare/worker.ts` usa `cf-connecting-ip` como metadado do visitante e encaminha a API para o Durable Object privado `MegaSenaData`. Chamadas server-side usam o binding `DATA`; um header público não autoriza bypass de rate limit. O Worker não marca chamada nenhuma como interna: uma chamada server-side sem IP de visitante entra no bucket compartilhado `unknown`. A isenção interna existe só no adaptador Bun (destino loopback com `INTERNAL_API_SECRET`). Os buckets de 100 requisições/minuto persistem no SQLite do objeto. `IP_HASH_SECRET` continua obrigatório, com no mínimo 32 caracteres.

Banco e sinks de log são selecionados por contexto, sem reutilizar um banco global entre operações concorrentes. Ingestão valida antes da transação e grava concursos/caches atomicamente. Importação, status e atualização ficam privados ao binding; verificar a impossibilidade de acesso por HTTP público como controle negativo de staging. Logs, auditoria e backup mantêm os limites existentes. A observabilidade do Worker está habilitada; os logs do provedor são distintos da retenção SQL da aplicação (ver docs/LGPD-COMPLIANCE.md); não registrar segredos, IPs brutos ou dados privados em logs públicos.

## CSP em produção

O projeto usa CSP nonce-based em `proxy.ts` e `lib/security/csp.ts`.

- `script-src` de produção usa `nonce` + `strict-dynamic` e não usa `unsafe-inline`.
- `style-src` de produção usa o mesmo `nonce`, não usa `unsafe-inline` e não libera hosts externos. Não há exceção `style-src-attr`: sem diretiva própria, os atributos `style` seguem `style-src`, que não aceita `unsafe-inline`. O HTML do servidor não renderiza `style=`.
- `font-src` e `connect-src` aceitam só a própria origem (`font-src` também `data:`): `next/font` hospeda a fonte no site e só o servidor fala com a CAIXA.
- O código do navegador não importa `zod`: o zod v4 testa `eval` ao carregar e a CSP, sem `unsafe-eval`, registra violação. Validação com zod fica no servidor (`app/_lib/route-params.ts`, `lib/api/`); `tests/components/client-bundle-boundary.test.tsx` guarda essa fronteira.
- `proxy.ts` não emite `upgrade-insecure-requests` nem HSTS, porque o standalone do Next pode derivar `request.url` de headers encaminhados antes do middleware validar o peer; aplique HSTS no reverse proxy que termina TLS.
- JSON-LD deve passar pelos componentes em `components/seo/json-ld.tsx`, que aplicam nonce e escapam `<`.

### Verificação de CSP na borda

Depois de deploys ou mudanças em Cloudflare/Traefik, rode:

```bash
bun run security:csp:edge
```

O comando busca a home pública e `/api/health`, compara os headers com o contrato do app e falha quando:

- `script-src` ou `style-src` públicos perdem o nonce por request;
- `script-src` público volta a aceitar `unsafe-inline` ou `unsafe-eval`;
- `/api/health` deixa de retornar a CSP deny-by-default da API Bun;
- a borda expõe headers externos/obsoletos que indicam middleware de headers fora do app.

Se o comando falhar enquanto o HTML ainda mostra `Link` com `nonce=`, a aplicação gerou o nonce e a CSP foi substituída depois dela. Verifique, nessa ordem:

1. Cloudflare Response Header Transform Rules com operação `Set static`/`Set dynamic` em `Content-Security-Policy`;
2. Cloudflare Client-side security/Page Shield em modo `Allow`, que adiciona CSP de bloqueio e não suporta nonce;
3. Snippets/Workers que definam headers de segurança;
4. middleware de headers do Traefik/Nginx/reverse proxy, que deve emitir HSTS mas não deve definir CSP.

Se a mesma CSP ampla aparece em HTML e `/api/health`, priorize uma regra compartilhada de response headers na borda/proxy. Page Shield/Client-side security é uma hipótese mais fraca nesse padrão porque também houve substituição da CSP deny-by-default da API JSON. Se o HTML contém `__CF$cv$params` ou `/cdn-cgi/challenge-platform/scripts/jsd`, Cloudflare JavaScript Detections está ativo; remova primeiro a regra que substitui a CSP e valide se o Cloudflare passa a preservar/propagar os nonces da aplicação.

Quando a mesma CSP não-app aparece na home e na API, o verificador imprime um fingerprint curto (`sha256:<16 hex>`), as diretivas/fontes suspeitas, o dono provável da sobrescrita e ações de remediação públicas. `shared_response_headers` é o diagnóstico esperado para CSP idêntica em HTML e API com nonce ainda presente no HTML; nesse caso, compare o fingerprint com Response Header Transform Rules ou middleware de headers do proxy antes de investigar Page Shield. O fingerprint não substitui o Trace nem autoriza publicar IDs de regras, hosts, caminhos reais, contas ou detalhes privados do deploy.

Se houver uma URL de origem direta fora da borda pública, defina `ORIGIN_BASE_URL` apenas no ambiente local/operacional:

```bash
ORIGIN_BASE_URL=https://origin.example.com bun run security:csp:edge
```

O comando compara home e `/api/health` da origem direta com a borda pública, mas não imprime a URL de origem. Se a origem direta mantiver a CSP nonce-based e a API deny-by-default enquanto a borda pública falha, a substituição acontece depois da aplicação; priorize Cloudflare/Traefik. Nunca coloque hosts, IPs, caminhos reais ou URLs privadas em `.env.example`, commits, issues ou logs públicos.

Se houver token Cloudflare com acesso read-only à zona, o mesmo comando também lista Response Header Transform Rules e políticas Client-side security/Page Shield candidatas:

```bash
CLOUDFLARE_API_TOKEN=<token-redigido> CLOUDFLARE_ZONE_NAME=megasena-analyzer.com.br bun run security:csp:edge
```

O token não é impresso. Use `CLOUDFLARE_ZONE_ID` no lugar de `CLOUDFLARE_ZONE_NAME` quando já souber o ID da zona.
O resultado diferencia três estados: zona inacessível ao token, falha parcial de leitura de Rulesets/Page Shield e zona acessível sem regra candidata. Só trate "sem regras candidatas" como evidência depois que o comando confirmar que a zona foi resolvida.

Para atribuir a regra ativa com Cloudflare Trace, use também `CLOUDFLARE_ACCOUNT_ID`. O token precisa da permissão read-only `Allow Request Tracer Read`; o comando envia `GET` para `CLOUDFLARE_TRACE_URL` ou para a home pública por padrão e imprime apenas nomes/descrições de passos matched que citam CSP:

```bash
CLOUDFLARE_API_TOKEN=<token-redigido> CLOUDFLARE_ACCOUNT_ID=<account-id-redigido> bun run security:csp:edge
```

Se Trace não listar nenhum passo CSP, volte para Rulesets/Page Shield e reverse proxy; Trace depende do account correto e de uma URL pertencente a esse account.
Use `CLOUDFLARE_TRACE_HEADERS_JSON` apenas com headers públicos de simulação, como `User-Agent`; não coloque cookies, bearer tokens ou segredos nesse JSON. `CLOUDFLARE_TRACE_SKIP_RESPONSE=true` e `CLOUDFLARE_TRACE_SKIP_CHALLENGE=true` são opt-ins para reproduzir avaliação de regras sem mudar configuração remota.

### Decisão sobre nonce vs CSP estática/SRI

Em 2026-05-14 foi testada a alternativa com CSP estática e SRI do Next.js.

Resultado observado:

| Variante         | Cache da home                                                   | Hidratação                                                                                         | Decisão   |
| ---------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | --------- |
| CSP estática/SRI | `s-maxage=31536000`, `x-nextjs-prerender: 1`                    | Falha; a página fica no estado "Carregando aplicação" por bloqueio de scripts inline do App Router | Rejeitada |
| CSP nonce-based  | `private, no-cache, no-store` para páginas protegidas por nonce | Funciona sem violações CSP no navegador                                                            | Mantida   |

A perda de cache estático é aceita porque a alternativa estrita quebra a aplicação com o runtime atual do App Router. Reavalie esta decisão somente quando o Next.js suportar este fluxo sem scripts inline de streaming, ou quando houver um teste E2E que prove hidratação completa sem `unsafe-inline`.

## Headers da API Bun

A superfície `/api/*` roda em `server.ts` fora do servidor Next.js. Por isso ela não deve depender apenas do `proxy.ts` para headers defensivos.

Todas as respostas da API Bun passam por `buildApiSecurityHeaders()` e devem manter:

- CSP deny-by-default para respostas JSON: `default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: no-referrer`
- COOP/CORP restritivos
- HSTS somente em produção quando a requisição chega como HTTPS

O CORS público permanece baseado em allowlist de origem. Como a API não usa autenticação via `Authorization`, o preflight deve aceitar apenas `Content-Type` até existir uma necessidade real e testada de ampliar essa superfície. Preflights em `/api/*` também consomem o orçamento de rate limit para evitar abuso de `OPTIONS`.

Endpoints JSON mutáveis rejeitam `Content-Type` ausente ou não JSON com `415`, reduzindo abuso por requisições simples cross-site que não passam por preflight CORS.

Todos os endpoints públicos devem declarar e respeitar métodos HTTP permitidos. Métodos não suportados retornam `405` com header `Allow` antes de executar handlers analíticos. O rate limit de 100 requisições/minuto por identificador de cliente cobre toda a superfície `/api/*`, incluindo `/api/health` e preflights CORS.

## Logs e auditoria

Metadados operacionais de logs e auditoria usam sanitização recursiva compartilhada antes de saída/persistência. O helper redige chaves sensíveis aninhadas, limita profundidade, limita arrays e trata ciclos para evitar vazamento acidental ou payloads excessivos.

Texto de query rejeitado não é guardado como veio: uma requisição inválida a `/api/trends` registra `period` apenas como um valor conhecido ou `invalid`, nunca o texto enviado, que poderia ter qualquer tamanho e ficaria 400 dias na auditoria.

## Confiança em proxy

`TRUST_PROXY_HEADERS=true` permite usar `CF-Connecting-IP`, `X-Real-IP` ou `X-Forwarded-For` para rate limiting/auditoria, mas somente quando o peer do socket é loopback ou está explicitamente listado em `TRUSTED_PROXY_IPS`, e o valor encaminhado é um IP válido. A precedência privilegia headers normalmente sobrescritos pelo edge (`CF-Connecting-IP`, depois `X-Real-IP`) antes de cair para `X-Forwarded-For`. O proxy reverso deve remover ou sobrescrever headers de IP recebidos do cliente; não preserve cadeias arbitrárias de `X-Forwarded-For`.

**Invariante operacional (obrigatória).** Todo header dessa lista precisa ser reescrito pelo edge público a cada requisição. Um header apenas repassado é controlado pelo cliente — e como ele vira a chave do rate limit e o hash de cliente auditado, quem alcançar a origem diretamente ganha um bucket novo por requisição e passa dos 100 req/min. `CF-Connecting-IP` é definido pela Cloudflare e não é reescrito por um Traefik/Nginx intermediário. Portanto, escolha uma das duas garantias:

1. a origem só é alcançável através da Cloudflare (firewall restrito às faixas Cloudflare ou Cloudflare Tunnel); **ou**
2. defina `TRUSTED_CLIENT_IP_HEADER` com o **único** header que o seu próprio proxy reescreve (por exemplo `x-real-ip`). Com essa variável definida, a aplicação ignora os demais headers de IP.

Sem uma das duas, o rate limit é contornável por quem descobrir o endereço da origem. O impacto é de disponibilidade — os dados servidos são públicos e não há autenticação —, mas a mitigação é barata e deve ser aplicada. Na API Bun, `X-Forwarded-Proto` segue o mesmo limite para cálculo de requisição segura/HSTS. No `proxy.ts` do Next, HSTS e `upgrade-insecure-requests` não são emitidos porque o middleware não valida o peer de socket e o standalone pode derivar `request.url` de headers encaminhados. HSTS para TLS terminado deve ser aplicado no reverse proxy. Se a API Bun for exposta diretamente à internet, headers de proxy enviados pelo cliente são ignorados.

Chamadas server-side (páginas SSR e a server action do gerador) repassam à API, byte a byte, os headers de IP de cliente da requisição da página (`lib/api/forwarded-client-ip.ts`). Isso não cria confiança nova — o rewrite `/api/*` já repassa os headers do navegador sem alteração, e a API aplica as mesmas regras de `TRUST_PROXY_HEADERS`/peer confiável aos dois caminhos —, mas, com `TRUST_PROXY_HEADERS=true` (contrato de produção), faz cada chamada contar no bucket do visitante em vez de todos dividirem o bucket de `127.0.0.1`. Esse helper roda no processo Next: se `TRUSTED_CLIENT_IP_HEADER` fixar um header, defina-o também ali, não só na API Bun.

`INTERNAL_API_SECRET` (mínimo de 32 caracteres) é aceito somente quando o peer é loopback e o segredo bate em comparação constante; headers enviados por clientes públicos não são suficientes. Uma chamada interna válida só fica isenta do rate limit quando **não** traz nenhum header de IP de cliente. O critério é a presença do header, não o valor resolvido: um `CF-Connecting-IP: 127.0.0.1` forjado, ou um valor inválido que cai para o peer loopback, não compra a isenção. Quando traz, a chamada é cobrada do visitante — do contrário a server action de geração de apostas seria um caminho sem limite até `/api/generate-bets`. Com `TRUST_PROXY_HEADERS` desligado nenhum cliente é identificável em caminho algum, e a isenção permanece.

## Secret scanning

O repositório não mantém baseline de segredos rastreado em Git. O CI faz checkout completo e executa `bun run security:secrets` na árvore fonte e `bun run security:secrets:history` em todo o histórico alcançável. O primeiro copia apenas arquivos rastreados/não ignorados para um diretório temporário e roda `gitleaks dir`; o segundo usa `gitleaks detect --redact` e falha quando encontra um achado.
Os scanners da árvore e do histórico compartilham esse pin do índice multiarch e executam o contêiner com `--network=none`; atualize o pin central em `scripts/security-tool-images.ts`, nunca os consumidores separadamente.
O pre-commit usa a interface atual do Gitleaks 8, `gitleaks git --staged --redact`;
`protect --staged` pertence à CLI antiga e não deve reaparecer.

Para repetir localmente a validação do histórico Git completo, rode `bun run security:secrets:history`. O comando grava o relatório redigido em `.tmp/gitleaks-history-redacted.json`, resume regras/arquivos afetados e classifica quais branches/tags ainda alcançam cada commit com achados. Não publique o relatório bruto em issues, PRs ou documentação.

Varreduras de histórico com `gitleaks detect` podem apontar commits antigos. Se um achado histórico for confirmado como segredo real, faça rotação da credencial antes de qualquer limpeza de histórico.

### Runbook para achados históricos

Use este fluxo antes de qualquer rewrite de histórico:

1. Gere relatório redigido:
   ```bash
   bun run security:secrets:history
   ```
2. Use o campo `reachability` do resumo para separar achados alcançáveis por `main`/tags públicas daqueles limitados a branches locais.
3. Classifique cada arquivo/regra sem expor valores de segredo em issue, PR ou documentação pública:
   - **Crítico**: commit alcançável por branch remota ou tag pública e regra compatível com credencial real.
   - **Alto**: commit alcançável apenas por tag antiga ou branch local compartilhada.
   - **Médio**: falso positivo provável, mas com formato de credencial suficiente para exigir confirmação do dono do serviço.
4. Para qualquer segredo real, crie credencial nova primeiro, atualize o serviço consumidor e teste o novo acesso.
5. Revogue a credencial antiga somente depois que o novo acesso estiver funcionando.
6. Só então planeje limpeza de histórico com janela de coordenação, porque `git filter-repo`/BFG exige force-push e re-clone/rebase de clones existentes.
7. Antes do rewrite, registre publicamente apenas metadados seguros: regras afetadas, nomes de arquivos, commits abreviados, branches/tags alcançáveis e decisão de rotação. Nunca registre valores, hashes integrais de segredo, URLs autenticadas ou headers de autorização.
8. Em rewrite de histórico, trate tags públicas como parte do escopo. Um commit removido de `main` mas ainda alcançável por tag continua exposto.
9. Depois do rewrite, valide:
   ```bash
   bun run security:secrets:history
   bun run security:secrets
   ```
10. Confirme que `git branch -r --contains <commit>` e `git tag --contains <commit>` não retornam refs públicas para commits removidos.
11. Publique aviso de manutenção para consumidores do repositório pedindo re-clone ou rebase a partir do novo histórico. Não preserve refs antigas no remoto.

Não execute rewrite de histórico enquanto a rotação da credencial não estiver concluída. Rewrite reduz exposição futura, mas não revoga uma credencial já publicada.

## Fixação de dependências de build

As GitHub Actions externas são fixadas pelo SHA completo do commit, com a versão original preservada em comentário.
As imagens base do Docker são fixadas pelo digest multiarch `sha256`.
Para atualizar uma Action, escolha e audite a versão, resolva sua tag com `gh api`, e altere o SHA e o comentário juntos.
Para atualizar uma imagem, use `docker buildx imagetools inspect`, fixe o digest do índice multiarch e valide o build antes da revisão.

O workflow de release constrói a imagem no GHCR sem tags finais, usando apenas seu
digest canônico como área de staging. Trivy examina esse mesmo digest com
`exit-code: 1`; somente depois do scan o job `publish` aplica as tags de branch,
versão, SHA e `latest`. A promoção usa `imagetools create --prefer-index=false` e
falha se o digest promovido divergir do digest escaneado. Nunca volte a escanear uma
tag mutável nem reconstrua a imagem entre scan e publicação.

React Doctor é uma dependência de desenvolvimento resolvida pelo `pnpm-lock.yaml`.
`bun run doctor` e o pre-commit executam somente o binário em `node_modules`; não use
`npx`, `pnpm dlx`, instalação global nem `@latest` como fallback. Se as dependências
não estiverem instaladas, rode `pnpm install --frozen-lockfile`.

## Overrides de dependências

Os overrides em `pnpm-workspace.yaml` (chave `overrides`) existem para manter `pnpm audit` limpo contra vulnerabilidades transitivas enquanto os pacotes ascendentes ainda não resolvem versões seguras. O campo `overrides` top-level do `package.json` (formato npm/Bun) é ignorado silenciosamente pelo pnpm — nunca declare pins lá.

Overrides atuais de segurança:

Next.js e eslint-config-next usam 16.4.6, fora do intervalo afetado por
[GHSA-vcvr-r3jv-pc5j](https://github.com/advisories/GHSA-vcvr-r3jv-pc5j) e dos avisos corrigidos em 16.4.1,
como os críticos [GHSA-2464-fhr4-w9xw](https://github.com/advisories/GHSA-2464-fhr4-w9xw) e
[GHSA-673q-mjm6-r5xr](https://github.com/advisories/GHSA-673q-mjm6-r5xr).
Os peers de desenvolvimento têm overrides específicos para `ajv-formats>ajv`
(API AJV 8, preservando AJV 6 no ESLint) e `css-tree >=3.2.1 <4`.
`pnpm peers check` deve confirmar compatibilidade além do audit de segurança.

- `@babel/core`
- `brace-expansion >=5.0.12` (GHSA-q2hr-2g5m-vwhr, GHSA-qhr7-859c-m2p7, GHSA-6j4f-fj2g-mc7p)
- `fast-uri >=3.1.8 <4` (GHSA-hrr3-gc8f-f4qj)
- `flatted`
- `js-yaml`
- `picomatch`
- `postcss`
- `ws`

Remova um override apenas quando:

1. o pacote ascendente resolver versão segura sem override;
2. `pnpm install` atualizar o `pnpm-lock.yaml` sem reintroduzir a versão vulnerável;
3. `pnpm audit` continuar retornando `No known vulnerabilities found`;
4. `bun run lint`, `bun run typecheck`, `bun run test -- --run --coverage`, `bun run test:sqlite` e `bun run build` passarem, com verificação de UI pelo Argent nesta revisão conforme o README.
### Mitigação local de `braces`

[GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm)
afeta `braces <=3.0.3` por esgotamento da pilha. Em 2026-10-03, o registro
não publica uma versão corrigida. O pacote entra pelas ferramentas de build.
O limite de caracteres existente não limita a profundidade dos padrões.

O override fixa `3.0.3` e o patch pnpm limita chaves e parênteses a 100 níveis.
Antes de `compile`, `expand` e `stringify`, uma validação iterativa também
protege ASTs fornecidas diretamente: rejeita profundidade excessiva, ciclos,
cadeias cíclicas de pais e árvores acima de 20.000 visitas. Opções do chamador
não aumentam esses limites. Campos escalares da AST têm seus tipos validados
antes de qualquer coerção. Padrões comuns, ranges, literais e o limite aceito
têm controles positivos em `tests/security/braces.test.ts`.

O audit do registro enxerga a versão original, sem avaliar patches locais.
Por isso, `auditConfig.ignoreGhsas` tem uma exceção somente para esse advisory.
Todos os caminhos de audit no CI executam **antes** `bun run security:audit-exceptions`,
contra a dependência realmente instalada. A suíte falha sem a proteção; a
exceção não libera outro advisory. Localmente, execute esse gate antes de
`pnpm audit`. A proteção deve ser reavaliada em cada atualização de dependências.

Quando houver versão oficial corrigida, atualize o lockfile e remova juntos o
override, o patch e essa exceção, após executar a regressão e os gates completos.
Mantenha testes relevantes para provar que a correção oficial cobre os casos.

### Exceção de audit para `minimatch` 3.1.4

[GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249)
(publicado em 2026-10-30) declara `minimatch <11.0.1`, com correção só na
11.0.1. A amplificação ocorre em `firstPhasePreProcess()`, o otimizador da
linha 7+ que, com `optimizationLevel >= 2`, clona entradas de `globParts`
dentro de um laço de ponto fixo. A linha 3.x instalada aqui não tem esse
otimizador: cada padrão expandido gera exatamente uma entrada. O pacote entra
apenas pelas ferramentas de desenvolvimento (ESLint, `eslint-config-next`,
React Doctor); `pnpm audit --prod` já era limpo. Saltar para a 11.x quebraria
o ESLint 9.

`tests/security/minimatch.test.ts` prova, contra a cópia instalada, que a
versão é a 3.1.4, que o código não contém o otimizador e que o padrão do
advisory mantém uma única entrada em qualquer tamanho, com controle positivo de
expansão de chaves. O controle negativo foi conferido no tarball da 10.2.6, que
contém os marcadores. A exceção em `auditConfig.ignoreGhsas` cobre só esse
GHSA e roda depois de `bun run security:audit-exceptions`, como a de `braces`.
Remova a exceção e o teste quando o override de `minimatch` sair ou mudar de
major.

### HTTPS na entrada Cloudflare

O Worker aplica HSTS em todas as respostas da aplicação quando `ENVIRONMENT=production` e a URL recebida usa HTTPS, incluindo staging, robots, sitemap, redirects e erros. O valor é compartilhado com os helpers existentes. Headers como `X-Forwarded-Proto` não podem ativar essa garantia; o caminho Bun mantém seu contrato de proxy. A regressão usa listeners reais HTTPS/HTTP no workerd, com controle negativo de header encaminhado.

## Auditoria de código 1.23.0

Em 2026-11-29 o repositório inteiro passou por uma auditoria só de código-fonte (perfil rápido: uma rodada de revisores por fronteira de confiança, um crítico de cobertura e um verificador independente por suspeita). Nenhum endpoint publicado foi testado. Não houve vulnerabilidade confirmada. Corrigido na mesma versão, cada item com teste de regressão:

- JSON-LD escapa `<`, `>`, `&`, U+2028 e U+2029 (`components/seo/json-ld.tsx`).
- Endereços IPv4 mapeados em IPv6 (`::ffff:a.b.c.d`, em qualquer grafia) caem no mesmo titular do IPv4, no limite e no pseudônimo (`lib/security/http.ts`).
- Cliente CAIXA: `redirect: 'manual'`, com 3xx tratado como falha sem nova tentativa (o workerd não aceita `redirect: 'error'`), corpo limitado a 1 MiB e `Retry-After` honrado até 5 minutos (`lib/api/caixa-client.ts`).
- Ingestão recusa concurso com data igual ou anterior à do concurso anterior ou mais de um dia no futuro (`lib/draw-ingestion.ts`).
- Cache de borda: nenhuma resposta com `Content-Encoding` é guardada, HTML ou não; a revalidação do ponteiro é única por chave de isolate; um MISS grava sob a revisão que leu.
- `privacy:subject`: `--sql-out` cria o arquivo de forma exclusiva (não sobrescreve nem segue link), com permissão 0600, e o período padrão cobre a retenção configurada quando ela passa de 400 dias.
- `/api/trends` não guarda texto de `period` rejeitado na auditoria.
- A action `setup-bun-pinned` recebe a entrada por variável de ambiente, nunca interpolada no script.
- `.dockerignore` exclui `.scratch/`, `.cloudflare/` e `.wrangler/`; o perfil Caddy sem uso saiu do `docker-compose.yml`.

### Acompanhamento 1.23.1

Fechamento dos achados de baixa severidade da auditoria de 12 áreas sobre a árvore 1.23.0:

- `lib/cloudflare/edge-cache.ts`: o avanço monotônico de `fetchedAt` em `writeColoVersion` é mantido intencionalmente (operações da Cache API não têm cobrança por chamada) como barreira temporal contra RPCs atrasados de outros isolates, agora coberto por teste de regressão dedicado.
- `lib/api/handler.ts`: caminhos não mapeados são normalizados como `/api/*` (ou `(non-api)`) em `log_events`, sem persistir segmentos arbitrários da URL enviados pelo visitante; a resolução de rotas usa `Object.prototype.hasOwnProperty`.
- `/privacy`, `docs/PRIVACY.md` e `docs/LGPD-COMPLIANCE.md`: transparência explícita dos parâmetros técnicos de `/api/generate-bets` na auditoria (`budget`, `mode`, `strategy`, `betsCount`, `totalCost`, `totalNumbers`, 400 dias) e nos logs (`remainingBudget`, `budgetUtilization`, 30 dias — nunca dezenas), sob o fluxo de acesso/eliminação do Art. 18.
- Procedimento de restauração (`docs/DEPLOY.md`, `docs/perf/CACHE.md`, `AGENTS.md`): sequência obrigatória em quatro etapas (pausa com override `DAILY_REFRESH_ENABLED=0` e verificação em `/api/health`, restauração, nova `APP_VERSION` inédita em 100% do tráfego, retomada).

Ficam para validação do dono, sem severidade porque dependem de fatos de implantação que o código não mostra: um limite antes do Durable Object (o quota roda dentro do objeto único, então uma enxurrada ainda custa uma invocação por requisição) e o crescimento da auditoria de 400 dias frente ao limite de armazenamento do objeto. Também cabe ao dono conferir, fora do repositório, se os endereços `workers.dev` e de preview estão desativados ou protegidos, se o `workflow_dispatch` de CI que publica imagem exige proteção de ambiente, e as configurações do GitHub (proteção de branch, permissão padrão do token, aprovação de forks e visibilidade do pacote).
