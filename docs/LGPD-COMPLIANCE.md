# LGPD Compliance — Plano e Estado de Conformidade

**Última atualização:** 2026-12-23
**Lei aplicável:** Lei nº 13.709/2018 (Lei Geral de Proteção de Dados Pessoais)
**Autoridade reguladora:** ANPD — Autoridade Nacional de Proteção de Dados

Este documento é a fonte única da verdade sobre o status LGPD do Mega-Sena Analyzer. Combina (a) o levantamento dos tratamentos de dados, (b) o plano de adequação e (c) o registro das medidas aplicadas. Atualize a tabela final sempre que houver alteração no tratamento.

**Hospedagem:** produção e staging rodam na Cloudflare, num Worker com SQLite Durable Object. Nenhum código deste repositório executa em outro servidor nem copia registros para fora da Cloudflare de forma automática. A política pública ainda declara um servidor VPS de recuperação e backups de sete dias. Enquanto essa declaração existir, este documento a mantém no inventário, e o controlador deve confirmar se ainda há cópias ali e até quando.

---

## 1. Resumo executivo

O Mega-Sena Analyzer é um projeto independente, sem cadastro, sem autenticação, sem cookies de marketing e sem analytics de terceiros. O escopo de dados pessoais é estreito e operacional, mas mesmo assim atrai aplicação da LGPD por força do Art. 5º, I (definição ampla de dado pessoal) e do Art. 12 (dados pseudonimizados continuam protegidos quando reversíveis).

Tratamentos identificados:

1. Telemetria operacional do servidor (logs estruturados + auditoria) com IP pseudonimizado, user-agent truncado, rota, método, status, duração e identificador de requisição.
2. Preferência funcional armazenada localmente no navegador (`localStorage` `megasena-theme`).
3. Tráfego intermediado por Cloudflare (CDN + DDoS), que processa metadados de conexão sob suas próprias políticas e cláusulas padrão de transferência internacional.

Não há coleta deliberada de dado pessoal sensível, dado financeiro, identidade real ou base de cadastro. As apostas geradas não são persistidas.

---

## 2. Inventário de tratamentos (Record of Processing Activities — Art. 37)

### 2.1 Tabela RoPA resumida

