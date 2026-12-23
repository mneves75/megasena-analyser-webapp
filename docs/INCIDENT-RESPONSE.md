# Plano de Resposta a Incidente — Mega-Sena Analyzer

**Última atualização:** 2026-12-23
**Aplicabilidade:** todo evento de segurança envolvendo dados pessoais (Art. 48 LGPD) ou continuidade do serviço.

---

## 1. Definições

Incidente é qualquer evento que afete confidencialidade, integridade ou disponibilidade dos dados tratados pelo controlador. Incidente de segurança com dados pessoais é aquele que cause ou possa causar risco ou dano relevante aos titulares.

### Classificação de severidade

| Nível | Critério | SLA de resposta inicial |
|-------|----------|--------------------------|
| Crítico | Comprometimento confirmado de dados, indisponibilidade total > 1 h, RCE/SQLi/SSRF explorada | Imediato (até 1 h) |
| Alto | Tentativa séria de exploração, vazamento de configuração, falha que permitiria acesso a dado pseudonimizado | Até 4 h |
| Médio | Falha sem impacto direto a titulares (ex.: regressão de retenção, log incompleto) | Até 24 h |
| Baixo | Anomalia operacional sem impacto a dados (ex.: degradação temporária de cache) | Até 72 h |

---

## 2. Equipe

| Papel | Responsabilidade |
|-------|------------------|
| Encarregado (DPO) | Coordena classificação, notificação à ANPD e aos titulares; canal `privacidade@megasena-analyzer.com.br` |
| Responsável técnico do projeto | Lidera contenção, erradicação, recuperação |
| Operadores externos (seção 3 de [LGPD-COMPLIANCE.md](LGPD-COMPLIANCE.md)) | Acionados conforme contrato |

---

## 3. Fluxo passo-a-passo

### Fase 1 — Detecção (T0 a T0+1 h)

1. Registrar o alerta original (logs, monitoração, denúncia externa).
2. Atribuir um ID de incidente: `INC-YYYYMMDD-NN`.
3. Classificar severidade (ver tabela acima).
4. Abrir registro privado: `INC-YYYYMMDD-NN.md` (não commitar em branch pública).

### Fase 2 — Contenção (T0+0 a T0+24 h)

1. Isolar a superfície: revogar credenciais, bloquear endpoint, desligar componente.
2. Snapshot forense do banco inteiro, incluindo `log_events` e `audit_logs`, para um arquivo privado fora do Git:
   ```bash
   bun x cf durable-objects export --worker megasena-analyser --class MegaSenaData --name megasena --output <arquivo privado>
   ```
   Exporte também os Workers Logs do período antes que expirem no provedor.
3. Congelar deploys até erradicação.

#### Dispositivo perdido ou credencial vazada

Vale para qualquer computador ou celular com acesso de produção e para qualquer credencial exposta (em log, commit, captura de tela ou conversa).

1. Dispositivo perdido ou roubado: bloquear e apagar remotamente pelo serviço de localização do fabricante.
2. Cloudflare: encerrar a sessão OAuth do `cf` e revogar os tokens de API ligados ao dispositivo ou à credencial. Criar substitutos só depois, com o menor escopo necessário.
3. GitHub: revogar as sessões, os tokens pessoais e as chaves SSH e de assinatura do dispositivo.
4. `IP_HASH_SECRET`, se puder ter vazado: gerar um valor aleatório novo com pelo menos 32 caracteres e trocá-lo em staging e em produção com `cf workers secrets update IP_HASH_SECRET --mode staging` e depois `--mode production`, na raiz do projeto. O valor nunca vai na linha de comando nem em log. A troca cria uma nova versão do Worker. Pseudônimos e chaves de rate limit anteriores deixam de correlacionar com os novos. O comprometimento desse segredo é critério de notificação (seção 4).
5. Depois de cada troca, confirmar que a nova versão atende 100% do tráfego, que `/api/health` responde e que `bun run deploy:verify` passa.
6. Revisar os logs de auditoria da conta Cloudflare e do GitHub desde a última atividade legítima conhecida: logins, tokens criados, deploys, segredos, DNS e membros. Registrar o resultado no registro privado do incidente.

Prevenção: todo dispositivo com acesso de produção usa criptografia de disco e bloqueio automático de tela.

#### Cliente abusivo (tráfego que custa CPU ou derruba a cota)

O app não tem contas, então não existe banimento dentro dele. O bloqueio é feito na borda da Cloudflare, com uma lista de IPs referenciada por uma regra WAF. A lista e a regra são criadas **antes** do incidente, para que banir alguém seja apenas incluir uma entrada.

Preparação (uma vez):

1. Dashboard → **Configurations** da conta → **Lists** → **Create new list**, do tipo IP. Nome sugerido: `megasena_blocklist`.
2. Na zona do domínio canônico: **Security** → **WAF** → **Custom rules**, uma regra com a expressão `ip.src in $megasena_blocklist` e a ação **Block**. A regra fica sempre ativa; com a lista vazia, ela não afeta ninguém.

Durante o incidente:

1. Identificar a origem em **Security** → **Events** da zona, a partir dos 429 da regra de rate limit ou do pico de requisições. Por desenho, os logs do app guardam só o pseudônimo (`client_id_hash`), nunca o IP.
2. Incluir a entrada em **Lists** → `megasena_blocklist` → **Add items**, com descrição `INC-YYYYMMDD-NN, até AAAA-MM-DD`. O app agrupa IPv6 por /64, então bloqueie o prefixo /64 inteiro (a lista aceita CIDR IPv6 de /12 a /128). Um IPv4 de operadora móvel pode ser compartilhado por muitos usuários (CGNAT): nesse caso, prefira uma regra separada com **Managed Challenge** a um Block.
3. Confirmar o efeito em **Security** → **Events**: as requisições daquela origem devem aparecer como bloqueadas.
4. Registrar no registro privado do incidente: a entrada, o motivo, quem bloqueou e a data de remoção. Remover a entrada nessa data.

Referência: Cloudflare, [Custom lists](https://developers.cloudflare.com/waf/tools/lists/custom-lists/) e [Create a list in the dashboard](https://developers.cloudflare.com/waf/tools/lists/create-dashboard/), acesso em 2026-10-31.

### Fase 3 — Erradicação (T0+24 h a T0+72 h)

1. Identificar causa raiz com análise estruturada (cinco-porquês).
2. Aplicar correção mínima e reversível.
3. Validar localmente com `bun run gate`.
4. Code review obrigatório, mesmo em hot-fix.

### Fase 4 — Recuperação (T0+72 h em diante)

1. Deploy controlado.
2. `bun run deploy:verify` deve retornar a versão correta no `/api/health`.
3. Monitorar 24 h com observabilidade ativa.

### Fase 5 — Notificação à ANPD (Art. 48, §1º LGPD)

Quando o incidente envolver dado pessoal com risco ou dano relevante:

1. Comunicar internamente o encarregado em até 24 h após confirmação.
2. Quando a obrigação de comunicação for aplicável, notificar a ANPD e os titulares afetados em até **3 dias úteis**, contados do conhecimento pelo controlador de que o incidente afetou dados pessoais, ressalvadas as regras específicas aplicáveis. A obrigação não depende apenas da severidade interna Alta/Crítica. Fonte: [orientação da ANPD sobre comunicação de incidentes](https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis).
3. Conteúdo mínimo da notificação (Art. 48, §1º):
   - Descrição da natureza dos dados afetados.
   - Informações sobre os titulares envolvidos.
   - Indicação das medidas técnicas e de segurança utilizadas para a proteção dos dados.
   - Riscos relacionados ao incidente.
   - Motivos da demora, no caso de a comunicação não ter sido imediata.
   - Medidas que foram ou serão adotadas para reverter ou mitigar os efeitos do prejuízo.
4. Canal oficial: peticionamento eletrônico no portal `gov.br/anpd`.

### Fase 6 — Comunicação aos titulares

Quando o incidente puder gerar risco ou dano relevante aos titulares, comunicar no mesmo prazo indicado na fase 5:

1. Publicar aviso público no site (página /privacy ou banner do site).
2. Linguagem clara, sem termos técnicos opacos.
3. Indicar passos recomendados ao titular (ex.: limpar `localStorage`, monitorar conta).
4. Manter histórico do aviso em `docs/INCIDENT-RESPONSE.md`.

### Fase 7 — Pós-incidente (até T0+30 dias)

1. Post-mortem público sem dados sensíveis (em `docs/postmortems/INC-YYYYMMDD-NN.md`).
2. Ações corretivas com prazo no roadmap.
3. Atualização deste plano e da Política de Privacidade quando aplicável.

---

## 4. Critérios de notificação à ANPD

Notificar quando houver pelo menos uma das condições:

- Vazamento de dado pseudonimizado para terceiro não autorizado.
- Indisponibilidade prolongada (> 24 h) que impeça o exercício de direitos do titular.
- Comprometimento da chave `IP_HASH_SECRET` (rotação obrigatória + nova janela de salt).
- Acesso não autorizado ao banco SQLite do Durable Object ou a uma cópia dele.
- Comprometimento de credencial da Cloudflare ou de outro operador que guarde cópias dos registros.

Não notificar quando:

- Apenas falha de UX sem impacto a dados.
- Tentativa bloqueada por rate limit / CSP / CORS sem sucesso.
- Vulnerabilidade reportada via security researcher e corrigida antes de qualquer exploração.

---

## 5. Comunicação fora do projeto

| Destinatário | Quando | Canal |
|--------------|--------|-------|
| ANPD | Quando houver risco ou dano relevante aos titulares, no prazo da fase 5 | Peticionamento eletrônico no `gov.br/anpd` |
| Titulares afetados | Quando houver risco ou dano relevante, no mesmo prazo da fase 5 | Banner no site + nota em `/privacy` |
| Cloudflare | Quando houver indício de comprometimento do Worker, do Durable Object, de TLS, DNS ou WAF | Painel Cloudflare e ticket de suporte |
| Outro operador que guarde cópias dos registros | Quando houver indício de comprometimento da infraestrutura dele | Canal de suporte do operador |

---

## 6. Pós-mortem público

Modelo em `docs/INCIDENT-RESPONSE-TEMPLATE.md`. O pós-mortem público:

- Não contém valores de segredos, credenciais, hashes íntegros nem URLs autenticadas.
- Contém: linha do tempo, causa raiz, impacto resumido, ações corretivas, lições aprendidas.
- É publicado no repositório dentro de 30 dias após a recuperação.

---

## 7. Treinamento e simulação

- Tabletop exercise anual com cenário sintético (sem dados reais).
- Revisão deste documento após cada exercício ou incidente real.
