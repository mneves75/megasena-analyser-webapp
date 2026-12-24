# Plano de resposta a incidentes

**Última atualização:** 2026-12-24. Vale para qualquer evento que atinja dados pessoais (LGPD, Art. 48) ou tire o site do ar.

## 1. Gravidade

| Nível | Exemplos | Primeira resposta |
| --- | --- | --- |
| Crítico | Acesso indevido confirmado aos registros antigos, página adulterada, site fora do ar por mais de 1 h | Até 1 h |
| Alto | Credencial da Cloudflare ou do GitHub exposta, `IP_HASH_SECRET` exposto, falha que permitiria ler os registros antigos | Até 4 h |
| Médio | A limpeza dos registros antigos parou, resultado errado publicado | Até 24 h |
| Baixo | Página lenta, resultado atrasado | Até 72 h |

## 2. Quem faz o quê

- **Encarregado** (`privacidade@megasena-analyzer.com.br`): classifica, decide e faz as comunicações à ANPD e aos titulares.
- **Responsável técnico:** contém, corrige e recupera.
- **Operadores** ([LGPD-COMPLIANCE.md](LGPD-COMPLIANCE.md#3-agentes), seção 3): acionados pelo suporte de cada um.

## 3. Passo a passo

### Registrar (primeira hora)

Abra um registro privado `INC-AAAAMMDD-NN`, fora do Git, com o alerta original, a hora, quem percebeu e a gravidade. Toda decisão seguinte entra nele, com hora.

### Conter (até 24 h)

1. Isole o que foi atingido: revogue a credencial, [volte à versão anterior](DEPLOY.md#publicar-uma-versão) ou bloqueie a origem na borda.
2. Se os registros antigos podem ter sido atingidos, guarde uma [cópia do banco](DEPLOY.md#registros-das-versões-1-e-2) em local privado. Exporte também os Workers Logs do período, que só têm as falhas do site: a Cloudflare os apaga em 7 dias.
3. Pare os deploys até a causa ser corrigida.

#### Dispositivo perdido ou credencial exposta

Vale para qualquer aparelho com acesso de produção e para qualquer credencial que apareceu em log, commit, captura de tela ou conversa.

1. Bloqueie e apague o aparelho pelo serviço de localização do fabricante.
2. **Cloudflare:** encerre a sessão do `cf` e revogue os tokens ligados ao aparelho ou à credencial. Crie substitutos depois, com o menor escopo possível.
3. **GitHub:** revogue sessões, tokens, chaves SSH e chaves de assinatura.
4. **`IP_HASH_SECRET`:** trocar o valor não protege nada, porque os registros antigos foram calculados com o valor exposto, e ainda impede de localizar os de um titular. O que reduz o risco é eliminar os registros antes do prazo: decisão do encarregado. A exposição é critério de comunicação (seção 4).
5. Rode `bun run deploy:verify` e reveja os logs de auditoria da Cloudflare e do GitHub desde a última atividade reconhecida: logins, tokens, deploys, segredos, DNS e membros.

Todo aparelho com acesso de produção usa disco criptografado e bloqueio automático de tela.

#### Cliente abusivo

O site não conhece visitantes nem limita requisições. O bloqueio é feito na borda da Cloudflare, por uma regra WAF que consulta uma lista de IPs. As duas são criadas **antes** de um incidente:

1. Na conta: **Configurations** → **Lists** → **Create new list**, do tipo IP, com o nome `megasena_blocklist`.
2. Na zona do domínio principal: **Security** → **WAF** → **Custom rules**, com a expressão `ip.src in $megasena_blocklist` e a ação **Block**. Com a lista vazia, a regra não afeta ninguém.

Durante o incidente:

1. Ache a origem em **Security** → **Events** ou **Analytics** da zona.
2. Inclua-a na lista, com a descrição `INC-AAAAMMDD-NN, até AAAA-MM-DD`. Em IPv6, bloqueie o prefixo `/64` inteiro. Um IPv4 de operadora móvel pode ser de muita gente ao mesmo tempo: prefira **Managed Challenge** numa regra separada.
3. Confirme o bloqueio em **Security** → **Events** e retire a entrada na data marcada.

Referência: Cloudflare, [Custom lists](https://developers.cloudflare.com/waf/tools/lists/custom-lists/) e [Create a list in the dashboard](https://developers.cloudflare.com/waf/tools/lists/create-dashboard/).

### Corrigir (até 72 h)

1. Ache a causa, não só o sintoma.
2. Faça a menor correção que a resolve, com um teste que falha sem ela.
3. Rode `bun run gate` e peça revisão, mesmo com pressa.

### Recuperar

Publique, rode `bun run deploy:verify` e acompanhe por 24 horas.

### Comunicar à ANPD e aos titulares

1. O encarregado é avisado em até 24 horas da confirmação.
2. Havendo risco ou dano relevante aos titulares, a ANPD e os titulares são avisados em até **3 dias úteis** do conhecimento de que dados pessoais foram atingidos, salvo regra específica. Isso não depende da gravidade da seção 1. Fonte: [ANPD, comunicação de incidentes](https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis).
3. A comunicação à ANPD vai pelo peticionamento eletrônico em `gov.br/anpd` e diz: a natureza dos dados, os titulares envolvidos, as medidas de proteção que existiam, os riscos, o motivo de uma eventual demora e o que foi ou será feito.
4. Aos titulares, publique um aviso em `/privacy` em linguagem simples, com o que cada um pode fazer. Não há contato individual, porque o site não tem cadastro.

### Encerrar (até 30 dias)

Publique o relato da seção 5, corrija este plano e a política no que for preciso e dê prazo a cada ação que ficou.

## 4. Quando comunicar

**Sim**, se houver pelo menos um destes:

- alguém não autorizado leu os registros antigos, no banco ou numa cópia;
- `IP_HASH_SECRET` foi exposto enquanto esses registros existem;
- uma credencial da Cloudflare, ou de outro operador que guarde cópias, foi usada por terceiro;
- o canal de privacidade ficou mais de 24 horas sem poder atender um pedido.

**Não**, se foi só uma falha de aparência, uma tentativa sem sucesso ou uma vulnerabilidade relatada e corrigida antes de qualquer uso.

Se houver indício de que a Cloudflare ou outro operador foi atingido, abra também um chamado no suporte dele.

## 5. Relato público

Vai para `docs/postmortems/INC-AAAAMMDD-NN.md` e tem, nesta ordem: situação e gravidade; início, detecção, contenção e fim, em UTC; resumo em linguagem simples; linha do tempo; impacto (dados pessoais atingidos, titulares, tempo fora do ar, comunicações feitas, com data e protocolo); causa; ações, com responsável e prazo; o que funcionou, o que não funcionou e o que mudou.

Nunca leva segredos, credenciais, hashes completos nem endereços com autenticação.

## 6. Treino

Uma simulação por ano, com um caso inventado e sem dados reais, e uma revisão deste plano depois dela ou de um incidente.