| ID | Atividade | Dados tratados | Finalidade | Base legal (Art. 7º/11) | Retenção | Origem | Compartilhamento | Local de armazenamento |
|----|-----------|----------------|-----------|-------------------------|----------|--------|------------------|-----------------------|
| T1 | Log estruturado de eventos da aplicação | Por requisição: requestId, rota (caminhos desconhecidos da API gravados como `/api/*`, para não armazenar URLs arbitrárias), método, status e duração; em `/api/generate-bets`, inclui também `budget`, `mode`, `strategy`, `betsCount`, `totalCost`, `remainingBudget`, `budgetUtilization` e `totalNumbers` (nunca dezenas). Pseudônimo do IP no formato `hmac-sha256:v1:<windowId>:<digest>` (HMAC-SHA256 com `IP_HASH_SECRET` e salt rotativo de 30 dias produzido por `lib/security/pseudonymize.ts`) somente no evento de limite excedido, uma vez por janela de limite; metadata sanitizada de erros. Sem user-agent | Operação do serviço, diagnóstico, troubleshooting, observabilidade | Art. 7º, IX — legítimo interesse do controlador (operação técnica) | 30 dias (padrão) | Servidor da aplicação | Operador de hospedagem | SQLite Durable Object na Cloudflare |
| T2 | Auditoria das chamadas à API (geração de aposta, leituras de resultados e estatísticas) | Pseudônimo do IP no formato `hmac-sha256:v1:<windowId>:<digest>` (mesmo esquema HMAC-SHA256 com salt rotativo), user-agent truncado, rota, método, status, duração, requestId, metadata sanitizada (em `/api/generate-bets`, inclui parâmetros técnicos `budget`, `mode`, `strategy`, `betsCount`, `totalCost` e `totalNumbers` — nunca dezenas) | Segurança, integridade, rate limiting, evidência forense | Art. 7º, IX — legítimo interesse / Art. 7º, VI — exercício regular de direitos em processo administrativo | 400 dias (padrão); reavaliar para 180 dias | Servidor da aplicação | Operador de hospedagem | SQLite Durable Object na Cloudflare |
| T3 | Rate limit | Pseudônimo HMAC-SHA256 do IP como chave; nenhum IP em texto claro no bucket | Proteção contra abuso | Art. 7º, IX — legítimo interesse | Janela de 60 s; janelas expiradas são eliminadas na próxima requisição ou na atualização diária | Servidor da aplicação | Operador de hospedagem | SQLite Durable Object na Cloudflare |
| T4 | Preferências funcionais (tema + reconhecimento do aviso de privacidade) | `megasena-theme` (`light\|dark`) e `megasena-privacy-ack` (versão do aviso já visualizada, ex.: `2026-05-20`) | UX (memorizar preferência) e UX/transparência (evitar reexibir aviso já visto) | Art. 7º, IX — legítimo interesse / storage estritamente necessário equivalente | Persistência indefinida sob controle do titular | Navegador | Não sai do dispositivo do titular | `localStorage` do navegador |
| T5 | Tráfego HTTP intermediado por Cloudflare | IP, user-agent, headers HTTP padrão | CDN, mitigação DDoS, TLS e observabilidade Worker | Art. 7º, IX — legítimo interesse / Art. 33 — transferência internacional sob salvaguardas | Conforme política da Cloudflare; retenção adotada para Workers Logs: sete dias | Titular | Operador (Cloudflare) | Edge global da Cloudflare |
| T6 | Cópias do banco no servidor VPS de recuperação, se ainda existirem | Cópia dos itens T1+T2 | Continuidade e disaster recovery | Art. 7º, IX — legítimo interesse | 7 dias rolantes, conforme a política pública; a confirmar pelo controlador | Servidor da aplicação | Provedor de VPS | Servidor do provedor de VPS |

**Notas técnicas sobre o pseudônimo (T1, T2, T3):**

- O segredo `IP_HASH_SECRET` (≥ 32 caracteres) é sempre exigido, também em desenvolvimento. Sem ele a API não inicia (fail-closed). Não há geração automática nem hash alternativo.
- A rotação do segredo ou a passagem da janela de 30 dias quebra a correlação entre pseudônimos antigos e novos, reduzindo risco de reidentificação histórica.

### 2.2 Não tratamos

- Nome, e-mail, telefone, endereço
- CPF, RG, documentos
- Dados financeiros (cartão, conta, PIX)
- Dados sensíveis (Art. 5º, II): origem racial/étnica, convicção religiosa, opinião política, filiação sindical, dado de saúde, vida sexual, genético/biométrico
- Dado de criança ou adolescente (o serviço é restrito a 18+ por força do Termo de Uso)
- Cookies de rastreamento publicitário ou analytics de marketing
- Pixels ou tags de terceiros
- Histórico individual de apostas (não persistimos)

---

## 3. Agentes de tratamento (Art. 5º, VI–VIII)

| Papel | Identificação | Responsabilidade |
|-------|---------------|------------------|
| Controlador | Equipe Mega-Sena Analyzer (projeto independente) | Decide finalidades e meios |
| Operador | Cloudflare, Inc. (CDN/edge, Worker e Durable Object em produção e staging) | Processa tráfego, execução e armazenamento operacional |
| Operador | Provedor do servidor VPS de recuperação (declarado na política pública; a confirmar) | Processa armazenamento sob direção do controlador |
| Encarregado (DPO) | Encarregado de Proteção de Dados — Mega-Sena Analyzer (`privacidade@megasena-analyzer.com.br`) | Canal único de comunicação com titulares e ANPD |

O encarregado é divulgado de forma clara e acessível na Política de Privacidade conforme Art. 41, §1º. O canal `privacidade@megasena-analyzer.com.br` é monitorado e responde dentro do prazo do Art. 19.

---

## 4. Bases legais por tratamento (Art. 7º)

