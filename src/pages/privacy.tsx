/** `/privacy` and `/privacy/direitos`: what the site promises. `docs/LGPD-COMPLIANCE.md` says how each promise is kept. */
import { NAME, type Page } from '../page';

const CHANNEL = 'privacidade@megasena-analyzer.com.br';
const UPDATED = '30 de dezembro de 2026';

const REQUEST = `Olá, em conformidade com o Art. 18 da LGPD, solicito o exercício do seguinte direito:
[descreva o direito].

Dados para correlação:
- Janela temporal aproximada: [DD/MM/AAAA a DD/MM/AAAA]
- Endereço(s) IP usado(s) nesse período: [valor]
- Detalhes adicionais: [opcional]

Atenciosamente,`;

const SUBJECT = 'Solicitação LGPD: [acesso | correção | eliminação | portabilidade | informação]';

const Channel = () => <a href={`mailto:${CHANNEL}`}>{CHANNEL}</a>;

export const privacyPage = (): Page => ({
  path: '/privacy',
  title: `Política de Privacidade | ${NAME}`,
  description: 'Política de privacidade do Mega-Sena Analyzer: sem cadastro, sem cookies e com medição de audiência agregada e própria.',
  name: 'Política de privacidade',
  content: (
    <article class="prose">
      <h1>Política de Privacidade</h1>
      <p class="source">Última atualização: {UPDATED}</p>
      <p class="note">
        <strong>Resumo: não gravamos quem visita o site.</strong> Sem cadastro e sem cookies. Usamos medição de audiência própria
        e sem cookies (Dataflare em <code>/_glass</code>) para contar visitas e erros técnicos, sem identificadores pessoais,
        sem gravação de sessão e sem rastreamento de cliques. O gerador de apostas funciona inteiro no seu navegador. A Cloudflare,
        que entrega o site, processa os dados técnicos da conexão.
      </p>

      <h2>Controlador e Encarregado (DPO)</h2>
      <ul>
        <li><strong>Controlador:</strong> Equipe {NAME} (projeto independente)</li>
        <li><strong>Encarregado (DPO):</strong> Encarregado de Proteção de Dados do {NAME}</li>
        <li><strong>Canal de privacidade:</strong> <Channel /></li>
      </ul>

      <h2>1. Dados que NÃO coletamos</h2>
      <ul>
        <li>Nome, e-mail, telefone ou qualquer dado de identificação direta</li>
        <li>CPF, RG ou documentos</li>
        <li>Dados financeiros ou de pagamento</li>
        <li>Dados sensíveis (Art.&nbsp;5º, II: saúde, biometria, religião etc.)</li>
        <li>Histórico de navegação para perfilização ou publicidade</li>
        <li>Cookies ou pixels de terceiros</li>
        <li>O orçamento e as apostas do gerador, que não saem do seu navegador</li>
        <li>Dados de crianças ou adolescentes (uso restrito a maiores de 18&nbsp;anos)</li>
      </ul>

      <h2>2. Dados armazenados no seu dispositivo</h2>
      <p>
        Só um valor, e só se você usar o botão de tema: a chave <code>megasena-theme</code> no <code>localStorage</code> do
        navegador, com <code>light</code> ou <code>dark</code>. Ela nunca sai do seu dispositivo. Para apagar, volte com o mesmo
        botão às cores do sistema ou limpe os dados do site nas configurações do navegador.
      </p>
      <p>
        Versões anteriores também gravavam <code>megasena-privacy-ack</code>, para lembrar que o aviso de privacidade tinha
        sido lido. O site não usa mais esse valor.
      </p>

      <h2>3. Dados processados para entregar e medir o site</h2>
      <p>
        As páginas e a API não gravam endereço IP nem identificadores pessoais. A exceção é uma falha do site: o
        endereço da página que falhou e o erro ficam registrados por até 7&nbsp;dias, para podermos corrigir.
      </p>
      <p>
        Em produção, usamos medição de audiência própria e sem cookies (Dataflare, servida no mesmo domínio em{' '}
        <code>/_glass</code>) para contar visualizações de página, métricas de desempenho (Web Vitals) e erros de JavaScript.
        Não gravamos cookies nem <code>localStorage</code>, removemos parâmetros de consulta e âncoras das URLs, enviamos apenas
        a origem de referenciadores externos, limpamos identificadores de usuário e sessão antes do envio e não ativamos
        gravação de sessão, cliques nem feature flags.
      </p>
      <p>
        Para entregar e proteger o site, a Cloudflare processa os dados da conexão, como endereço IP, navegador e página
        pedida, conforme a <a href="https://www.cloudflare.com/privacypolicy/">política de privacidade dela</a>.
      </p>
      <p>Base legal: Art.&nbsp;7º, IX da LGPD, legítimo interesse do controlador na entrega, medição agregada e segurança do serviço.</p>

      <h2>4. Registros antigos e eliminação</h2>
      <p>
        Até a versão 2, a API gravava registros técnicos de segurança: um pseudônimo do IP (um HMAC-SHA256 diferente a cada
        30&nbsp;dias ou, antes de 21&nbsp;de maio de 2026, um SHA-256 simples), a identificação do navegador em até
        120&nbsp;caracteres, rota, método, status, duração, um identificador da requisição e, no gerador, o orçamento, o modo, a
        estratégia e o custo, nunca as dezenas. A versão 3 não grava mais nada disso.
      </p>
      <p>
        Os registros antigos são eliminados no prazo em que já estavam: 30&nbsp;dias para os logs da aplicação e 400&nbsp;dias para a
        auditoria, contados da gravação. Uma limpeza diária cuida disso até o último expirar.
      </p>
      <p>
        O banco da Cloudflare permite restaurar qualquer ponto dos últimos 30&nbsp;dias, então um registro eliminado continua
        recuperável por esse mecanismo do provedor por até 30&nbsp;dias. Backups do servidor de recuperação (VPS): 7&nbsp;dias rolantes.
      </p>

      <h2>5. Compartilhamento e operadores</h2>
      <p>
        Não vendemos, alugamos ou compartilhamos dados com terceiros para fins comerciais. A Cloudflare entrega e protege o
        site, executa a aplicação e guarda os registros antigos até a eliminação. Um provedor de VPS hospeda apenas o servidor
        de recuperação.
      </p>

      <h2>6. Transferência internacional (Art.&nbsp;33 da LGPD)</h2>
      <p>
        A infraestrutura global da Cloudflare pode processar tráfego e armazenar registros técnicos fora do Brasil, para
        entrega, operação e segurança do serviço.
      </p>

      <h2>7. Seus direitos (Art.&nbsp;18 da LGPD)</h2>
      <p>
        Você pode confirmar se tratamos dados seus, acessar, corrigir, pedir anonimização, bloqueio ou eliminação, pedir
        portabilidade e saber com quem houve compartilhamento. Escreva para <Channel /> com o período relevante. Confirmamos
        o recebimento em até 72&nbsp;horas e respondemos em até 15&nbsp;dias corridos, conforme o Art.&nbsp;19 da LGPD. Veja o{' '}
        <a href="/privacy/direitos">passo a passo</a>.
      </p>
      <p>
        Reclamações podem ser apresentadas à <a href="https://www.gov.br/anpd/pt-br">ANPD (Autoridade Nacional de Proteção de
        Dados)</a>.
      </p>

      <h2>8. Segurança</h2>
      <ul>
        <li>TLS obrigatório em produção, com HSTS</li>
        <li>Content Security Policy que só permite os scripts e estilos do próprio site</li>
        <li>Nenhum formulário envia dados ao servidor, e a API só aceita leitura</li>
        <li>Registros antigos em banco privado, sem rota pública de acesso, e com o IP sempre pseudonimizado</li>
        <li>Varredura de segredos no código a cada mudança</li>
      </ul>

      <h2>9. Incidentes (Art.&nbsp;48 da LGPD)</h2>
      <p>
        Se identificarmos incidente de segurança que possa acarretar risco ou dano relevante aos titulares, comunicaremos a
        ANPD em prazo razoável e, quando aplicável, os titulares afetados.
      </p>

      <h2>10. Crianças e adolescentes</h2>
      <p>
        O uso do {NAME} é restrito a pessoas com 18&nbsp;anos ou mais. Não direcionamos conteúdo para crianças nem coletamos dados
        de menores.
      </p>

      <h2>11. Alterações</h2>
      <p>Esta política pode ser atualizada. A data da última revisão fica no topo do documento.</p>
    </article>
  ),
});

