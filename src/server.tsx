import { createStartHandler } from '@tanstack/react-start/server';
import { renderPage } from './lib/render-page';

export default { fetch: createStartHandler(renderPage) };
