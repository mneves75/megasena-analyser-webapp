# Contratos de cache

Fonte: `lib/cloudflare/edge-cache.ts`, `lib/state-machines/edge-cache-fsm.ts` (classificação e
elegibilidade, funções puras) e `cloudflare/worker.ts`. Testes em
`tests/lib/cloudflare-edge-cache.test.ts`, `tests/lib/edge-cache-authoritative-key.test.ts` e
`tests/formal/state-machines-formal.test.ts`, além dos modelos TLA+ em `docs/formal/`.

A única camada de armazenamento das páginas é a **Cache API do colo** (`caches.default`), local a
cada data center, sem replicação nem tiering
([doc](https://developers.cloudflare.com/workers/runtime-apis/cache/)). O HTML sai para o cliente
com `Cache-Control: no-store`. O app não tem autenticação nem cookies próprios: o isolamento por
usuário se resume a **não armazenar nada que dependa da requisição**. O header
`X-Megasena-Cache` diz `HIT` ou `MISS`.

Nas chaves abaixo:

- `<build>` é `<APP_VERSION>-<BUILD_ID>`. O `BUILD_ID` muda a cada build, então um deploy nunca
  reutiliza páginas guardadas pelo anterior.
- `<revisão>` é o valor opaco `<APP_VERSION do DO>:<revisão de draws>` de
  `MegaSenaData.drawsVersion()`. Num deploy gradual, um Worker novo que renderize a partir do
  objeto antigo grava sob outra chave.

## Classe A — arquivos determinísticos

| Campo | Valor |
|---|---|
| Rotas | `/opengraph-image`, `/twitter-image`, `/concurso/:n/opengraph-image`, `/concurso/:n/twitter-image`, `/sitemap.xml`, `/llms.txt` |
| Público/privado | Público; a origem deve declarar `public` sem `private`/`no-store` |
| Chave | `origin + path + ?build=<build>&draws=<revisão>`; a query do cliente é ignorada |
| Variantes | Nenhuma; `Vary` não reconhecido não é armazenado |
| TTL | 86.400 s na cópia interna; o `Cache-Control` original é devolvido ao cliente |
| Staleness aceitável | ≤ 120 s por colo depois de um novo sorteio (ponteiro de revisão, abaixo); um MISS sempre grava sob a revisão lida do DO naquela requisição |
| Invalidação | Implícita: nova revisão ou novo build mudam a chave |
| Misses concorrentes | Cada miss renderiza e grava (sem coalescência); o último `put` vence, com conteúdo idêntico |
| Falha da origem | Não-200 não é armazenado; falha de lookup/revisão renderiza sem cache |
| Bypass | Método ≠ GET, `Authorization`, `Cookie`, `Range`, `If-*`, headers de navegação de framework, `_rsc` |

## Classe B — HTML de arquivo

| Campo | Valor |
|---|---|
| Rotas | `/concurso/:n` (n ≤ 999.999), `/numeros/:n` (n ≤ 60), `/resultados/:ano` (1996–2100) e as páginas exatas `/`, `/dashboard`, `/dashboard/statistics`, `/resultados`, `/numeros` e `/mega-da-virada`, só **sem query** |
| Público/privado | Cópia interna apenas; o cliente sempre recebe `Cache-Control: no-store` |
| Chave | `origin + path + ?build=<build>&draws=<revisão>` |
| Variantes | Nenhuma; requisições com `Cookie`/`Authorization`/framework/query nunca leem nem gravam |
| TTL | 86.400 s na cópia interna |
| Staleness aceitável | ≤ 120 s por colo (ponteiro de revisão, abaixo) |
| Invalidação | Implícita pela chave |
| Nonce CSP | Todo HIT troca o nonce armazenado por um novo, nos headers e em todo o HTML; um nonce armazenado nunca é reenviado |
| Não armazena | Não-200, `Set-Cookie`, sem nonce, `Content-Encoding` (em qualquer classe), `no-transform`, `Vary` não reconhecido, e HTML cujo corpo não traz exatamente uma vez o marcador `data-edge-cache="complete"` (`src/components/edge-cacheable.tsx`), que a página só renderiza com dados obtidos na própria requisição. No `MISS` o HTML segue em streaming para o visitante (`tee()`) e a cópia é conferida e gravada depois que termina. Requisições HTML sem `User-Agent` não leem nem gravam |
| Falha da origem | Igual à classe A |

## Classe C — HTML estático

| Campo | Valor |
|---|---|
| Rotas | `/about`, `/privacy`, `/privacy/direitos`, `/terms` (exatas, sem query) |
| Chave | `origin + path + ?build=<build>&year=<ano UTC>`; o ano entra porque o rodapé o mostra |
| RPC ao DO | Nenhum: a página não lê dados, então o build sozinho determina o HTML |
| Garantia | `tests/components/edge-cacheable.test.tsx` exige o marcador uma vez e nenhuma busca de dados no arquivo da página |
| Demais regras | Iguais às da classe B |

## JSON de concurso no Durable Object

`/api/draws?contest=N` guarda internamente até 128 respostas positivas por
24 horas. A chave usa o número validado, a `APP_VERSION` e a revisão atual dos sorteios.
Qualquer correção ou nova inserção invalida a entrada, inclusive os links de
navegação para outros concursos. Quando a revisão está ausente ou a leitura dela
falha, a API carrega o concurso sem acessar o cache. Um concurso inexistente
retorna `404` e falhas na leitura do próprio concurso retornam `500`. Cada
requisição continua sujeita ao limite e à auditoria da API, e sai com
`Cache-Control: no-store`. Os testes ficam em `tests/lib/api-archive-cache.test.ts`.

## Ponteiro de revisão de draws

O ponteiro evita um RPC `drawsVersion()` em todo HIT das classes A e B.

| Campo | Valor |
|---|---|
| Objeto | `{ version, fetchedAt }` no isolate (por origem e build) e na Cache API do colo |
| Chave do colo | `origin + /__megasena/draws-version?build=<build>`, lida só com `Request` sintético via `cache.match`; o caminho não é roteável |
| Janelas | Fresco por 30 s (HIT sem RPC); de 30 s a 120 s, HIT com uma revalidação em segundo plano; acima de 120 s, ou relógio para trás, expirado: RPC antes do lookup |
| Fusão | Vence o registro com `fetchedAt` maior (o RPC iniciado por último); o instante é tomado antes do RPC, então uma resposta lenta não estende a validade |
| Revalidação | Uma por chave de isolate: uma rajada de HITs velhos custa um RPC. Um trabalho compartilhado que passa de 30 s deixa de contar e a próxima requisição inicia outro |
| MISS | Sempre consulta o DO (leitura de 1 linha, sem escrita de rate limit) e grava sob o valor que essa requisição leu, nunca sob um ponteiro vindo de outra leitura. `writeColoVersion` sempre avança `fetchedAt` no ponteiro do colo, como barreira contra RPCs atrasados de outros isolates |
| Staleness aceitável | ≤ 120 s por colo após um novo sorteio ou correção |
| Falha | Ponteiro corrompido ou ausente → RPC direto; erro no RPC → render sem cache |
| Isolamento | Valor global e público; não depende de requisição nem de usuário |
| Restauração de dados | Uma revisão menor substitui a anterior no ponteiro em até 120 s, mas a revisão restaurada volta a crescer e pode repetir um número já usado com outros dados, cujas entradas duram 24 h. Siga a sequência de quatro etapas de [DEPLOY.md](../DEPLOY.md#retenção-cópia-e-restauração) |
| Relógios | `fetchedAt` vem do relógio de cada máquina. Se o de outra máquina do colo estiver adiantado, o ponteiro dela vence a leitura local mais nova até o relógio local alcançá-lo: o HIT fica mais velho, aproximadamente o desvio a mais. Nenhuma página é gravada sob revisão errada, porque o MISS usa a própria leitura |

Testes de isolamento exigidos antes de qualquer classe nova: mesma URL com e sem
`Cookie`, duas origens/hosts, `Set-Cookie` nunca armazenado, query não vaza para a
chave de HTML, nonce nunca reenviado, escrita (nova revisão) seguida de leitura dentro
da janela declarada.
