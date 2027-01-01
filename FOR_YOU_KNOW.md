# Mega-Sena Analyzer, explicado

## A ideia

Pense num almanaque impresso. Os 3.100 concursos cabem num arquivo de menos de 1 MB, que só cresce no fim, umas três linhas por semana. Tudo o que o site mostra é conta feita sobre esse arquivo.

Até a versão 2, o site tratava o almanaque como se fosse um banco: guardava os sorteios num SQLite, buscava por uma API, guardava as respostas num cache, limitava os pedidos, registrava quem pediu e agendava atualizações. Cada peça existia para proteger ou acelerar a anterior. A versão 3 colocou o almanaque dentro do programa. A página inteira fica pronta em 1 ms, e as outras peças perderam a razão de existir: eram 27 mil linhas de código, são 5,4 mil.

## O caminho de uma visita

1. O navegador pede `/concurso/3100`.
2. O Worker já tem os sorteios na memória. `src/app.tsx` escolhe a página, `src/pages/contest.tsx` monta o HTML.
3. O visitante recebe uma resposta só, com estilos e scripts dentro. Depois dela, só falta a fonte.
4. Na próxima visita, o navegador pergunta "mudou?" e recebe um "não" de poucos bytes, até a próxima versão do site.

## O caminho de um sorteio

1. `bun run draws:pull` busca na CAIXA os concursos que faltam e acrescenta uma linha por concurso.
2. Você confere o diff, que só pode ter linhas novas no fim, e publica uma versão.

A CAIXA recusa pedidos vindos da Cloudflare, então o site não consegue buscar sozinho. Sem uma nova versão, ele fica parado no último concurso que conhece.

## O que sobrou de banco

O Durable Object `MegaSenaData` ainda guarda os registros técnicos que as versões 1 e 2 gravavam, com o endereço de cada visitante trocado por um código. A versão 3 não acrescenta nenhum; só apaga cada registro no prazo que a política prometeu. Quando `/api/health` responder `"nextCleanupAt": null`, não resta nenhum, e a classe pode sair.

## Onde os bugs costumam se esconder

- **No que chega depois.** O navegador desenha a página enquanto ela baixa. Uma coluna que se ajusta ao conteúdo muda de lugar quando o resto chega. Por isso o teste corta cada página em pedaços e mede. Um título, que divide as linhas conforme todas as palavras, só aparece quando está inteiro.
- **Nos valores extremos.** Um prêmio de um bilhão, texto a 200%, o primeiro concurso, o último, um número que nunca saiu com outro.
- **Entre duas abas e ações assíncronas.** O tema passa de uma aba para a outra por mensagens, e a cópia de apostas pode terminar depois de novas apostas serem geradas. `specs/theme.tla.ts` e `specs/clipboard.tla.ts` testam as ordens possíveis.
- **Na Cloudflare.** Ela pode acrescentar scripts à página no caminho. `bun run deploy:verify` confere o que o visitante recebe de verdade.

## Como mexer

Comece por `bun run dev`, termine com `bun run gate`. O contrato com as regras está em [AGENTS.md](AGENTS.md).
