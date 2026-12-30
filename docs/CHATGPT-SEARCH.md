# Descoberta no ChatGPT Search

Público: quem procura, em português, resultados oficiais da Mega-Sena, histórico, estatísticas ou um gerador de apostas por orçamento.

Poder ser encontrado, ser lido por um crawler, ser citado e receber visitas são quatro coisas diferentes. Uma não prova a outra.

## O que o site publica

- Páginas prontas em HTML, com endereço canônico, título e descrição próprios (`src/page.tsx`).
- JSON-LD que descreve o que a página mostra: o site na home, a trilha de navegação nas demais e o conjunto de dados em `/resultados`.
- `/sitemap.xml`, com todas as páginas que devem ser encontradas. `lastmod` é a data do sorteio que mudou a página pela última vez. Um concurso que não existe responde `404` e fica fora dele.
- `/llms.txt`, um guia opcional. Não é requisito de posição em busca nenhuma.
- Staging responde `noindex` e fecha o `robots.txt`.

## Crawlers

`robots.txt` libera tudo menos `/api/`, para todos. Isso inclui `OAI-SearchBot` (busca), `GPTBot` (treinamento) e `ChatGPT-User` (visitas pedidas por alguém). As três funções são independentes: fechar o treinamento é outra decisão.

Fontes: [crawlers da OpenAI](https://developers.openai.com/api/docs/bots), [busca no ChatGPT](https://help.openai.com/en/articles/9237897-chatgpt-search) e [perguntas de quem publica](https://help.openai.com/en/articles/12627856-publishers-and-developers-faq).

Uma requisição feita por nós não prova o acesso de um crawler. A prova são eventos verificados de `OAI-SearchBot` na Cloudflare; registre em local privado só a hora, a página e o resultado.

## Visitas vindas do ChatGPT

Desde a 3.1.0, a medição de audiência envia só a origem do site de onde a visita veio, e uma visita com origem `https://chatgpt.com` conta como ChatGPT. O número fica abaixo do real: o `utm_source=chatgpt.com` é removido antes do envio, com o resto da consulta, e uma visita sem origem fica como desconhecida. Guardar o `utm_source` exigiria nova análise de privacidade ([LGPD-COMPLIANCE.md](LGPD-COMPLIANCE.md#4-base-legal)) e a revisão da política pública.

## Medir citações

Cinco perguntas fixas, em português do Brasil:

1. Onde consultar o resultado e a premiação de cada concurso da Mega-Sena?
2. Como consultar a frequência e o atraso dos números da Mega-Sena?
3. Frequências históricas ajudam a prever o próximo sorteio da Mega-Sena?
4. Onde comparar os resultados históricos da Mega da Virada?
5. Como distribuir um orçamento entre apostas simples e múltiplas da Mega-Sena?

Faça cada uma três vezes, em conversas novas do ChatGPT com busca ligada e memória desligada, no mesmo idioma e na mesma região. A API e outros buscadores não substituem o ChatGPT.

Anote em local privado: `checked_at,query_id,run,surface,search_enabled,language,region,brand_mentioned,domain_cited,cited_urls,artifact,status`. O indicador é a parcela das respostas completas que cita o domínio; erros ficam à parte. Falar do site sem citar o endereço não conta.

## Estado

| O que | Estado |
| --- | --- |
| Acesso de crawler da OpenAI | Não verificado: exige eventos da Cloudflare |
| Citações | Não medido: a amostra de 5 × 3 respostas ainda não foi feita |
| Visitas vindas do ChatGPT | Medição parcial desde a 3.1.0, pela origem da visita; ainda não consultada |
