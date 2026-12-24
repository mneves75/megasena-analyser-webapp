# Publicação e operação

O site é um Worker da Cloudflare com os sorteios dentro dele. Publicar uma versão é a única forma de mudar qualquer coisa que o visitante vê, inclusive os sorteios.

Este guia só tem procedimentos. Contas, identificadores, recibos e evidências ficam em armazenamento privado, fora do Git. O deploy é manual e exige autorização para o alvo exato.

## Os dois ambientes

O modo do build escolhe o alvo (`cloudflare.config.ts`).

| | Staging | Produção |
| --- | --- | --- |
| Worker | `megasena-analyser-staging` | `megasena-analyser` |
| Build | `bun run build:cloudflare` | `bun run build:cloudflare:production` |
| Buscadores | `noindex` e `robots.txt` fechado | abertos |
| Domínios alternativos | respondem | levam ao principal, com `301` |

O Worker usa um segredo, `IP_HASH_SECRET`, que as páginas não leem: ele só serve para localizar os [registros antigos](#registros-das-versões-1-e-2) de uma pessoa. Nunca publique uma versão que o remova enquanto esses registros existirem. A Cloudflare não mostra o valor de volta: guarde a sua cópia, porque é ela que `privacy:subject` usa.

## Publicar uma versão

1. Atualize `version` em `package.json` e o `CHANGELOG.md`, e rode `bun run gate`.
2. Publique em staging com `bun run deploy:cloudflare:staging` e confira:

   ```bash
   bun run deploy:verify https://staging.example.com
   ```

3. Com autorização, publique em produção. A variável mantém os domínios associados ao Worker:

   ```bash
   CLOUDFLARE_BIND_CUSTOM_DOMAINS=1 bun run build:cloudflare:production
   bun x cf workers check --prebuilt
   bun x cf deploy --prebuilt --mode production
   ```

4. Confira o domínio público e crie a tag da versão:

   ```bash
   bun run deploy:verify
   ```

`deploy:verify` compara o que está no ar com a sua cópia: versão, último concurso, política de segurança, compressão, `304` na segunda visita, `security.txt`, os cabeçalhos de cada arquivo estático e os domínios alternativos. Ele também falha se a página trouxer algum código que não seja do site, por exemplo um script acrescentado pela Cloudflare. A primeira pergunta que ele faz, `/api/health`, também garante que a limpeza dos registros antigos está agendada. Por isso, rode-o depois de todo deploy.

**Voltar atrás:** `cf workers versions list` mostra as versões e `cf workers deployments create` leva 100% do tráfego para uma delas. O código da versão 2 volta a funcionar com o banco que tinha, porque a versão 3 não altera os sorteios nem as tabelas dele.

## Concursos novos

A CAIXA recusa pedidos vindos da Cloudflare (HTTP 403). Rode numa rede em que ela responda:

```bash
bun run draws:pull
git diff --stat data/draws.jsonl
```

O comando acrescenta uma linha por concurso e para na primeira resposta incompleta, por exemplo quando o rateio ainda não saiu; rode de novo mais tarde. O diff só pode ter linhas novas no fim. Depois, [publique uma versão](#publicar-uma-versão).

`deploy:verify` avisa quando o último concurso tem mais de 21 dias.

A Mega da Virada não acumula: se ninguém acertar as seis dezenas, o prêmio vai para quem acertou cinco. Isso nunca aconteceu, e o site ainda não sabe contar. Se acontecer, `draws:pull` ou `bun run test` recusa o concurso. Antes de incluí-lo, reveja `src/format.ts` e `src/pages/virada.tsx`.

## Registros das versões 1 e 2

Até a versão 2, a API gravava registros técnicos com o endereço do visitante pseudonimizado. Eles estão no Durable Object `MegaSenaData`, objeto `megasena`. A versão 3 não grava nada ali: uma vez por dia, `src/retention.ts` apaga os que passaram do prazo, 30 dias para `log_events` e 400 dias para `audit_logs`.

- `retention.nextCleanupAt` em `/api/health` é o horário da próxima limpeza, em milissegundos Unix. Se o alarme se perder, essa mesma consulta agenda outro.
- `null` quer dizer que não resta registro nenhum. Aí, e só aí, a classe, o binding `DATA` e o segredo podem sair numa versão com `state: 'deleted'`.
- Falhas aparecem no log como `retention.cleanup_failed`, e a limpeza tenta de novo no dia seguinte. Os Workers Logs guardam só falhas, por até 7 dias; nenhuma visita é registrada (`observability` em `cloudflare.config.ts`).

**Cópia:** `cf durable-objects export --worker megasena-analyser --class MegaSenaData --name megasena --output <arquivo privado>`. A cópia contém os registros: guarde fora do Git, com acesso restrito e data para apagar.

### Pedidos de titulares

`privacy:subject` prepara o lote de consultas para os endereços IP e o período que a pessoa informou. O lote só tem hashes e datas. O segredo vem do ambiente do terminal e nunca é impresso. Se ele mudou nos últimos 400 dias, repita tudo com cada valor que teve: um registro só é achado com o valor da época em que foi gravado.

```bash
# Primeiro conte; depois exporte ou apague, cada vez com um arquivo novo.
bun run privacy:subject count --ip <endereço> [--ip <outro>] --from <AAAA-MM-DD> --to <AAAA-MM-DD> --out <arquivo privado>
bun run privacy:subject export … --out <outro arquivo>
bun run privacy:subject erase … --out <outro arquivo>
```

O `cf` não tem comando de consulta, então o lote vai pela [API de consulta de Durable Objects](https://developers.cloudflare.com/api/durable-objects/namespaces/methods/query/), que executa as consultas na ordem. O token precisa da permissão `Workers Scripts Write`; `NAMESPACE_ID` sai de `cf durable-objects namespaces list`.

```bash
jq '{durable_object_name: "megasena", jurisdiction: "none", queries: .}' <arquivo privado> |
  curl --fail-with-body --silent --show-error \
    --header "Authorization: Bearer $CLOUDFLARE_API_TOKEN" --header 'Content-Type: application/json' --data @- \
    "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/workers/durable_objects/namespaces/$NAMESPACE_ID/query/v2"
```

A resposta só vale como evidência se `result.error` não existir e se uma nova contagem der zero. O lote procura todos os formatos que os registros já tiveram ([LGPD](LGPD-COMPLIANCE.md#2-registro-dos-tratamentos-art-37)). Os testes o executam num SQLite com registros de várias pessoas; o envio pela API ainda não foi exercitado com uma conta.

Um endereço não é uma pessoa, e o que o lote acha tem dois limites:

- **Pode trazer registros de outras pessoas.** Quem usa a mesma conexão tem o mesmo endereço IPv4. Em IPv6, os registros desde a 1.18.0 guardam só a rede (`/64`), igual para todos os aparelhos de uma casa. Antes de entregar ou apagar, confirme com o titular quem mais usava a conexão no período. Na dúvida, não entregue os registros.
- **Zero pode não ser o fim da busca.** Até a 1.17.4, o endereço IPv6 foi gravado como o servidor o recebeu. O lote procura a forma que você digitou e a forma curta padrão. Se a pessoa tiver o endereço escrito de outro jeito (com zeros ou letras maiúsculas), repita com `--ip` para cada um.

A Cloudflare permite restaurar o banco a qualquer ponto dos últimos 30 dias. Não há motivo para isso: os sorteios não estão mais ali. Se alguém restaurar, refaça as eliminações concluídas desde o ponto restaurado.

## Domínios

`src/domains.json` define o domínio principal e os três alternativos. Builds comuns não mexem neles. O endereço `workers.dev` e as prévias ficam desligados nos dois ambientes: sem isso escrito na configuração, a Cloudflare liga os dois a cada deploy, fora da proteção do domínio. Com `CLOUDFLARE_BIND_CUSTOM_DOMAINS=1`, o build de produção declara os quatro e o de staging, só `staging.megasena-analyzer.com.br`. Um conflito com um registro DNS existente pede inventário e cópia privada, não remoção às cegas.

## Desligar staging

`cloudflare/staging-off/` é uma unidade separada que troca o Worker de staging por uma resposta `410`. O gate a constrói (`bun run gate teardown`), mas não a publica. **O deploy dela é destrutivo:** remove o Durable Object de staging com tudo o que ele guarda. Antes:

1. Confirme que a produção está no ar e correta (`bun run deploy:verify`).
2. Confirme a conta e o namespace de staging, distinga-os dos de produção e liste todos os objetos (`cf durable-objects namespaces objects list`).
3. Exporte cada objeto com dados e guarde a cópia em local privado.

```bash
cd cloudflare/staging-off
: "${CLOUDFLARE_ACCOUNT_ID:?confirme a conta de staging pelo fluxo privado}"
node ../../node_modules/vite/bin/vite.js build --config vite.config.ts --mode staging-off
node ../../node_modules/cf/bin/cf deploy --prebuilt --mode staging-off --worker megasena-analyser-staging --dry-run
# Só depois de ler a simulação:
node ../../node_modules/cf/bin/cf deploy --prebuilt --mode staging-off --worker megasena-analyser-staging
```

Depois, confirme o `410`, a ausência do namespace e a saúde da produção. O próximo deploy normal de staging recria o ambiente. Nunca reutilize um artefato antigo de `staging-off`.

## Quando algo parece errado

- **Versão antiga no ar:** `cf workers deployments list` mostra qual recebe o tráfego.
- **`cf deploy` termina com `Can't infer zone from route`:** a versão já está no ar, mas um domínio de `src/domains.json` não está mais na conta, em geral porque venceu. Renove-o ou tire-o da lista, e rode `deploy:verify`.
- **Último concurso atrasado:** o site só conhece os concursos da versão publicada ([Concursos novos](#concursos-novos)).
- **`deploy:verify` acusa código que não é do site:** alguma opção da zona (Web Analytics, Bot Fight Mode, Rocket Loader, ofuscação de e-mail) está alterando a página apesar do `no-transform`.
- **A política de segurança não é a do site:** procure uma regra que defina `Content-Security-Policy` em Transform Rules ou Page Shield.
