# Guia de Deploy

O site inteiro é um Worker da Cloudflare: TanStack Start para as páginas e o Durable Object privado `MegaSenaData`, com SQLite, para a API e os dados. Não há servidor próprio nem API administrativa pública.

```text
Visitante -> Cloudflare -> Worker (cloudflare/worker.ts) -> MegaSenaData (SQLite)
```

Este guia só tem procedimentos genéricos. Contas, identificadores, inventários, recibos e evidências ficam em armazenamento privado, fora do Git. O deploy é manual e exige autorização para o alvo exato.

## Configuração do build

`cloudflare.config.ts` define dois Workers separados. O modo do build escolhe qual.

| | Staging | Produção |
| --- | --- | --- |
| Build | `bun run build:cloudflare` | `bun run build:cloudflare:production` |
| Atualização diária (`DAILY_REFRESH_ENABLED`) | `0` | `1` |
| Indexação | `noindex` e `robots.txt` bloqueado | política pública |
| CORS sem configuração | nenhuma origem | origem canônica |

Variáveis lidas durante o build (todas opcionais):

| Variável | Efeito |
| --- | --- |
| `CLOUDFLARE_STAGING_ALLOWED_ORIGINS`, `CLOUDFLARE_PRODUCTION_ALLOWED_ORIGINS` | Origens HTTPS aceitas por CORS, separadas por vírgula |
| `CLOUDFLARE_STAGING_AUDIT_RETENTION_DAYS`, `CLOUDFLARE_PRODUCTION_AUDIT_RETENTION_DAYS` | Retenção da auditoria; padrão de 400 dias |
| `CLOUDFLARE_STAGING_LOG_RETENTION_DAYS`, `CLOUDFLARE_PRODUCTION_LOG_RETENTION_DAYS` | Retenção dos logs; padrão de 30 dias |
| `CLOUDFLARE_BIND_CUSTOM_DOMAINS=1` | Inclui os domínios no artefato (ver [Domínios](#domínios)) |

Um valor de retenção não numérico, zero ou negativo desativa a eliminação daquela tabela. Mudar um prazo exige atualizar antes a política pública e os documentos de LGPD.

O segredo `IP_HASH_SECRET`, com 32 caracteres ou mais, é obrigatório nos dois alvos: sem ele o objeto não inicia. Envie-o por um arquivo privado (`cf deploy --secrets-file <arquivo>`), nunca na linha de comando. `INDEXNOW_KEY` é opcional e não está declarada em `cloudflare.config.ts`; depois de configurá-la no Worker, confira se `/indexnow-key.txt` responde.

## Publicar uma versão

1. Atualize `version` em `package.json` e o `CHANGELOG.md`.
2. Rode `bun run gate`. Mudanças visíveis também passam pelo Argent Chromium ([README](../README.md#verificação-de-ui-com-argent)).
3. Publique em staging com `bun run deploy:cloudflare:staging` e confira versão, dados, páginas, gerador, 404 e CSP:

   ```bash
   PRODUCTION_BASE_URL=https://staging.example.com bun run deploy:verify
   PRODUCTION_BASE_URL=https://staging.example.com bun run security:csp:edge
   ```

4. Depois da autorização, publique em produção. Se os domínios já estão associados ao Worker, mantenha a opção no build:

   ```bash
   CLOUDFLARE_BIND_CUSTOM_DOMAINS=1 bun run build:cloudflare:production
   bun x cf workers check --prebuilt
   bun x cf deploy --prebuilt --mode production
   ```

5. Confira o domínio público:

   ```bash
   bun run deploy:verify
   bun run security:csp:edge
   ```

`deploy:verify` falha quando a versão pública difere da de `package.json`, quando o banco está incompleto ou quando o último concurso tem mais de 21 dias, e avisa quando a última atualização diária falhou. Versão antiga em `/api/health` significa deploy incompleto, mesmo com o CI verde.

`security:csp:edge` exige que a CSP da home e da API seja exatamente a que o app monta, com um nonce novo por resposta e igual ao do HTML. Se falhar, procure no painel da Cloudflare uma regra que defina `Content-Security-Policy`.

**Voltar a uma versão anterior:** liste as versões com `cf workers versions list` e aponte 100% do tráfego para a anterior com `cf workers deployments create`. Isso troca o código, não os dados.

Ao transportar um build pronto, preserve `.cloudflare/output/v1` inteiro. No macOS, crie o arquivo tar com `COPYFILE_DISABLE=1` para não incluir metadados `._*`.

## Atualizar os sorteios de produção

A CAIXA recusa a atualização diária feita pelo Worker (HTTP 403) desde o fim de novembro de 2026. Enquanto isso durar, os concursos novos chegam a produção dentro de uma versão. Faça os passos numa rede que a CAIXA aceite:

1. Prepare o banco local, se ele ainda não existir:

   ```bash
   bun run db:migrate
   bun run db:import-draws db/seed/draws.json
   ```

2. Busque os concursos que faltam e atualize o seed:

   ```bash
   bun run db:pull -- --incremental --limit 20
   bun run db:export-draws
   git diff --stat db/seed/draws.json
   ```

   `--limit 20` consulta só os 20 últimos concursos. Se faltarem mais, o comando recusa a lacuna: aumente o limite. O diff deve apenas acrescentar concursos no fim do arquivo.

3. [Publique uma versão](#publicar-uma-versão) com o seed novo.
4. Consulte `/api/health` uma vez para ativar o objeto e confira o último concurso com `bun run deploy:verify`.

Na primeira ativação de cada build, com a atualização diária ligada, `MegaSenaData` acrescenta os concursos do seed que ainda não tem. Tudo ocorre numa transação, com os caches de frequência e de pares. Linhas existentes nunca são reescritas. Os concursos já gravados não são comparados com o seed: confira o diff de `db/seed/draws.json` antes de publicar. Se um concurso novo não puder entrar (uma data fora de ordem, por exemplo), nada é gravado, o erro sai no log como `ingestion.seed_failed` e a próxima ativação tenta de novo.

As páginas guardadas no cache de borda não atravessam um deploy, então não é preciso purgar nada. Opcionalmente, avise o IndexNow das páginas que mudaram:

```bash
bun run seo:indexnow -- --contests 3098,3099 --dry-run
bun run seo:indexnow -- --contests 3098,3099
```

O comando lê o banco local e exige `INDEXNOW_KEY` com o mesmo valor servido em `/indexnow-key.txt`.

## Atualização diária e saúde

Em produção, o próprio objeto agenda a consulta à CAIXA para as **06:00 UTC (03:00 de Brasília)**, sem depender de visitas nem de Cron. Ele confere até cinco concursos por vez antes de abrir a transação. Uma falha gera até três novas tentativas, em 5, 10 e 20 minutos, e o dia seguinte continua agendado. O horário e o alarme são gravados juntos antes da chamada de rede, então um reinício não perde a agenda.

Em staging o agendador fica desligado: a ativação cancela qualquer alarme existente e um banco que já tem concursos não recebe os novos do seed.

`GET /api/health` responde `healthy` quando o banco tem sorteios, **mesmo que a atualização diária esteja falhando**. Para saber se os dados estão em dia, leia:

- `database.lastContestNumber` e `database.lastDrawDate`;
- `scheduler.enabled` e `scheduler.nextAlarmAt` (milissegundos Unix do alarme nativo, ou `null`);
- `scheduler.lastRefresh`: `status` (`running`, `success`, `incomplete` ou `failed`), `attemptedAt` e `completedAt` em UTC, ou `null` se nunca houve tentativa.

Cada consulta conta na cota e grava auditoria e log. `triggers: []` em `cloudflare.config.ts` não prova que Crons antigos foram removidos do Worker: confirme por leitura na Cloudflare que a lista está vazia.

## Retenção, cópia e restauração

A limpeza roda antes da consulta diária à CAIXA: auditoria com mais de 400 dias, logs com mais de 30 dias e janelas de limite expiradas. Ela acontece mesmo quando a CAIXA recusa a consulta. Com o agendador desligado, só um `refresh()` manual a executa.

Para copiar o banco, use `cf durable-objects export --worker megasena-analyser --class MegaSenaData --name megasena --output <arquivo privado>`. A cópia pode não ter as últimas gravações e contém dados pseudonimizados: guarde-a fora do Git, com acesso restrito e prazo de eliminação.

### Pedidos de titulares no banco do Worker

O `cf` 1.3.0 não tem comando de consulta. O lote de `privacy:subject --sql-out` vai para a [API de consulta de Durable Objects](https://developers.cloudflare.com/api/durable-objects/namespaces/methods/query/), que executa as consultas na ordem. O token precisa da permissão `Workers Scripts Write`; `NAMESPACE_ID` sai de `cf durable-objects namespaces list`. Mantenha token, conta e segredo só no ambiente do terminal.

```bash
# 1. Contar, sem apagar. Para apagar, repita sem --dry-run e com outro arquivo.
bun run privacy:subject -- --ip <IPs> --from <AAAA-MM-DD> --to <AAAA-MM-DD> --erase --dry-run --sql-out <arquivo privado>

# 2. Enviar o lote.
jq '{durable_object_name: "megasena", jurisdiction: "none", queries: .}' <arquivo privado> |
  curl --fail-with-body --silent --show-error \
    --header "Authorization: Bearer $CLOUDFLARE_API_TOKEN" --header 'Content-Type: application/json' --data @- \
    "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/workers/durable_objects/namespaces/$NAMESPACE_ID/query/v2"
```

A resposta só vale como evidência se `result.error` não existir e se uma nova contagem der zero. `bun run test:cloudflare` executa esse lote no motor do Durable Object, com registros de requisições reais de dois visitantes; o envio pela API ainda não foi exercitado com uma conta.

O SQLite do Durable Object pode voltar a qualquer ponto dos [últimos 30 dias](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/). A restauração é feita por código dentro do objeto (`onNextSessionRestoreBookmark`), que este repositório ainda não tem, e o `cf` instalado só exporta. Prepare e teste esse código num destino isolado antes de precisar dele; nunca teste no objeto de produção.

Restaurar volta também o contador de revisão usado nas chaves de cache, e um número repetido poderia servir páginas antigas por até 24 h. A sequência é obrigatória:

1. Publique um build de produção com `DAILY_REFRESH_ENABLED` em `0`, editando `cloudflare.config.ts` (não há variável para isso). Ative o objeto, confirme em `/api/health` que `scheduler.enabled=false` e `scheduler.nextAlarmAt=null`, e retenha `refresh()` e importações.
2. Restaure o Durable Object.
3. **Depois** da restauração, refaça as eliminações de titulares concluídas desde o ponto restaurado ([como enviar o lote](#pedidos-de-titulares-no-banco-do-worker)): a restauração traz esses registros de volta, e o lote não mexe em sorteios nem na revisão. Em seguida, publique uma `APP_VERSION` nova, que nunca serviu os dados anteriores, ainda com `DAILY_REFRESH_ENABLED=0`, e leve-a a 100% do tráfego antes de qualquer escrita.
4. Só então publique com `DAILY_REFRESH_ENABLED=1` e retome as escritas. Esse build também acrescenta os concursos do seed que faltarem.

## Domínios

`lib/site-domains.json` define o domínio canônico, `megasena-analyzer.com.br`, e cinco aliases (`www` e os domínios `.com` e `.online`). Em produção, o Worker redireciona os aliases com 301 e preserva caminho e query.

Builds comuns não mexem em domínios. Com `CLOUDFLARE_BIND_CUSTOM_DOMAINS=1`, o build de produção declara os seis hosts e o de staging declara só `staging.megasena-analyzer.com.br`. Conflitos com registros DNS existentes exigem inventário e cópia privada, não remoção às cegas. Para enviar uma versão sem ativá-la, use `cf workers versions create --prebuilt --mode production`; `cf workers triggers deploy --prebuilt --mode production` aplica os domínios. Depois, confirme HTTPS e redirecionamento em cada host.

## Desligamento isolado de staging

`cloudflare/staging-off/` é uma unidade separada que troca o Worker de staging por uma resposta `410` com `no-store` e `noindex`. Ela não importa a aplicação nem acessa armazenamento.

**O deploy desta unidade é destrutivo:** o export `MegaSenaData` tem `state: 'deleted'` e remove o namespace de staging com todos os seus objetos. Antes de executá-lo:

1. Verifique a produção no commit publicado: versão, dados, CSP e agendamento.
2. Confirme a conta e o namespace de staging, distinga-os dos de produção e liste **todos** os objetos (`cf durable-objects namespaces objects list`).
3. Confirme que não há escritores: agendador desligado, sem alarmes e sem Crons. Não consulte a API nessa janela, porque ela grava auditoria e log.
4. Exporte cada objeto com dados, teste a restauração num destino isolado e reconcilie com produção. Se houver dados que produção não tem, preserve o banco até resolver a diferença.
5. Revise o artefato gerado e reconfirme a autorização para o namespace identificado.

O teste e o build local não precisam de credenciais. **Nunca publique este build de teste:**

```bash
bun run test -- --run tests/cloudflare/staging-off.test.ts
cd cloudflare/staging-off
CLOUDFLARE_ACCOUNT_ID=00000000000000000000000000000000 node ../../node_modules/vite/bin/vite.js build --config vite.config.ts --mode staging-off
```

O `cf deploy --prebuilt` usa a conta gravada no build. Por isso, refaça o build com a conta real antes de publicar, ainda dentro da unidade:

```bash
: "${CLOUDFLARE_ACCOUNT_ID:?confirme a conta de staging pelo fluxo privado}"
node ../../node_modules/vite/bin/vite.js build --config vite.config.ts --mode staging-off
node ../../node_modules/cf/bin/cf deploy --prebuilt --mode staging-off --worker megasena-analyser-staging --dry-run
# Somente depois de revisar a simulação e concluir as condições acima:
node ../../node_modules/cf/bin/cf deploy --prebuilt --mode staging-off --worker megasena-analyser-staging
```

Depois, confirme o `410` no domínio de staging, a ausência do namespace e a saúde da produção. O próximo deploy normal de staging cria um namespace novo, preenchido pelo seed. Nunca reutilize um artefato antigo de `staging-off`: ele apagaria o banco novo.

## CI

`.github/workflows/cloudflare.yml` roda segredos, auditoria, lint, tipos, React Doctor, testes, modelos formais, runtimes `workerd`, os dois builds e o laboratório de páginas. `react-doctor.yml` comenta nos PRs. Nenhum deles tem credenciais de deploy nem publica: CI verde não comprova o que está no ar.

## Problemas comuns

- **Produção na versão antiga:** repita `deploy:verify`; confira com `cf workers deployments list` qual versão recebe o tráfego.
- **Concursos parados, com `status: healthy`:** leia `scheduler.lastRefresh`. Se estiver `failed`, siga [Atualizar os sorteios de produção](#atualizar-os-sorteios-de-produção).
- **Concurso novo ausente depois do deploy:** procure `ingestion.seed_failed` nos logs. O seed não continua o que está no banco.
- **API com erro em todas as rotas num alvo novo:** confira se `IP_HASH_SECRET` existe e tem 32 caracteres ou mais.
- **Banco local de desenvolvimento sem os concursos novos:** com o agendador desligado, um banco existente não é completado. Remova `.cloudflare/state` para recriá-lo pelo seed.
