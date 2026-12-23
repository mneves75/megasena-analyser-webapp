import { createRouter } from '@tanstack/react-router';
import { routeTree } from './routeTree.gen';
import { getRequestNonce } from './lib/csp-nonce';
import { RouteErrorComponent } from './routes/__root';

export function getRouter() {
  const nonce = getRequestNonce();
  return createRouter({
    routeTree,
    // The root's own error component covers only the root: without this, a page that
    // fails inside it shows the library's bare English message.
    defaultErrorComponent: RouteErrorComponent,
    ...(nonce ? { ssr: { nonce } } : {}),
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
