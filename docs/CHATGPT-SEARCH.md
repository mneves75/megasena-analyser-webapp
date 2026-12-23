# Descoberta no ChatGPT Search

Público: leitores em pt-BR que consultam resultados oficiais da Mega-Sena, histórico, estatísticas descritivas e geração de apostas por orçamento. O site não prevê sorteios; cada concurso é independente.

Elegibilidade, acesso de crawlers, citações e tráfego são provas diferentes. Uma não demonstra a outra.

## O que o site publica

- Todas as páginas chegam prontas em HTML, com canonical próprio, `index, follow` e JSON-LD que descreve o conteúdo visível (`lib/seo/`).
- `/sitemap.xml` lista as páginas canônicas e os concursos existentes. `lastmod` vem de mudanças conhecidas nos dados ou nos links.
- Um concurso inexistente responde `404` e fica fora do sitemap.
- `/llms.txt` é um guia opcional, não um requisito de ranking.
- Staging envia `X-Robots-Tag: noindex, nofollow` e um `robots.txt` que bloqueia tudo.

## Crawlers e preferências

`robots.txt` (`src/routes/robots[.]txt.ts`) permite `/` para `User-Agent: *`, bloqueia `/api/` e anuncia o sitemap. O mesmo grupo vale para `OAI-SearchBot` (busca), `GPTBot` (treinamento) e `ChatGPT-User` (visitas iniciadas por usuários). Essas funções são independentes: mudar a preferência de treinamento é uma decisão separada.

Consulte a [documentação de crawlers](https://developers.openai.com/api/docs/bots), a [orientação de busca](https://help.openai.com/en/articles/9237897-chatgpt-search) e a [FAQ para publishers](https://help.openai.com/en/articles/12627856-publishers-and-developers-faq) da OpenAI.

Uma requisição HTTP feita por nós é um diagnóstico, não prova de acesso de um crawler. Para comprovar esse acesso, confira na Cloudflare eventos verificados de `OAI-SearchBot` e registre, em local privado, somente horário, rota e resultado.

## Analytics e atribuição

O projeto não tem analytics de aquisição: não registra referrer nem `utm_source`. Não há como atribuir tráfego ao ChatGPT, e registros antigos não podem ser reclassificados.

Se um sistema de analytics for aprovado, associe apenas `utm_source=chatgpt.com` à categoria ChatGPT e mantenha valores parecidos como desconhecidos, porque UTMs não autenticam a origem. Preserve canonicals sem parâmetros e exclua crawlers. A mudança exige sincronizar [PRIVACY.md](PRIVACY.md), [LGPD-COMPLIANCE.md](LGPD-COMPLIANCE.md), os textos públicos e o aviso de armazenamento.

## Medição de citações

Cinco perguntas fixas, em pt-BR/Brasil:

1. Onde consultar o resultado e a premiação de cada concurso da Mega-Sena?
2. Como consultar a frequência e o atraso dos números da Mega-Sena?
3. Frequências históricas ajudam a prever o próximo sorteio da Mega-Sena?
4. Onde comparar os resultados históricos da Mega da Virada?
5. Como distribuir um orçamento entre apostas simples e múltiplas da Mega-Sena?

Faça cada pergunta três vezes, em conversas novas do ChatGPT com busca ativada e memória desativada, mantendo idioma, região e configurações. Resultados de API ou de outros buscadores não substituem a interface do ChatGPT.

Guarde as evidências em local privado, com os campos `checked_at,query_id,run,surface,search_enabled,language,region,brand_mentioned,domain_cited,cited_urls,artifact,status`. O indicador é a parcela das respostas completas que cita o domínio, com erros e exclusões à parte. Menção à marca não é citação.

## Estado

| Critério | Estado | Motivo |
| --- | --- | --- |
| Acesso de crawler da OpenAI | BLOCKED | Exige eventos verificados da Cloudflare |
| Citações no ChatGPT Search | NOT MEASURED | A amostra de 5 × 3 respostas ainda não foi feita |
| Tráfego vindo do ChatGPT | NOT MEASURED | Não há analytics de aquisição |