| ID | Base legal | Justificativa |
|----|-----------|---------------|
| T1, T2, T3 | Art. 7º, IX — legítimo interesse | Operação técnica mínima necessária para servir requisições, prevenir abuso e diagnosticar falhas. Teste de balanceamento aplicado: (a) interesse legítimo do controlador (manter serviço seguro), (b) necessidade (dados mínimos pseudonimizados), (c) expectativa razoável do titular (visitar site público gera registros operacionais), (d) salvaguardas (pseudonimização, retenção limitada, sanitização recursiva). |
| T4 | Art. 7º, IX — legítimo interesse | Cookie/storage estritamente necessário para UX. Titular pode apagar a qualquer momento via configurações do navegador. |
| T5 | Art. 7º, IX + Art. 33 | Cloudflare opera sob cláusulas padrão. Transferência internacional documentada. |
| T6 | Art. 7º, IX | Cópias necessárias para continuidade. Aplicam-se os mesmos prazos de retenção dos dados originais; nunca exceder retenção operacional. |

Não há consentimento (Art. 7º, I) como base, porque não há tratamento opcional ou de marketing. Caso seja introduzido qualquer recurso opcional (ex.: salvar apostas em conta de usuário), exigirá nova análise de base legal.

---

## 5. Direitos do titular (Art. 18) — implementação