export const rightsPage = (): Page => ({
  path: '/privacy/direitos',
  title: `Direitos do Titular (LGPD) | ${NAME}`,
  description: 'Exerça seus direitos LGPD junto ao Mega-Sena Analyzer: acesso, correção, anonimização, eliminação, portabilidade e informação de compartilhamento.',
  name: 'Direitos LGPD',
  parents: [['Política de privacidade', '/privacy']],
  content: (
    <article class="prose">
      <h1>Direitos do Titular (LGPD)</h1>
      <p class="source">Última atualização: {UPDATED}</p>
      <p class="lead">
        Para exercer os direitos do Art.&nbsp;18 da Lei nº&nbsp;13.709/2018, escreva para <Channel />. Confirmamos o recebimento em até
        72&nbsp;horas e respondemos em até 15&nbsp;dias corridos, conforme o Art.&nbsp;19.
      </p>

      <h2>Direitos disponíveis</h2>
      <ul>
        <li><strong>Confirmação de tratamento</strong> (Art.&nbsp;18, I): saber se tratamos dados sobre você.</li>
        <li><strong>Acesso</strong> (Art.&nbsp;18, II): receber cópia dos dados pseudonimizados correlacionáveis ao seu pedido.</li>
        <li><strong>Correção</strong> (Art.&nbsp;18, III): corrigir dado incompleto, inexato ou desatualizado.</li>
        <li><strong>Anonimização, bloqueio ou eliminação</strong> (Art.&nbsp;18, IV): eliminar dados desnecessários, excessivos ou tratados em desconformidade.</li>
        <li><strong>Portabilidade</strong> (Art.&nbsp;18, V): receber seus dados em formato estruturado e interoperável (JSON).</li>
        <li><strong>Informação de compartilhamento</strong> (Art.&nbsp;18, VII): saber com quais entidades houve compartilhamento.</li>
      </ul>

      <h2>Como solicitar</h2>
      <p>
        O site não grava mais dados de visitas; os registros que ainda existem são anteriores à versão 3 (veja a{' '}
        <a href="/privacy">política de privacidade</a>). Para localizá-los:
      </p>
      <ol>
        <li>Diga qual direito quer exercer.</li>
        <li>Informe o período aproximado e o endereço IP que você usava.</li>
      </ol>

      <h2>Modelo de solicitação</h2>
      <pre>Assunto: {SUBJECT}{'\n\n'}{REQUEST}</pre>
      <p>
        <a class="button" href={`mailto:${CHANNEL}?subject=${encodeURIComponent(SUBJECT)}&body=${encodeURIComponent(REQUEST)}`}>Escrever e-mail com este modelo</a>
      </p>

      <h2>Reclamação à ANPD</h2>
      <p>
        Independentemente do nosso atendimento, você pode apresentar reclamação à Autoridade Nacional de Proteção de Dados
        (Art.&nbsp;18, §&nbsp;1º): <a href="https://www.gov.br/anpd/pt-br/canais_atendimento">canais de atendimento da ANPD</a>.
      </p>
    </article>
  ),
});
