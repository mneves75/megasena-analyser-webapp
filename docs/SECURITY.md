# Segurança

O site publica resultados oficiais. Não tem contas nem formulários que enviem dados, e não consulta banco nenhum para montar uma página. O que precisa de proteção são os segredos, a integridade do que vai ao ar e os registros pseudonimizados que sobraram das versões 1 e 2.

Para relatar uma falha, use o contato de [`security.txt`](../public/.well-known/security.txt).

## O que o Worker aceita (`src/app.tsx`)

- Só `GET` e `HEAD`; o resto recebe `405`.
- O Worker deste repositório não guarda nada do que o visitante manda, com uma exceção: quando o site falha, o endereço da página e o erro ficam até 7 dias nos Workers Logs. A Cloudflare não registra as visitas (`invocationLogs: false`). Cada parte variável de um endereço tem formato e limites próprios; o que foge deles recebe `404`, ou `400` na API.
- Um redirecionamento nunca leva a outro site: o destino é sempre o próprio endereço ou o domínio principal, e o caminho entra separado do domínio.
- O servidor não consulta serviço nenhum. A CAIXA só é lida por `scripts/pull-draws.ts`, numa máquina, e cada concurso é conferido antes de entrar no arquivo.
- `/api/health` é o único endereço que fala com o Durable Object. Ele pergunta quando é a próxima limpeza e não recebe nada do visitante.

## O que o navegador pode fazer

Toda página sai com uma política de segurança (CSP) que começa em `default-src 'none'`:

- os scripts e estilos dentro da página só rodam se o hash do conteúdo for o deste build; de fora dela, só scripts do próprio domínio (`script-src 'self'`), que são os dois da medição de audiência. Não há `unsafe-inline`, `unsafe-eval` nem código de outro domínio;
- a página só pode enviar dados ao próprio domínio (`connect-src 'self'`), e o único destino usado é a medição de audiência sem cookies em `/_glass` ([o que ela envia](LGPD-COMPLIANCE.md)). Nenhum formulário pode enviar nada (`form-action 'none'`);
- `require-trusted-types-for 'script'` impede que texto vire código.

Vão junto `nosniff` (também nos arquivos estáticos, por `public/_headers`), `X-Frame-Options: DENY`, COOP, CORP, `Permissions-Policy` e, em HTTPS, HSTS de um ano. `Cache-Control: no-transform` impede a Cloudflare de acrescentar scripts dela.

`tests/app.test.ts` confere os cabeçalhos, e o navegador de `bun run test:site` falha com qualquer violação da política. Depois de um deploy ou de uma mudança na Cloudflare, `bun run deploy:verify` faz o mesmo com o que está no ar.

## Registros antigos

Desde a 1.7.0 (21 de maio de 2026), as versões 1 e 2 gravavam o endereço do visitante como um HMAC-SHA-256, calculado com `IP_HASH_SECRET` e diferente a cada 30 dias. Quem tiver o segredo **e** o banco consegue testar endereços até achar o de um registro; por isso os dois ficam separados. Antes da 1.7.0 era um SHA-256 simples, que não precisa de segredo nenhum para ser testado: se houver registros dessa época, são os mais expostos. A versão 3 não grava nenhum e apaga todos no prazo (`src/retention.ts`). Operação e pedidos de titulares: [DEPLOY.md](DEPLOY.md#registros-das-versões-1-e-2).

## Segredos no repositório

`bun run gate secrets` passa o gitleaks por todo o histórico, e o pre-commit, pelo que está para entrar. O repositório é público e não há lista de exceções. Se um segredo aparecer:

1. Considere-o vazado, mesmo que o commit seja antigo ou o branch pareça privado. Crie a credencial nova, troque-a no serviço, teste e só então revogue a antiga.
2. Só depois pense no histórico. Reescrevê-lo não desfaz a exposição, exige force-push e obriga todos a clonar de novo.
3. Registre em público só a regra, o arquivo e o commit abreviado. Nunca o valor nem o hash dele.

## Dependências

- Uma só vai para produção, o Hono.
- `pnpm-workspace.yaml` recusa versões publicadas há menos de 24 horas, versões com menos prova de origem que a anterior e scripts de instalação fora da lista.
- `pnpm audit` roda no gate, sem exceções.
- As Actions são fixadas pelo SHA do commit, com a versão em comentário, e o gitleaks do CI, pelo hash do arquivo. Mude os dois juntos.

## Pontos em aberto

- O site não limita requisições. Uma página custa cerca de 1 ms de CPU e nenhuma escrita; o bloqueio de um abuso é feito na borda ([INCIDENT-RESPONSE.md](INCIDENT-RESPONSE.md#cliente-abusivo)).
- Só o dono da conta pode conferir se os endereços de preview do Worker estão desativados e como estão a proteção de branch e as permissões do GitHub.