| Direito | Como exercer | Prazo de resposta | Implementação |
|---------|--------------|-------------------|---------------|
| Confirmação da existência de tratamento (I) | E-mail ao DPO | 15 dias | Resposta padrão indicando categorias T1–T6 e que não há cadastro |
| Acesso aos dados (II) | E-mail em que o titular declara o(s) endereço(s) IP usados e o período (verificação de identidade técnica; não há cadastro) | 15 dias | O operador roda `bun run privacy:subject -- --ip <IPs> --from <AAAA-MM-DD> --to <AAAA-MM-DD> --export`, que recalcula o pseudônimo do titular em cada janela de sal do período e na janela imediatamente anterior (o pseudônimo é calculado no início da requisição e o registro é gravado no fim), como o caminho da requisição, e exporta em JSON as linhas correlacionáveis de `audit_logs` e `log_events`. No banco do Worker, `--sql-out <arquivo>` gera o lote de consultas SQL, enviado pela API de consulta de Durable Objects como descrito em [DEPLOY.md](DEPLOY.md#pedidos-de-titulares-no-banco-do-worker). O arquivo precisa ser novo (a ferramenta não sobrescreve nem segue link) e o lote roda na ordem em que foi gerado, `log_events` antes de `audit_logs`, porque a correlação por request id lê as linhas de auditoria. Sem `--from`, o período começa no maior entre 400 dias e `AUDIT_RETENTION_DAYS`. As contagens ficam guardadas como evidência |
| Correção de dado incompleto/inexato/desatualizado (III) | E-mail | 15 dias | Não armazenamos identificadores diretos; pedido será respondido com explicação técnica e, se aplicável, anonimização adicional |
| Anonimização, bloqueio ou eliminação de dados desnecessários, excessivos ou tratados em desconformidade (IV) | E-mail em que o titular declara o(s) IP(s) e o período | 15 dias | O operador roda `privacy:subject` com `--erase`, primeiro com `--dry-run`: elimina numa transação as linhas do titular nas duas tabelas e imprime só contagens, guardadas como evidência; no banco do Worker, com `--sql-out` e o envio descrito no item II; se o envio parar no meio, repetir o mesmo lote é seguro. A recuperação do provedor (PITR) mantém o dado restaurável por até 30 dias: cada lote de eliminação (só hashes e datas) fica guardado em local privado por 30 dias, e uma restauração refaz os que foram concluídos desde o ponto restaurado ([DEPLOY.md](DEPLOY.md#retenção-cópia-e-restauração)) |
| Portabilidade (V) | E-mail em que o titular declara o(s) IP(s) e o período | 15 dias | Mesmo procedimento do item II: export JSON de `privacy:subject --export`, com as contagens guardadas como evidência |
| Eliminação dos dados tratados com consentimento (VI) | N/A — não tratamos com consentimento | — | Não aplicável; informar a base legal usada |
| Informação das entidades públicas/privadas com as quais houve compartilhamento (VII) | E-mail | 15 dias | Informar os operadores da seção 3 |
| Informação sobre a possibilidade de não fornecer consentimento e suas consequências (VIII) | N/A — sem consentimento | — | Não aplicável |
| Revogação do consentimento (IX) | N/A | — | Não aplicável |
| Revisão de decisões automatizadas (Art. 20) | N/A | — | Não tomamos decisões automatizadas sobre o titular |

**Canal único de contato:** `privacidade@megasena-analyzer.com.br`
**SLA interno:** confirmação de recebimento em até 72 horas; resposta final em até 15 dias contados do recebimento (prazo do Art. 19, §1º para os deveres correlatos do controlador).

---

## 6. Transparência (Art. 6º, VI e Art. 9º)

O titular recebe informação clara, precisa e facilmente acessível por meio de:

1. Política de Privacidade pública em `/privacy`, com identificação do controlador, encarregado, finalidades, bases legais, retenção, direitos e canal de exercício.
2. Termos de Uso públicos em `/terms`.
3. Banner de divulgação de armazenamento local (não-bloqueante, transparência ativa) na primeira visita.
4. Página dedicada de direitos em `/privacy/direitos` com modelo de requisição.
5. Link permanente para a política no rodapé de todas as páginas.

Não usamos dark patterns, pop-ups bloqueantes injustificados ou linguagem evasiva.

---

## 7. Segurança da informação (Art. 46)

### 7.1 Em trânsito

- TLS obrigatório em produção. O Worker envia HSTS `max-age=31536000; includeSubDomains; preload` em toda resposta HTTPS.
- CSP nonce-based em produção; CSP deny-by-default em respostas JSON da API.
- Cabeçalhos defensivos em todas as respostas: `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP.
- CORS com allowlist explícita; preflight rate-limitado.

### 7.2 Em repouso

- Banco SQLite em Durable Object privado, sem rota HTTP pública de administração. A Cloudflare documenta criptografia em repouso (referências na seção 9).
- Cópias exportadas do banco contêm registros pseudonimizados: ficam fora do Git, com acesso restrito e prazo de eliminação.
- Segredos jamais são commitados; `bun run security:secrets:history` audita histórico.

### 7.3 Pseudonimização (Art. 12 e 13)

- IPs nunca são persistidos em texto claro: são substituídos por `hmac-sha256:v1:<windowId>:<digest>` antes de qualquer gravação.
- Aplicado: **HMAC-SHA256 com salt rotativo** (`IP_HASH_SECRET`, mínimo 32 caracteres) para impedir reverso por dicionário em horizonte de até 60 dias. Quando o segredo é rotacionado, hashes antigos deixam de correlacionar entre si, reforçando a desidentificação.
- A API é **fail-closed**: recusa-se a iniciar quando `IP_HASH_SECRET` está ausente ou tem menos de 32 caracteres.
- **Provisionamento do segredo:**
  - Geração: `openssl rand -hex 32` (≥ 32 caracteres).
  - Produção e staging: segredo do Worker, exigido em `cloudflare.config.ts` e enviado por arquivo privado ou pelo comando de rotação de [INCIDENT-RESPONSE.md](INCIDENT-RESPONSE.md).
  - Desenvolvimento: valor próprio em `.env.local`, fora do Git.
  - Rotação recomendada: a cada 90 dias ou imediatamente após suspeita de comprometimento. Após rotação, hashes antigos perdem correlação automaticamente.
- User-agent truncado a 120 caracteres e filtrado de caracteres de controle, sem parser de fingerprint.
- Metadata estruturada passa por `sanitizeStructuredMetadata` antes da gravação/saída.

### 7.4 Controle de acesso

- Não há painel administrativo público.
- Operações sobre o banco de produção exigem acesso à conta Cloudflare. `db:migrate` atua só no SQLite local.

### 7.5 Verificação explícita de mecanismos de segurança

| Mecanismo | Status no projeto | Justificativa / Mitigação |
|-----------|-------------------|---------------------------|
| **Cookies HTTP** | Nenhum cookie é definido pela aplicação | Não há sessão, autenticação ou rastreamento. Nenhum `Set-Cookie` no servidor (`cloudflare/worker.ts`, `lib/api/handler.ts`). Banner de transparência informa o titular sobre uso de `localStorage` funcional. |
| **localStorage / sessionStorage** | `megasena-theme` (preferência funcional) e `megasena-privacy-ack` (versão do aviso de privacidade já visualizado) | Sem dado pessoal. Política de Privacidade lista as duas chaves explicitamente. Titular pode apagar via configurações do navegador. |
| **JWT / tokens de sessão** | Não aplicável | Não há autenticação. Sem JWT, sem refresh token, sem `Authorization`. Caso introduzido no futuro: usar algoritmo `EdDSA` ou `RS256`, expiração curta, `httpOnly` + `Secure` + `SameSite=Strict`, rotação de chave, blacklist em logout. |
| **MFA / 2FA** | Não aplicável | Não há contas de usuário. Caso introduzido: usar TOTP (RFC 6238) ou WebAuthn como segundo fator, com recuperação por códigos de uso único armazenados em hash. |
| **Hash de IP** | HMAC-SHA256 com salt rotativo (`IP_HASH_SECRET`); fail-closed quando o segredo está ausente | Um hash sem segredo seria reversível por força bruta em 2³² endereços IPv4. HMAC com segredo de 256 bits inviabiliza dicionário sem o segredo; salt rotativo a cada 30 dias quebra correlação histórica. |
| **Hash de senhas** | Não aplicável | Sem cadastro/senha. Caso introduzido: usar `argon2id` (preferencial) ou `bcrypt` (cost ≥12), nunca SHA puro. |
| **Criptografia em trânsito** | TLS obrigatório em produção, com HSTS enviado pelo Worker | TLS terminado na Cloudflare; a versão mínima (1.2 ou superior) é configuração da zona, a conferir no provedor. |
| **Criptografia em repouso** | Fornecida pela Cloudflare para Durable Objects | Documentação do provedor na seção 9. |
| **Segredos** | Segredos do Worker e `.env.local`, nunca commitados; auditoria via `bun run security:secrets:history` | Rotação descrita na seção 7.3 e em [INCIDENT-RESPONSE.md](INCIDENT-RESPONSE.md). |
| **Validação de input** | As rotas da API validam seus parâmetros; SQL parametrizado | `lib/api/handler.ts`, `lib/api/archive-contract.ts` e `lib/security/trends-input.ts`. |

### 7.6 Avaliação contínua

- `bun run lint` impede regressão em segurança via ESLint config.
- `bun run security:secrets` e `bun run security:secrets:history` auditam segredos no CI.
- Code review obrigatório antes de merge.
- Reavaliação anual deste documento ou imediata a qualquer mudança nas finalidades.

---

## 8. Retenção e eliminação

| Dado | Retenção padrão | Eliminação |
|------|-----------------|------------|
| Logs estruturados (`log_events`) | 30 dias | Diária em produção, antes da consulta à CAIXA (`cloudflare/data-object.ts`) |
| Auditoria (`audit_logs`) | 400 dias (legítimo interesse para evidência forense; reavaliar para 180 dias se não houver necessidade documentada) | Diária em produção, antes da consulta à CAIXA (`cloudflare/data-object.ts`) |
| Recuperação PITR do Durable Object | 30 dias após a alteração ou eliminação | Automática pelo provedor; a restauração é ato manual da operação |
| Cópias no servidor VPS de recuperação, se ainda existirem | 7 dias rolantes, conforme a política pública | Nenhuma rotina deste repositório as elimina; ação do controlador |
| Rate limit | Janela de 60 s; expiração bloqueia reutilização do bucket | Eliminação física na próxima requisição ou no refresh diário |
| Preferência de tema (cliente) | Indefinida pelo titular | Titular limpa via navegador |

A exceção de hard-delete para audit/logs está documentada porque (a) não há dado pessoal direto, (b) pseudonimização é robusta, (c) a retenção é limitada e justificada por interesse legítimo. Quando aplicável, pedidos do titular podem reduzir essa retenção.

---

## 9. Transferência internacional (Art. 33)

| Operador | País de processamento | Salvaguarda | Documento |
|----------|----------------------|-------------|-----------|
| Cloudflare, Inc. | Edge global (incluindo EUA) | Cláusulas-padrão Cloudflare (Data Processing Addendum), participação em padrões reconhecidos (ISO 27001, SOC 2) | https://www.cloudflare.com/trust-hub/ |
| Provedor de VPS | Conforme contratado | Cláusulas padrão do provedor; localização preferencial América do Sul/Europa | Contrato vigente com o provedor |

A produção executa código e armazena registros operacionais na Cloudflare. Não há restrição de localização configurada ao Brasil. Evidências de transferência ficam em armazenamento privado.

---

### Referências do armazenamento e logs Cloudflare

- [Localização de Durable Objects](https://developers.cloudflare.com/durable-objects/reference/data-location/): localização e jurisdição dependem da configuração; este projeto não fixa armazenamento no Brasil.
- [Segurança dos dados](https://developers.cloudflare.com/durable-objects/reference/data-security/): a Cloudflare documenta criptografia dos dados/metadata em repouso e TLS entre Worker e objeto.
- [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/): invocações, erros e logs customizados; retenção adotada de sete dias, a conferir na configuração do provedor. Essa retenção não substitui a limpeza de 30/400 dias das tabelas SQL.

As referências técnicas não comprovam adequação contratual nem restauração dos registros reais. Backup local de teste e persistência após reinício não substituem esse aceite.

O Worker preserva os prazos efetivos de auditoria/logs por bindings configuráveis em cada ambiente, mantendo 400/30 dias por padrão. Configuração inválida ou não positiva desativa a eliminação. Qualquer alteração de prazo reconcilia a política pública antes de entrar em vigor. Detalhes operacionais em `docs/DEPLOY.md`.

## 10. Plano de resposta a incidente (Art. 48)

### 10.1 Definição

Incidente de segurança é qualquer evento que afete (a) confidencialidade, (b) integridade ou (c) disponibilidade de dados pessoais tratados pelo controlador.

### 10.2 Fluxo

1. **Detecção e classificação** (0–4 h):
   - Quem detectou, quando, o que foi afetado.
   - Severidade: baixa / média / alta / crítica.
2. **Contenção** (0–24 h):
   - Isolar superfície afetada (revogar credencial, bloquear endpoint, reverter deploy).
   - Snapshot forense imediato do banco e dos logs vigentes.
3. **Erradicação e recuperação** (24–72 h):
   - Patch da falha raiz.
   - Restaurar serviço sem reintroduzir vulnerabilidade.
   - Validar com `bun run gate` e, depois do deploy, `bun run deploy:verify`.
4. **Notificação à ANPD** (Art. 48, §1º):
   - Acionar o encarregado conforme o [plano de resposta](INCIDENT-RESPONSE.md). Quando houver obrigação de comunicação por risco ou dano relevante aos titulares, comunicar à ANPD e aos titulares afetados **em até 3 dias úteis**, contados do conhecimento pelo controlador de que o incidente afetou dados pessoais, ressalvadas as regras específicas aplicáveis. A obrigação não depende apenas da classificação interna de severidade. Fonte: [orientação da ANPD sobre comunicação de incidentes](https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis). Incluir:
     - descrição da natureza dos dados afetados;
     - informação sobre os titulares envolvidos;
     - indicação das medidas técnicas de proteção;
     - riscos relacionados;
     - razões da demora, se houver;
     - medidas adotadas para reverter/mitigar os efeitos.
5. **Comunicação aos titulares** quando o incidente puder gerar risco ou dano relevante, no mesmo prazo do item 4.
6. **Pós-incidente** (até 30 dias):
   - Post-mortem público sem dado sensível.
   - Atualização deste documento.
   - Ações corretivas com prazo no roadmap.

### 10.3 Template público de notificação

Arquivo em `docs/INCIDENT-RESPONSE-TEMPLATE.md`.

---

## 11. Reclamação à ANPD

O titular sempre pode apresentar reclamação à ANPD em https://www.gov.br/anpd/pt-br/canais_atendimento, independentemente do atendimento do controlador. Esse direito está sinalizado na Política de Privacidade e na página de direitos.

---

## 12. Plano de adequação — itens aplicados nesta entrega

| # | Item | Status | Arquivos |
|---|------|--------|----------|
| 1 | RoPA registrado | Concluído | `docs/LGPD-COMPLIANCE.md` |
| 2 | Identificação clara do controlador e do encarregado | Concluído | `docs/PRIVACY.md`, `src/routes/privacy/index.tsx`, `lib/i18n.ts` |
| 3 | Política de Privacidade expandida com bases legais, retenção, direitos, encarregado, transferências internacionais | Concluído | `docs/PRIVACY.md`, `lib/i18n.ts`, `src/routes/privacy/index.tsx` |
| 4 | Banner de divulgação de armazenamento local (não-bloqueante) | Concluído | `components/storage-disclosure.tsx`, integrado a `src/routes/__root.tsx` |
| 5 | Página de direitos do titular `/privacy/direitos` com modelo de requisição | Concluído | `src/routes/privacy/direitos.tsx`, `lib/i18n.ts` |
| 6 | Endpoint `mailto:` para canal único `privacidade@megasena-analyzer.com.br` com modelo de requisição | Concluído | `src/routes/privacy/direitos.tsx`, `components/privacy/rights-request-template.tsx` |
| 7 | Pseudonimização robusta de IP via HMAC com salt rotativo | Concluído | `lib/api/handler.ts`, `lib/security/pseudonymize.ts` |
| 8 | Sanitização recursiva de metadados antes da gravação | Já existente, validado | `lib/security/sanitize-metadata.ts` |
| 9 | Retenção automática agendada (logs 30 d, auditoria 400 d) | Já existente, documentado | `lib/retention.ts`, `cloudflare/data-object.ts` |
| 10 | Plano de resposta a incidente | Concluído | `docs/INCIDENT-RESPONSE.md`, `docs/INCIDENT-RESPONSE-TEMPLATE.md` |
| 11 | Link de direitos do titular no rodapé | Concluído | `components/footer.tsx`, `lib/i18n.ts` |
| 12 | Indicação de transferência internacional (Cloudflare) | Concluído | `docs/PRIVACY.md`, `lib/i18n.ts` |
| 13 | Reforço explícito de 18+ na Política de Privacidade | Concluído | `lib/i18n.ts` |
| 14 | Cabeçalhos de segurança defensivos em todas as superfícies | Já existente | `lib/security/csp.ts` |
| 15 | CSP nonce-based em produção, deny-by-default na API | Já existente | `cloudflare/worker.ts`, `lib/security/csp.ts` |
| 16 | HSTS decidido pela URL recebida, sem confiar em headers encaminhados | Já existente | `cloudflare/worker.ts` |
| 17 | Rate limit de 100 req/min por rede, com chave pseudonimizada | Já existente | `lib/rate-limit.ts`, `lib/api/handler.ts` |
| 18 | Métodos não suportados retornam 405 com header `Allow` | Já existente | `lib/api/handler.ts` |
| 19 | `Content-Type: application/json` exigido em mutações | Já existente | `lib/api/handler.ts` |
| 20 | Limite de corpo (10 KB) em POST | Já existente | `lib/security/http.ts`, `lib/api/handler.ts` |

---

## 13. Próxima reavaliação

- **2027-05-20** (anual obrigatória)
- ou imediatamente em qualquer das condições:
  - alteração de finalidade do tratamento;
  - introdução de cadastro, autenticação, pagamentos ou compartilhamento com terceiro novo;
  - alteração de operador (mudança de CDN ou provedor);
  - incidente classificado como médio/alto/crítico;
  - publicação de novo entendimento vinculante pela ANPD.
