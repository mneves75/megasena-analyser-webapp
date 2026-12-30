# LGPD: tratamentos e estado de conformidade

**Última atualização:** 2026-12-30
**Lei:** nº 13.709/2018 (LGPD). **Autoridade:** ANPD.

Este é o registro dos tratamentos de dados pessoais (Art. 37). A política pública é a página [`/privacy`](../src/pages/privacy.tsx), e os direitos do titular estão em `/privacy/direitos`, no mesmo arquivo: não há outra cópia desses textos. Mudou o tratamento, mudam a página e este documento juntos.

## 1. Resumo

Desde a versão 3, o site não grava quem o visita. Não há cadastro, cookies nem formulário que envie dados, e o gerador de apostas roda inteiro no navegador. Em produção, a versão 3.1.0 adicionou medição de audiência própria e sem cookies (Dataflare em `/_glass`, projeto `megasena-analyzer`). Restam quatro tratamentos:

1. a Cloudflare, que entrega o site, processa os dados da conexão, e uma falha do site fica registrada por até 7 dias com o endereço da página;
2. medição de audiência agregada e sem cookies (Dataflare em `/_glass`): visualizações de página, Web Vitals e erros de JavaScript, sem `distinct_id`, `user_id` ou `session_id`, sem cookies, sem `localStorage`, sem query/hash, sem cliques e sem replay;
3. a preferência de tema fica no navegador do visitante;
4. os registros técnicos gravados até a versão 2 aguardam o fim do prazo para serem eliminados.

Um IP pseudonimizado continua sendo dado pessoal enquanto puder ser revertido (Art. 12 e Art. 13, § 4º), então os registros antigos seguem protegidos pela lei até o último ser eliminado.

## 2. Registro dos tratamentos (Art. 37)

Os identificadores são os mesmos desde a primeira versão deste registro.

| ID | Atividade | Dados | Finalidade | Base legal | Retenção | Onde |
| --- | --- | --- | --- | --- | --- | --- |
| T1 | Logs da aplicação. **Encerrado na versão 3; em eliminação** | Identificador da requisição, rota, método, status, duração; no gerador, orçamento, modo, estratégia, custo e quantidades, nunca as dezenas; pseudônimo do IP só no aviso de limite excedido | Diagnóstico | Art. 7º, IX | 30 dias da gravação | Durable Object, Cloudflare |
| T2 | Auditoria da API. **Encerrada na versão 3; em eliminação** | Pseudônimo do IP, user-agent em até 120 caracteres, rota, método, status, duração, identificador da requisição e, no gerador, os mesmos parâmetros de T1 | Segurança e evidência | Art. 7º, IX e VI | 400 dias da gravação | Durable Object, Cloudflare |
| T3 | Contadores do limite de requisições. **Encerrado na versão 3; em eliminação** | Pseudônimo do IP e número de requisições em um minuto | Proteção contra abuso | Art. 7º, IX | Eliminados na primeira limpeza diária | Durable Object, Cloudflare |
| T4 | Preferência de tema | `megasena-theme`: `light` ou `dark`, só se o visitante usar o botão | Lembrar a escolha | Art. 7º, IX | Até o visitante voltar às cores do sistema ou limpar os dados do site | Navegador do titular; não sai dele |
| T5 | Entrega do site pela Cloudflare | IP, navegador, página pedida e demais dados da conexão | Entrega, proteção e diagnóstico | Art. 7º, IX e Art. 33 | Falhas do site: até 7 dias, com o endereço da página e o erro. O registro de cada visita está desligado. Demais, conforme a Cloudflare | Rede global da Cloudflare |
| T6 | Cópias do banco num servidor VPS de recuperação, **se ainda existirem** | Cópia de T1 e T2 | Continuidade | Art. 7º, IX | 7 dias, conforme a política pública | Provedor de VPS |
| T7 | Medição de audiência sem cookies (Dataflare em `/_glass`, apenas produção) | Caminho da página (sem query/hash), origem de referenciador externo, Web Vitals e erros de JavaScript; `distinct_id`, `user_id` e `session_id` limpos em `beforeSend`; sem replay, cliques ou flags | Contar visitas e detectar falhas de desempenho/execução | Art. 7º, IX | Conforme retenção do hub Dataflare | Infraestrutura própria (Cloudflare) |

**A confirmar pelo controlador (T6):** nenhum código deste repositório copia registros para fora da Cloudflare, mas a política ainda declara o servidor e os backups de sete dias. Enquanto a declaração existir, o item fica aqui. É preciso confirmar se há cópias, até quando ficam e como um registro eliminado é retirado delas.

**Pseudônimo (T1 a T3).** Teve três formatos, e `bun run privacy:subject` procura todos:

| Gravado | Formato | Calculado sobre |
| --- | --- | --- |
| Desde a 1.18.0, 24 de outubro de 2026 | `hmac-sha256:v1:<janela>:<hash>`, com `IP_HASH_SECRET` e uma janela de 30 dias | O endereço IPv4 ou a rede IPv6 `/64` |
| Da 1.7.0, 21 de maio de 2026, à 1.17.4 | O mesmo | O endereço inteiro, como o servidor o recebeu |
| Antes da 1.7.0 | `sha256:<hash>`, sem segredo nem janela | O endereço inteiro, como o servidor o recebeu |

