# Mega-Sena Analyzer — o mapa mental

O site é um programa só, um Worker da Cloudflare. Ele monta as páginas e, para obter dados, pergunta à API, que mora com o banco SQLite dentro de um Durable Object chamado `MegaSenaData`.

## O caminho de uma visita

1. `cloudflare/worker.ts` recebe a requisição. Se a página já está no cache de borda, ela sai dali, sem consultar a API.
2. Se não está, `src/server.tsx` renderiza a rota de `src/routes/`. A rota lê os dados pela mesma API que o público usa, e a leitura conta na cota do visitante.
3. A página chega pronta ao navegador. Um script pequeno (`src/client.ts`) liga os botões. Só o gerador de apostas usa React no navegador.

## O caminho de um sorteio

1. `scripts/pull-draws.ts` busca o concurso na CAIXA e o grava no SQLite local.
2. `bun run db:export-draws` gera o seed público, `db/seed/draws.json`.
3. O seed vai junto com a versão. Na primeira ativação de cada build de produção, `MegaSenaData` acrescenta os concursos que ainda não tem.
4. O objeto também consulta a CAIXA todo dia, às 03:00 de Brasília, mas a CAIXA pode recusar o Worker. Por isso o seed é o caminho confiável.

O SQLite é o livro-caixa; as tabelas de frequência e pares são índices. Cada mudança em `draws` aumenta uma revisão, e os caches usam essa revisão na chave para não servir dados antigos.

## Bun, Node e pnpm

O Bun roda os scripts, porque eles usam `bun:sqlite`. O Node roda o Vite e os testes no `workerd`. O pnpm só instala dependências, com as regras de segurança de `pnpm-workspace.yaml`. Em resumo: `pnpm install`, depois `bun run ...`.

## Regras que não se quebram

- Uma rota de API nova é um registro em `lib/api/handler.ts`, nunca um arquivo em `src/routes/`.
- Um `onClick` fora do gerador não faz nada: use `data-action` e `src/lib/site-controls.ts`.
- O endereço do visitante vem só de `cf-connecting-ip` e só é guardado como pseudônimo.
- Nada inicia sem `IP_HASH_SECRET`, nem em desenvolvimento.

## Onde os bugs costumam se esconder

- `/api/health` diz `healthy` mesmo com a atualização diária falhando. Leia `scheduler.lastRefresh`.
- O Durable Object recusa um `SELECT` composto com mais de 5 termos; o SQLite do Bun e o do Node aceitam. Só `bun run test:cloudflare` percebe.
- As datas da CAIXA chegam no formato brasileiro e precisam ser normalizadas antes de gravar.
- O banco do site em desenvolvimento (`.cloudflare/state`) não é o banco dos scripts (`db/mega-sena.db`).
- Uma regra na Cloudflare pode trocar a CSP do app. Depois de mexer na borda, rode `bun run security:csp:edge`.

## Como validar uma mudança

Comece pelo teste do módulo tocado e termine com `bun run gate`. Mudança visual também pede verificação num navegador real, em desktop e celular, como diz o [AGENTS.md](AGENTS.md).
