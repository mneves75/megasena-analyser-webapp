import { draws } from '../src/archive';

const LATEST_YEAR = draws.at(-1)!.drawDate.slice(0, 4);

/** One page of every kind, and the ones at the ends of each range. */
export const PAGES = [
  '/', '/resultados', '/resultados/1996', '/resultados/2026', ...(LATEST_YEAR === '2026' ? [] : [`/resultados/${LATEST_YEAR}`]),
  '/concurso/1', '/concurso/2', '/concurso/2955', `/concurso/${draws.length}`,
  '/numeros', '/numeros/1', '/numeros/60', '/mega-da-virada', '/dashboard', '/dashboard/statistics', '/dashboard/generator',
  '/about', '/terms', '/privacy', '/privacy/direitos',
];
