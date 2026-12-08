# Contratos de cache

Estado em 2026-12-08 (2.0.1). Fonte: `lib/cloudflare/edge-cache.ts`,
`lib/state-machines/edge-cache-fsm.ts` (classificação e elegibilidade, funções puras),
`cloudflare/worker.ts`; testes em `tests/lib/cloudflare-edge-cache.test.ts`,
`tests/lib/edge-cache-authoritative-key.test.ts` e `tests/formal/state-machines-formal.test.ts` (além dos modelos TLA+ em `docs/formal/`).
Nenhuma camada de cache compartilhado da zona armazena respostas do Worker: o HTML sai
com `Cache-Control: private, no-cache, no-store`. A única camada de armazenamento é a
**Cache API do colo** (`caches.default`), local a cada data center, sem replicação nem
tiering ([doc](https://developers.cloudflare.com/workers/runtime-apis/cache/), lida
em 2026-10-31). O app não tem autenticação nem cookies próprios. O isolamento por
usuário se resume a **não armazenar nada que dependa da requisição**.
A `<revisão>` das chaves abaixo é o valor opaco `<APP_VERSION do DO>:<revisão de draws>` de
`MegaSenaData.drawsVersion()`, para que, num deploy gradual, um Worker novo que renderize a
partir do DO antigo grave sob outra chave.

## Classe A — arquivos determinísticos

| Campo | Valor |
|---|---|
| Rotas | `/opengraph-image`, `/twitter-image`, `/concurso/:n/opengraph-image`, `/concurso/:n/twitter-image`, `/sitemap.xml`, `/llms.txt` |
| Público/privado | Público; a origem deve declarar `public` sem `private`/`no-store` |
| Chave | `origin + path + ?build=<APP_VERSION>&draws=<revisão>`; a query do cliente é ignorada |
| Variantes | Nenhuma; `Vary` além de `Accept-Encoding` e headers de framework → não armazena |
| TTL | 86.400 s na cópia interna; o `Cache-Control` original é devolvido ao cliente |
| Staleness aceitável | ≤ 120 s por colo depois de um novo sorteio (ponteiro de revisão, abaixo); um MISS sempre grava sob a revisão lida do DO naquela requisição |
| Invalidação | Implícita: nova revisão ou nova versão de build mudam a chave |
| Misses concorrentes | Cada miss renderiza e grava (sem coalescência); o último `put` vence, com conteúdo idêntico |
| Falha da origem | Não-200 não é armazenado; falha de lookup/revisão renderiza sem cache |
| Bypass | Método ≠ GET, `Authorization`, `Cookie`, `Range`, `If-*`, headers de framework/RSC/`x-tsr-*`, `_rsc` |

## Classe B — HTML de arquivo

| Campo | Valor |
|---|---|
| Rotas | `/concurso/:n` (n ≤ 999.999), `/numeros/:n` (n ≤ 60), `/resultados/:ano` (1996–2100) e, desde a 1.22.0, as páginas exatas `/`, `/dashboard`, `/dashboard/statistics`, `/resultados`, `/numeros` e `/mega-da-virada`, só **sem query** |
| Público/privado | Cópia interna apenas; o cliente sempre recebe `Cache-Control: no-store` |
| Chave | `origin + path + ?build=<APP_VERSION>&draws=<revisão>` |
| Variantes | Nenhuma; requisições com `Cookie`/`Authorization`/framework/query nunca leem nem gravam |
| TTL | 86.400 s na cópia interna |
| Staleness aceitável | ≤ 120 s por colo (ponteiro de revisão, abaixo) |
| Invalidação | Implícita pela chave |
| Nonce CSP | Todo HIT troca o nonce armazenado por um novo, nos headers e em todo o HTML/RSC; um nonce armazenado nunca é reenviado |
| Não armazena | Não-200, `Set-Cookie`, sem nonce, `Content-Encoding` (em qualquer classe, HTML ou não), `no-transform`, `Vary` não reconhecido, e HTML cujo corpo não traz exatamente uma vez o marcador de completude `data-edge-cache="complete"` (`src/components/edge-cacheable.tsx`), que a página só renderiza com dados obtidos na própria requisição; sem ele a resposta sai como `MISS` e `no-store`. No `MISS` o HTML segue em streaming para o visitante (`tee()`) e a cópia é conferida e gravada depois que termina. Requisições HTML sem `User-Agent` não leem nem gravam no cache. |
| Falha da origem | Igual à classe A |

## Classe C — HTML estático (desde a 1.23.0)

| Campo | Valor |
|---|---|
| Rotas | `/about`, `/privacy`, `/privacy/direitos`, `/terms` (exatas, sem query) |
| Chave | `origin + path + ?build=<APP_VERSION>&year=<ano UTC>`; o ano entra porque o rodapé o mostra |
| RPC ao DO | Nenhum: a página não lê dados, então o build sozinho determina o HTML |
| Garantia | `tests/components/edge-cacheable.test.tsx` exige o marcador uma vez e nenhuma busca de dados no arquivo da página |
| Demais regras | Iguais às da classe B (nonce trocado em todo HIT, `no-store` ao cliente, marcador de completude, bypass) |

## JSON de concurso no Durable Object

`/api/draws?contest=N` guarda internamente até 128 respostas positivas por
24 horas. A chave usa o número validado, o build e a revisão atual dos sorteios.
Qualquer correção ou nova inserção invalida a entrada, inclusive os links de
navegação para outros concursos. Quando a revisão está ausente ou a leitura dela
falha, a API carrega o concurso sem acessar o cache. Um concurso inexistente
retorna `404` e falhas na leitura do próprio concurso retornam `500`. Cada
requisição continua sujeita ao limite e à auditoria da API, e sai com
`Cache-Control: no-store`. Os testes ficam em `tests/lib/api-archive-cache.test.ts`.

## Ponteiro de revisão de draws (desde a 1.23.0; era a proposta W2)

As classes A e B não esperam mais o RPC `drawsVersion()` em todo HIT.

| Campo | Valor |
|---|---|
| Objeto | `{ version, fetchedAt }` no isolate (mapa por `origin|APP_VERSION`) e na Cache API do colo |
| Chave do colo | `origin + /__megasena/draws-version?build=<APP_VERSION>`, lida só com `Request` sintético via `cache.match`; o caminho não é roteável |
| Janelas | Fresco por 30 s (HIT sem RPC); de 30 s a 120 s, HIT com uma revalidação em segundo plano; acima de 120 s, ou relógio para trás, expirado: RPC antes do lookup (`cloudflare/worker.ts`) |
| Fusão | Vence o registro com `fetchedAt` maior (o RPC iniciado por último); o instante é tomado antes do RPC, então uma resposta lenta não estende a validade |
| Revalidação | Uma por chave de isolate: uma rajada de HITs velhos custa um RPC |
| MISS | Sempre consulta o DO (`drawsVersion()`, leitura de 1 linha sem escrita de rate-limit para evitar amplificação de escritas SQLite em páginas frias) e grava sob o valor que essa requisição leu, nunca sob um ponteiro vindo de outra leitura; uma página velha não entra no cache sob a revisão nova. `writeColoVersion` sempre avança `fetchedAt` no ponteiro do colo (operações da Cache API não têm cobrança por chamada) para servir de barreira temporal contra RPCs atrasados de outros isolates |
| Staleness aceitável | ≤ 120 s por colo após um novo sorteio ou correção. A ingestão roda uma vez por dia (06:00 UTC) |
| Falha | Ponteiro corrompido ou ausente → RPC direto; erro no RPC → render sem cache |
| Isolamento | Valor global e público; não depende de requisição nem de usuário |
| Restauração de dados | A fusão compara o instante do RPC, não o valor: uma revisão menor (restauração de backup) substitui a anterior no ponteiro dentro dos mesmos 120 s. Isso não basta: a revisão restaurada volta a crescer e pode repetir um número já usado com outros dados, e as entradas sob esse número duram 24 h. Sequência obrigatória: (1) publique com override `DAILY_REFRESH_ENABLED=0`, verifique `scheduler.enabled=false` e `scheduler.nextAlarmAt=null` em `/api/health` e retenha `refresh()`/importações; (2) restaure o DO; (3) **depois** da restauração, publique uma nova `APP_VERSION` que nunca serviu dados pré-restauração em 100% do tráfego antes de qualquer escrita; (4) só então retome escritas e reabilite `DAILY_REFRESH_ENABLED=1` ([DEPLOY.md](../DEPLOY.md)) |
| Relógios | `fetchedAt` vem do relógio de cada máquina. Se o relógio de outra máquina do colo estiver adiantado, o ponteiro dela vence a leitura local mais nova até o relógio local alcançá-lo: o HIT fica mais velho, aproximadamente o desvio a mais. Nenhuma página é gravada sob revisão errada, porque o MISS usa a própria leitura |

Testes de isolamento exigidos antes de qualquer classe nova: mesma URL com e sem
`Cookie`, duas origens/hosts, `Set-Cookie` nunca armazenado, query não vaza para a
chave de HTML, nonce nunca reenviado, escrita (nova revisão) seguida de leitura dentro
da janela declarada.