Um servidor pode receber um IPv4 vestido de IPv6 (`::ffff:203.0.113.10`). O comando procura as duas formas, qualquer que seja a que o titular informar. O pseudônimo é de uma conexão, não de uma pessoa: veja [os limites da busca](DEPLOY.md#pedidos-de-titulares) antes de entregar ou apagar registros.

A 1.18 também podia gravar `salted-sha256:`, com um valor aleatório que se perdia a cada reinício, quando não havia segredo configurado: esses ninguém consegue ligar a uma pessoa. O formato sem segredo nem valor aleatório pode ser revertido por quem testar todos os endereços IPv4. Não se sabe se restam registros dessa época no banco de produção; se restarem, vencem até 25 de junho de 2027.

**Não tratamos:** nome, contato, documentos, dados financeiros, dados sensíveis (Art. 5º, II), dados de crianças e adolescentes, histórico de apostas, publicidade ou perfis.

## 3. Agentes

| Papel | Quem | O que faz |
| --- | --- | --- |
| Controlador | Equipe Mega-Sena Analyzer (projeto independente) | Decide finalidades e meios |
| Operador | Cloudflare, Inc. | Entrega e protege o site, executa o Worker e guarda os registros antigos |
| Operador | Provedor do servidor VPS (declarado na política; a confirmar) | Guarda as cópias de T6, se existirem |
| Encarregado | `privacidade@megasena-analyzer.com.br` | Atende titulares e a ANPD |

## 4. Base legal

Todos os tratamentos se apoiam no legítimo interesse (Art. 7º, IX). Balanceamento:

- **Interesse:** entregar o site e mantê-lo seguro.
- **Necessidade:** a versão 3 mostrou que gravar visitas não era necessário, e por isso parou. Os registros antigos ficam só até o prazo informado quando foram coletados.
- **Expectativa:** quem visita um site espera que ele seja entregue e protegido; nada além disso é feito com os dados.
- **Salvaguardas:** pseudônimo, prazo curto, eliminação automática, banco sem rota pública.

Não há consentimento porque não há tratamento opcional. Um recurso novo que guarde dados do visitante, como cadastro ou apostas salvas, exige nova análise antes de existir.

## 5. Direitos do titular (Art. 18)

O pedido chega a `privacidade@megasena-analyzer.com.br`. Recebimento confirmado em até 72 horas e resposta em até 15 dias (Art. 19).

| Direito | Como é atendido |
| --- | --- |
| Confirmação e informação de compartilhamento (I e VII) | Resposta com os tratamentos da seção 2 e os operadores da seção 3 |
| Acesso e portabilidade (II e V) | O titular informa os endereços IP e o período; `bun run privacy:subject export` localiza os registros de T1 e T2, entregues em JSON |
| Anonimização, bloqueio ou eliminação (IV) | O mesmo pedido com `erase`, conferido por uma contagem antes e outra depois |
| Correção (III) | Não há identificador direto a corrigir; a resposta explica isso |
| Consentimento e decisões automatizadas (VI, VIII, IX e Art. 20) | Não se aplicam |

O passo a passo está em [DEPLOY.md](DEPLOY.md#pedidos-de-titulares). Dois limites precisam constar da resposta: um registro eliminado ainda pode ser restaurado pelo mecanismo da Cloudflare por até 30 dias, e T6 depende da confirmação acima. Guarde as contagens como evidência; o lote de consultas só tem hashes e datas.

## 6. Segurança (Art. 46)

As medidas técnicas estão em [SECURITY.md](SECURITY.md). Para os registros antigos:

- o banco é privado e não tem rota pública; a Cloudflare documenta a [criptografia em repouso](https://developers.cloudflare.com/durable-objects/reference/data-security/);
- `IP_HASH_SECRET` fica separado do banco e nunca é impresso. O controlador guarda uma cópia, sem a qual não há como localizar os registros de alguém;
- uma cópia exportada fica fora do Git, com acesso restrito e data para apagar.

## 7. Eliminação

| Dado | Prazo | Quem elimina |
| --- | --- | --- |
| T1 | 30 dias | Limpeza diária de `src/retention.ts` |
| T2 | 400 dias; os últimos registros vencem 400 dias depois da publicação da versão 3 | Limpeza diária de `src/retention.ts` |
| T3 | Primeira limpeza diária depois da publicação da versão 3 | Limpeza diária de `src/retention.ts` |
| Restauração do Durable Object | 30 dias | Cloudflare, sozinha |
| T5 | 7 dias nos registros de falhas do Worker | Cloudflare, sozinha |
| T6 | 7 dias, conforme a política pública | Ação do controlador; nada neste repositório faz isso |

`/api/health` mostra a próxima limpeza em `retention.nextCleanupAt`; `null` quer dizer que não resta registro. O controlador pode decidir eliminar T1 e T2 antes do prazo, porque a finalidade deles acabou com a versão 2.

## 8. Transferência internacional (Art. 33)

| Operador | Onde | Salvaguarda |
| --- | --- | --- |
| Cloudflare | Rede global, inclusive Estados Unidos; os registros antigos não têm localização fixada no Brasil ([documentação](https://developers.cloudflare.com/durable-objects/reference/data-location/)) | [Contrato de tratamento de dados e certificações](https://www.cloudflare.com/trust-hub/) |
| Provedor de VPS | Conforme contratado; a confirmar | Contrato com o provedor |

## 9. Incidentes (Art. 48)

O [plano de resposta](INCIDENT-RESPONSE.md) define papéis, prazos e critérios de comunicação. Havendo risco ou dano relevante, a ANPD e os titulares são avisados em até 3 dias úteis.

## 10. Reavaliação

Até **2027-05-20**, ou antes se mudar uma finalidade ou um operador, se houver cadastro, pagamento ou incidente médio ou maior, ou se a ANPD publicar novo entendimento. Quando `retention.nextCleanupAt` for `null`, retire T1 a T3 daqui e da política.
