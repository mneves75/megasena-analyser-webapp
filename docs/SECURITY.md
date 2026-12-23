# Segurança

O site é um Worker da Cloudflare com um Durable Object SQLite privado, `MegaSenaData`. Os dados dos sorteios são públicos e não há contas nem autenticação. O que precisa de proteção são os registros pseudonimizados, os segredos e a disponibilidade.

## Fronteiras

- **Entrada (`cloudflare/worker.ts`):** responde `404` às sondagens conhecidas de scanners (`lib/security/scanner-guard.ts`) antes de renderizar ou consultar o banco. Só `/api/*` chega à API, pelo binding privado `DATA`.
- **Endereço do visitante:** vem somente de `cf-connecting-ip`, que a Cloudflare define. Nenhum outro header é considerado. Sem ele, a requisição cai no grupo compartilhado `unknown`. As leituras feitas pelas páginas no servidor contam na cota do visitante e nenhuma chamada é isenta.
- **Operações privadas:** `refresh()`, `importDraws()` e `status()` existem só no binding. Nenhuma rota HTTP as expõe.
- **`IP_HASH_SECRET`:** obrigatório, com 32 caracteres ou mais, também em desenvolvimento. Sem ele a API não inicia.
- **CAIXA:** só o servidor a consulta, sem seguir redirecionamentos, com corpo limitado a 1 MiB (`lib/api/caixa-client.ts`). Cada concurso é validado antes da transação; datas fora de ordem ou no futuro são recusadas (`lib/draw-ingestion.ts`).

## API

`lib/api/handler.ts` atende toda a superfície `/api/*`:

- 100 requisições por minuto por endereço IPv4 ou rede IPv6 `/64`, incluindo `/api/health` e preflights. O contador fica no SQLite do objeto (`lib/rate-limit.ts`). O excesso recebe `429` com `Retry-After`; só a primeira recusa da janela é registrada.
- Método não suportado recebe `405` com `Allow`; rota desconhecida, `404`; corpo que não é JSON, `415`; corpo acima de 10 KB, `413`.
- CORS por lista de origens HTTPS. Sem configuração, vale a origem canônica. O preflight aceita só `Content-Type`.
- Toda resposta sai com `no-store`, CSP `default-src 'none'`, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` e COOP/CORP restritivos (`buildApiSecurityHeaders`).

## CSP das páginas

`cloudflare/worker.ts` cria um nonce por requisição e `lib/security/csp.ts` monta a política:

- `script-src` usa nonce e `strict-dynamic`; `style-src` usa o mesmo nonce. Não há `unsafe-inline` nem `unsafe-eval`, e o HTML do servidor não tem atributos `style=`.
- `connect-src` aceita só a própria origem. `font-src` aceita também `data:`, porque a fonte vai embutida na folha de estilo.
- As páginas chegam prontas. Só a folha de estilo, os scripts e os dados estruturados levam o nonce. Uma página vinda do cache de borda recebe um nonce novo.
- O código do navegador não importa `zod`, que testa `eval` ao carregar (`tests/components/client-bundle-boundary.test.tsx`).
- O JSON-LD escapa `<`, `>`, `&`, U+2028 e U+2029 (`components/seo/json-ld.tsx`).

O Worker envia HSTS em toda resposta servida por HTTPS. `X-Forwarded-Proto` não influencia essa decisão.

`bun run perf:pages` falha se o navegador acusar uma violação de CSP. Depois de um deploy ou de uma mudança na Cloudflare, rode:

```bash
bun run security:csp:edge
```

O comando busca a home duas vezes e `/api/health` uma vez. Ele exige que a CSP seja exatamente a do app, com um nonce novo em cada resposta e igual ao do HTML. Uma resposta diferente de `200` aparece como não avaliada. Se falhar, a causa provável é uma regra da Cloudflare que define `Content-Security-Policy`: procure em Transform Rules e em Page Shield. `PRODUCTION_BASE_URL` aponta o comando para outro alvo.

## Logs e auditoria

- O endereço é guardado só como HMAC-SHA-256 com janela de sal de 30 dias (`lib/security/pseudonymize.ts`). Não há alternativa sem segredo.
- `lib/security/sanitize-metadata.ts` remove chaves sensíveis e limita profundidade, listas e ciclos antes de gravar.
- Um caminho desconhecido da API é registrado como `/api/*`, nunca como foi digitado. Um `period` inválido em `/api/trends` vira `invalid`.
- A auditoria fica 400 dias e os logs, 30 dias (`lib/retention.ts`). Os logs da própria Cloudflare são separados dessa retenção ([LGPD-COMPLIANCE.md](LGPD-COMPLIANCE.md)).

## Segredos no repositório

O CI roda `bun run security:secrets` na árvore e `bun run security:secrets:history` em todo o histórico. Os dois usam o Gitleaks num contêiner sem rede, com a imagem fixada por digest em `scripts/security-tool-images.ts`. O pre-commit roda `gitleaks git --staged --redact`. Não há baseline de segredos no Git.

O relatório do histórico fica em `.tmp/gitleaks-history-redacted.json` e informa quais branches e tags alcançam cada achado. Não o publique.

### Achados no histórico

1. Classifique pelo campo `reachability`, sem expor valores:
   - **Crítico:** alcançável por branch remota ou tag pública, com formato de credencial real.
   - **Alto:** alcançável só por tag antiga ou branch local compartilhada.
   - **Médio:** provável falso positivo que ainda exige confirmação do dono do serviço.
2. Se o segredo for real, crie a credencial nova, atualize o serviço, teste e só então revogue a antiga.
3. Planeje a limpeza do histórico apenas depois da rotação. Reescrever o histórico não revoga uma credencial publicada, exige force-push e obriga todos a clonar de novo. Inclua as tags públicas no escopo.
4. Registre publicamente só metadados seguros: regra, arquivo, commit abreviado, refs e decisão. Nunca valores, hashes integrais, URLs autenticadas ou headers de autorização.
5. Depois da reescrita, rode os dois comandos de novo e confirme que `git branch -r --contains <commit>` e `git tag --contains <commit>` não retornam refs públicas.

## Dependências

- As políticas ficam em `pnpm-workspace.yaml`: idade mínima de 24 h para versões novas, `trustPolicy: no-downgrade`, overrides e exceções de auditoria. O pnpm ignora um campo `overrides` no topo do `package.json`.
- Remova um override quando o pacote de origem já resolver a versão segura e `pnpm audit` continuar limpo sem ele. Depois rode `bun run gate`.
- As GitHub Actions externas são fixadas pelo SHA completo do commit, com a versão em comentário. Ao atualizar, mude os dois juntos.
- O React Doctor roda sempre do `node_modules`, na versão do lockfile, nunca por `npx`, `pnpm dlx` ou `@latest`.

### Exceção de auditoria: `minimatch` 3.1.4

[GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) declara vulnerável toda versão abaixo da 11.0.1. A falha está em `firstPhasePreProcess()`, um otimizador que a linha 3.x não tem. O pacote entra só por ferramentas de desenvolvimento (ESLint, `eslint-plugin-jsx-a11y` e React Doctor), e o plugin ainda exige a linha 3.

`bun run security:audit-exceptions` prova, na cópia instalada, a versão, a ausência do otimizador e que o padrão do aviso não amplifica. A exceção em `audit.ignore` cobre só esse aviso. Remova a exceção e o teste quando o override de `minimatch` sair ou mudar de versão principal.

## Pontos em aberto

- O limite de requisições roda dentro do objeto único: uma enxurrada ainda custa uma invocação por requisição. O bloqueio na borda está em [INCIDENT-RESPONSE.md](INCIDENT-RESPONSE.md).
- A auditoria de 400 dias cresce com o tráfego e divide com os sorteios o espaço do objeto.
- Só o dono da conta pode conferir se os endereços de preview do Worker estão desativados ou protegidos e como estão a proteção de branch e as permissões do GitHub.
