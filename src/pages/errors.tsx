/** What a visitor reads when there is no page to show. */
import { NAME, type Page } from '../page';

const errorPage = (title: string, text: string): Page => ({
  title: `${title} | ${NAME}`,
  description: text,
  content: (
    <article class="prose">
      <h1>{title}</h1>
      <p class="lead">{text}</p>
      <p class="actions">
        <a class="button" href="/resultados">Ver resultados</a>
        <a class="button quiet" href="/">Ir para o início</a>
      </p>
    </article>
  ),
});

export const notFoundPage = () => errorPage('Página não encontrada', 'Confira o endereço ou procure o concurso no arquivo de resultados.');
export const failurePage = () => errorPage('Algo deu errado', 'A falha foi registrada. Tente de novo em alguns instantes.');
